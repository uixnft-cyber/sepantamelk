export function toPersianDigits(input: string | number): string {
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(input).replace(/\d/g, (d) => persianDigits[Number(d)]);
}

export function generateTotpSecret(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let buffer = 0;
  let bits = 0;
  let secret = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      secret += alphabet[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) secret += alphabet[(buffer << (5 - bits)) & 31];
  return secret;
}

export function formatNumberFa(num: number): string {
  if (!Number.isFinite(num)) return '۰';
  return toPersianDigits(new Intl.NumberFormat('en-US').format(Math.round(num)));
}

export function formatToman(amount: number): string {
  if (!amount || amount <= 0) return 'توافقی';
  if (amount >= 1_000_000_000) {
    const billions = amount / 1_000_000_000;
    const formatted = Number.isInteger(billions)
      ? formatNumberFa(billions)
      : toPersianDigits(billions.toFixed(1).replace(/\.0$/, ''));
    return `${formatted} میلیارد تومان`;
  }
  if (amount >= 1_000_000) {
    const millions = amount / 1_000_000;
    const formatted = Number.isInteger(millions)
      ? formatNumberFa(millions)
      : toPersianDigits(millions.toFixed(1).replace(/\.0$/, ''));
    return `${formatted} میلیون تومان`;
  }
  return `${formatNumberFa(amount)} تومان`;
}

export function formatDateFa(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return iso;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  const requestUrl = new URL(url, window.location.origin);
  const adminRoute = /^\/api\/(?:v1\/)?admin\//.test(requestUrl.pathname) ||
    requestUrl.pathname.startsWith('/api/auth/admin/');
  const agentRoute = requestUrl.pathname.startsWith('/api/consultant/') ||
    requestUrl.pathname.startsWith('/api/auth/consultant/');
  const portal =
    window.location.hostname === 'ad.sepantamelk.com' || adminRoute
      ? 'admin'
      : window.location.hostname === 'agent.sepantamelk.com' || agentRoute
        ? 'agent'
        : window.location.pathname === '/admin'
          ? 'admin'
          : window.location.pathname === '/consultant'
            ? 'agent'
            : null;
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.delete('Authorization');
  }
  if (portal) {
    headers.set('X-Sepanta-Portal', portal);
    if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) {
      const csrfCookieName =
        window.location.protocol === 'https:'
          ? `__Host-sepanta_${portal}_csrf`
          : `sepanta_${portal}_csrf`;
      const csrfCookie = document.cookie
        .split(';')
        .map((item) => item.trim())
        .find((item) => item.startsWith(`${csrfCookieName}=`));
      if (csrfCookie) {
        headers.set('X-CSRF-Token', csrfCookie.slice(csrfCookieName.length + 1));
      }
    }
  }
  const response = await fetch(url, {
    ...options,
    credentials: 'same-origin',
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : 'خطا در ارتباط با سرور');
  }
  return data as T;
}
