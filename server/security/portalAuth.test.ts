import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyPortalHost,
  isPortalRouteAllowed,
  signPortalSession,
  verifyPortalSession,
} from './portalAuth';

test('hostname routing recognizes the three production portals and local development', () => {
  assert.equal(classifyPortalHost('sepantamelk.com'), 'public');
  assert.equal(classifyPortalHost('ad.sepantamelk.com:443'), 'admin');
  assert.equal(classifyPortalHost('agent.sepantamelk.com'), 'agent');
  assert.equal(classifyPortalHost('localhost:3000', true), 'development');
  assert.equal(classifyPortalHost('attacker.example', true), 'unknown');
});

test('admin and agent API routes are isolated by hostname', () => {
  assert.equal(isPortalRouteAllowed('public', '/api/admin/overview'), false);
  assert.equal(isPortalRouteAllowed('agent', '/api/admin/overview'), false);
  assert.equal(isPortalRouteAllowed('admin', '/api/consultant/properties'), false);
  assert.equal(isPortalRouteAllowed('agent', '/api/consultant/properties'), true);
  assert.equal(isPortalRouteAllowed('public', '/api/properties'), true);
});

test('sessions are signed, expire, and cannot be replayed across portals or roles', () => {
  const secret = 'test-session-signing-secret';
  const token = signPortalSession(
    { id: 'admin', role: 'admin', name: 'Admin', portal: 'admin' },
    secret,
    1_000,
  );
  assert.equal(verifyPortalSession(token, secret, 'admin', 2_000)?.id, 'admin');
  assert.equal(verifyPortalSession(token, secret, 'agent', 2_000), null);
  assert.equal(verifyPortalSession(token, secret, 'admin', 86_401_001), null);
  assert.equal(verifyPortalSession(`${token}x`, secret, 'admin', 2_000), null);
});
