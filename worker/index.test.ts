import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './index';

const publicPropertyRow: Record<string, unknown> = {
  id: 'property-1',
  code: 'SP-1',
  title: 'Approved listing',
  category: 'sale',
  property_type: 'apartment',
  city: 'Tehran',
  neighborhood: 'Central',
  address: 'Example address',
  price: 100,
  deposit: null,
  monthly_rent: null,
  area: 90,
  rooms: 2,
  year_built: 1400,
  floor: '1',
  total_floors: '4',
  document_type: '',
  orientation: '',
  features_json: '[]',
  description: 'Public description',
  images_json: '[]',
  latitude: null,
  longitude: null,
  map_url: null,
  consultant_id: 'agent-1',
  consultant_name: 'Agent',
  consultant_phone: '09123456789',
  status: 'approved',
  featured: 0,
  is_new: 0,
  admin_note: 'Internal moderation note',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

function fakeEnv() {
  const statement = {
    bind: (..._values: unknown[]) => statement,
    first: async <T = Record<string, unknown>>(): Promise<T | null> => null,
    all: async <T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }> => ({
      results: [publicPropertyRow as T],
      success: true,
    }),
    run: async (): Promise<{ success: boolean; meta: { changes: number } }> => ({
      success: true,
      meta: { changes: 0 },
    }),
  };
  return {
    DB: { prepare: (_query: string) => statement },
    MEDIA_BUCKET: {
      get: async () => null,
      put: async () => undefined,
      delete: async () => undefined,
    },
    ASSETS: { fetch: async () => new Response('Not found.', { status: 404 }) },
  };
}

test('public property listing does not expose internal moderation notes', async () => {
  const response = await worker.fetch(
    new Request('https://sepantamelk.com/api/properties'),
    fakeEnv(),
  );
  const body = await response.json() as { properties: Array<Record<string, unknown>> };

  assert.equal(response.status, 200);
  assert.equal(body.properties[0].title, 'Approved listing');
  assert.equal('adminNote' in body.properties[0], false);
  assert.equal(JSON.stringify(body).includes('Internal moderation note'), false);
});

test('public and agent hostnames cannot access administrator API routes', async () => {
  for (const hostname of ['sepantamelk.com', 'agent.sepantamelk.com']) {
    const response = await worker.fetch(
      new Request(`https://${hostname}/api/admin/users`),
      fakeEnv(),
    );
    assert.equal(response.status, 403);
  }
});

test('public homepage uses the published CMS snapshot instead of a draft', async () => {
  const publishedHero = {
    kicker: 'Published kicker',
    title: 'Published homepage title',
    description: 'Publicly approved content',
    image: '/src/assets/images/hero.jpg',
  };
  const draftHero = { ...publishedHero, title: 'Unpublished draft title' };
  const queries: string[] = [];
  const env = {
    ...fakeEnv(),
    DB: {
      prepare(query: string) {
        queries.push(query);
        return {
          bind(..._values: unknown[]) {
            return this;
          },
          async first<T = Record<string, unknown>>() {
            return (query.includes('website_pages')
              ? { id: 'page_home', status: 'published' }
              : null) as T | null;
          },
          async all<T = Record<string, unknown>>() {
            const results = query.includes('website_sections')
              ? [{
                  key: 'hero',
                  content: JSON.stringify(publishedHero),
                  content_json: JSON.stringify(draftHero),
                }]
              : [];
            return { results: results as T[], success: true };
          },
          async run() {
            return { success: true, meta: { changes: 0 } };
          },
        };
      },
    },
  };

  const response = await worker.fetch(new Request('https://sepantamelk.com/api/cms/homepage'), env);
  const body = await response.json() as { sections: Array<{ content: typeof publishedHero }> };

  assert.equal(response.status, 200);
  assert.equal(body.sections[0].content.title, publishedHero.title);
  assert.notEqual(body.sections[0].content.title, draftHero.title);
  assert.match(queries.find((query) => query.includes('website_sections')) || '', /published_content_json/);
});

test('About page content is served from the published CMS snapshot', async () => {
  const queries: string[] = [];
  const env = {
    ...fakeEnv(),
    DB: {
      prepare(query: string) {
        queries.push(query);
        return {
          bind(..._values: unknown[]) {
            return this;
          },
          async first<T = Record<string, unknown>>() {
            return (query.includes('website_pages')
              ? { id: 'page_about', status: 'published' }
              : null) as T | null;
          },
          async all<T = Record<string, unknown>>() {
            return {
              results: [{
                key: 'intro',
                content: JSON.stringify({ title: 'Published About text', visible: true }),
                sortOrder: 0,
              }] as T[],
              success: true,
            };
          },
          async run() {
            return { success: true, meta: { changes: 0 } };
          },
        };
      },
    },
  };
  const response = await worker.fetch(new Request('https://sepantamelk.com/api/cms/about'), env);
  const body = await response.json() as { sections: Array<{ key: string; content: { title: string } }> };

  assert.equal(response.status, 200);
  assert.equal(body.sections[0].key, 'intro');
  assert.equal(body.sections[0].content.title, 'Published About text');
  assert.match(queries.find((query) => query.includes('website_sections')) || '', /published_content_json/);
});

test('administrator CMS writes require an administrator session', async () => {
  const response = await worker.fetch(
    new Request('https://ad.sepantamelk.com/api/admin/cms/about/sections', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Origin: 'https://ad.sepantamelk.com' },
      body: JSON.stringify({ key: 'intro', content: {} }),
    }),
    fakeEnv(),
  );

  assert.equal(response.status, 403);
});

test('homepage and all portal SPA routes fall back to the built frontend entry', async () => {
  const assetPaths: string[] = [];
  const env = {
    ...fakeEnv(),
    ASSETS: {
      async fetch(request: Request) {
        const path = new URL(request.url).pathname;
        assetPaths.push(path);
        return path === '/index.html'
          ? new Response('<div id="root"></div>', { headers: { 'Content-Type': 'text/html' } })
          : new Response('Not found', { status: 404 });
      },
    },
  };
  const routes = [
    ['https://sepantamelk.com/', '/'],
    ['https://sepantamelk.com/about', '/about'],
    ['https://ad.sepantamelk.com/admin', '/admin'],
    ['https://agent.sepantamelk.com/consultant', '/consultant'],
  ];

  for (const [url, expectedPath] of routes) {
    const response = await worker.fetch(new Request(url), env);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '<div id="root"></div>');
    assert.ok(assetPaths.includes(expectedPath));
  }
  assert.equal(assetPaths.filter((path) => path === '/index.html').length, routes.length);
});

test('responses include the production security headers', async () => {
  const response = await worker.fetch(
    new Request('https://sepantamelk.com/api/health'),
    fakeEnv(),
  );

  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(response.headers.get('Strict-Transport-Security') || '', /includeSubDomains/);
  assert.match(response.headers.get('Content-Security-Policy') || '', /frame-ancestors 'none'/);
});

test('password reset invalidates every reset token for the agent', async () => {
  const queries: string[] = [];
  const env = {
    ...fakeEnv(),
    DB: {
      prepare(query: string) {
        queries.push(query);
        const statement = {
          bind(..._values: unknown[]) {
            return statement;
          },
          async first<T = Record<string, unknown>>() {
            return ({
              userId: 'agent-1',
              expiresAt: new Date(Date.now() + 60000).toISOString(),
              usedAt: null,
            }) as T;
          },
          async all<T = Record<string, unknown>>() {
            return { results: [] as T[], success: true };
          },
          async run() {
            return { success: true, meta: { changes: 0 } };
          },
        };
        return statement;
      },
      async batch(_statements: unknown[]) {
        return [];
      },
    },
  };

  const response = await worker.fetch(
    new Request('https://agent.sepantamelk.com/api/auth/password-reset/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://agent.sepantamelk.com' },
      body: JSON.stringify({ token: 'reset-token', password: 'A-secure-password-123' }),
    }),
    env,
  );

  assert.equal(response.status, 200);
  assert.match(queries.join('\n'), /UPDATE password_reset_tokens SET used_at=\? WHERE user_id=\? AND used_at IS NULL/);
});

test('agent registration keeps email unverified until the emailed token is used', async () => {
  const statements: Array<{ query: string; values: unknown[] }> = [];
  const fetchUrls: string[] = [];
  const env = {
    ...fakeEnv(),
    EMAIL_API_KEY: 'unit-test-api-key',
    EMAIL_FROM: 'noreply@example.test',
    TURNSTILE_SECRET_KEY: 'unit-test-turnstile-key',
    DB: {
      prepare(query: string) {
        let values: unknown[] = [];
        const statement = {
          bind(...nextValues: unknown[]) {
            values = nextValues;
            return statement;
          },
          async first<T = Record<string, unknown>>(): Promise<T | null> {
            return null;
          },
          async all<T = Record<string, unknown>>() {
            return { results: [] as T[], success: true };
          },
          async run() {
            statements.push({ query, values });
            return { success: true, meta: { changes: 1 } };
          },
        };
        return statement;
      },
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL) => {
    fetchUrls.push(String(input));
    return new Response(JSON.stringify({ success: true, hostname: 'agent.sepantamelk.com' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const response = await worker.fetch(
      new Request('https://agent.sepantamelk.com/api/auth/agent/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://agent.sepantamelk.com',
        },
        body: JSON.stringify({
          fullName: 'Test Agent',
          email: 'agent@example.test',
          username: 'testagent',
          password: 'unit-test-password-123',
          phone: '09123456789',
          turnstileToken: 'unit-test-token',
        }),
      }),
      env,
    );
    const userInsert = statements.find(({ query }) => query.includes('INSERT INTO users'));

    assert.equal(response.status, 202);
    assert.ok(userInsert);
    assert.doesNotMatch(userInsert.query, /email_verified/);
    assert.ok(statements.some(({ query }) => query.includes('INSERT INTO verification_tokens')));
    assert.ok(fetchUrls.some((url) => url.includes('challenges.cloudflare.com')));
    assert.ok(fetchUrls.some((url) => url.includes('api.resend.com/emails')));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('password recovery reports unavailable when email delivery is not configured', async () => {
  const queries: string[] = [];
  const env = {
    ...fakeEnv(),
    DB: {
      prepare(query: string) {
        queries.push(query);
        const statement = {
          bind() {
            return statement;
          },
          async first<T = Record<string, unknown>>(): Promise<T | null> {
            return null;
          },
          async all<T = Record<string, unknown>>() {
            return { results: [] as T[], success: true };
          },
          async run() {
            return { success: true, meta: { changes: 1 } };
          },
        };
        return statement;
      },
    },
  };
  const response = await worker.fetch(
    new Request('https://agent.sepantamelk.com/api/auth/password-reset/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://agent.sepantamelk.com',
      },
      body: JSON.stringify({ email: 'agent@example.test' }),
    }),
    env,
  );
  const body = await response.json() as { accepted?: boolean; error?: string };

  assert.equal(response.status, 503);
  assert.equal(body.accepted, undefined);
  assert.match(body.error || '', /not configured/i);
  assert.equal(queries.some((query) => query.includes('FROM users')), false);
});

test('password recovery rejects malformed email addresses', async () => {
  const response = await worker.fetch(
    new Request('https://agent.sepantamelk.com/api/auth/password-reset/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://agent.sepantamelk.com',
      },
      body: JSON.stringify({ email: 'not-an-email' }),
    }),
    fakeEnv(),
  );
  const body = await response.json() as { accepted?: boolean; error?: string };

  assert.equal(response.status, 400);
  assert.equal(body.accepted, undefined);
  assert.match(body.error || '', /valid email/i);
});

test('password recovery does not report success when email delivery fails', async () => {
  const env = {
    ...fakeEnv(),
    EMAIL_API_KEY: 'unit-test-api-key',
    EMAIL_FROM: 'noreply@example.test',
    DB: {
      prepare(query: string) {
        const statement = {
          bind() {
            return statement;
          },
          async first<T = Record<string, unknown>>(): Promise<T | null> {
            return query.includes('FROM users') ? ({ id: 'agent-1' } as T) : null;
          },
          async all<T = Record<string, unknown>>() {
            return { results: [] as T[], success: true };
          },
          async run() {
            return { success: true, meta: { changes: 1 } };
          },
        };
        return statement;
      },
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('provider unavailable', { status: 502 });

  try {
    const response = await worker.fetch(
      new Request('https://agent.sepantamelk.com/api/auth/password-reset/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://agent.sepantamelk.com',
        },
        body: JSON.stringify({ email: 'agent@example.test' }),
      }),
      env,
    );
    const body = await response.json() as { accepted?: boolean };

    assert.equal(response.status, 500);
    assert.equal(body.accepted, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
