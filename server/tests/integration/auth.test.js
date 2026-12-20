import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { createClient } from '../helpers/http-client.js';
import { signUp, CLIENT_HEADERS } from '../helpers/api.js';
import jwt from 'jsonwebtoken';
import config from '../../src/config/index.js';
import { RefreshToken } from '../../src/models/index.js';

describe('auth API', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(clearDatabase);

  it('registers, returns an access token and sets an httpOnly refresh cookie on /api/auth only', async function register() {
    const client = createClient(server.baseUrl);
    const response = await client.post('/api/auth/register', { json: { name: 'Ann', email: 'ANN@Example.com', password: 'password123' } });
    assert.equal(response.status, 201);
    assert.equal(response.body.user.email, 'ann@example.com');
    assert.ok(response.body.accessToken);
    assert.ok(response.body.expiresIn > 800 && response.body.expiresIn <= 900);
    assert.equal(response.body.user.password, undefined);
    const cookie = response.headers.getSetCookie()[0];
    assert.match(cookie, /^tripweave_refresh=/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /Path=\/api\/auth/);
    assert.match(cookie, /SameSite=Strict/);
  });

  it('refuses a duplicate email and invalid fields, listing each', async function invalid() {
    await signUp(server.baseUrl, { email: 'dup@example.com' });
    const client = createClient(server.baseUrl);
    const duplicate = await client.post('/api/auth/register', { json: { name: 'Ann', email: 'dup@example.com', password: 'password123' } });
    assert.equal(duplicate.status, 409);
    const bad = await client.post('/api/auth/register', { json: { name: 'A', email: 'nope', password: 'short' } });
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'VALIDATION_FAILED');
    assert.deepEqual(bad.body.error.details.map(function field(d) { return d.field; }).sort(), ['email', 'name', 'password']);
  });

  it('refuses query objects in place of strings (NoSQL injection)', async function injection() {
    const client = createClient(server.baseUrl);
    const response = await client.post('/api/auth/login', { json: { email: { $gt: '' }, password: { $gt: '' } } });
    assert.equal(response.status, 400);
  });

  it('logs in with the right password only, with one message for both failures', async function login() {
    const person = await signUp(server.baseUrl, { email: 'bob@example.com' });
    const client = createClient(server.baseUrl);
    const wrong = await client.post('/api/auth/login', { json: { email: 'bob@example.com', password: 'wrong-password' } });
    const unknown = await client.post('/api/auth/login', { json: { email: 'nobody@example.com', password: 'wrong-password' } });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.body.error.message, wrong.body.error.message);
    const right = await client.post('/api/auth/login', { json: { email: 'bob@example.com', password: person.password } });
    assert.equal(right.status, 200);
    const me = await client.get('/api/me', { token: right.body.accessToken });
    assert.equal(me.body.user.email, 'bob@example.com');
  });

  it('locks an account for this IP after 5 failures, with Retry-After', async function lockout() {
    await signUp(server.baseUrl, { email: 'carl@example.com' });
    const client = createClient(server.baseUrl);
    for (let i = 0; i < 5; i += 1) await client.post('/api/auth/login', { json: { email: 'carl@example.com', password: 'nope-nope' } });
    const blocked = await client.post('/api/auth/login', { json: { email: 'carl@example.com', password: 'password123' } });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  });

  it('refreshes with the cookie, rotating it, and needs the client header', async function refresh() {
    const person = await signUp(server.baseUrl);
    const noHeader = await person.client.post('/api/auth/refresh');
    assert.equal(noHeader.status, 403);
    const oldCookie = person.client.cookies.get('tripweave_refresh');
    const response = await person.client.post('/api/auth/refresh', { headers: CLIENT_HEADERS });
    assert.equal(response.status, 200);
    assert.ok(response.body.accessToken);
    assert.notEqual(person.client.cookies.get('tripweave_refresh'), oldCookie);
  });

  it('revokes the whole family when a used refresh token comes back (theft)', async function reuse() {
    const person = await signUp(server.baseUrl);
    const stolen = person.client.cookies.get('tripweave_refresh');
    const first = await person.client.post('/api/auth/refresh', { headers: CLIENT_HEADERS });
    assert.equal(first.status, 200);
    // The thief comes back after the 10-second grace window for concurrent tabs.
    await RefreshToken.updateMany({ usedAt: { $ne: null } }, { $set: { usedAt: new Date(Date.now() - 60_000) } });

    const thief = createClient(server.baseUrl);
    thief.cookies.set('tripweave_refresh', stolen);
    const attempt = await thief.post('/api/auth/refresh', { headers: CLIENT_HEADERS });
    assert.equal(attempt.status, 401);
    assert.equal(attempt.body.error.code, 'REFRESH_FAILED');

    // The real user's newer token was revoked too: both must log in again.
    const victim = await person.client.post('/api/auth/refresh', { headers: CLIENT_HEADERS });
    assert.equal(victim.status, 401);
    assert.equal(await RefreshToken.countDocuments({ revokedAt: null }), 0);
  });

  it('treats two tabs refreshing with the same cookie at once as normal, not theft', async function race() {
    const person = await signUp(server.baseUrl);
    const cookie = person.client.cookies.get('tripweave_refresh');
    const tabB = createClient(server.baseUrl);
    tabB.cookies.set('tripweave_refresh', cookie);
    const results = await Promise.all([
      person.client.post('/api/auth/refresh', { headers: CLIENT_HEADERS }),
      tabB.post('/api/auth/refresh', { headers: CLIENT_HEADERS })
    ]);
    assert.deepEqual(results.map(function status(r) { return r.status; }), [200, 200]);
    // Both sessions keep working, and nothing was revoked.
    assert.equal((await tabB.post('/api/auth/refresh', { headers: CLIENT_HEADERS })).status, 200);
    assert.equal(await RefreshToken.countDocuments({ revokedAt: { $ne: null } }), 0);
  });

  it('logs out: the refresh cookie stops working', async function logout() {
    const person = await signUp(server.baseUrl);
    const cookie = person.client.cookies.get('tripweave_refresh');
    const response = await person.client.post('/api/auth/logout', { headers: CLIENT_HEADERS });
    assert.equal(response.status, 204);
    const again = createClient(server.baseUrl);
    again.cookies.set('tripweave_refresh', cookie);
    assert.equal((await again.post('/api/auth/refresh', { headers: CLIENT_HEADERS })).status, 401);
  });

  it('logs out everywhere: every session of the user is revoked', async function logoutAll() {
    const person = await signUp(server.baseUrl, { email: 'multi@example.com' });
    const laptop = createClient(server.baseUrl);
    await laptop.post('/api/auth/login', { json: { email: 'multi@example.com', password: person.password } });
    const response = await person.client.post('/api/auth/logout-all', { token: person.token, headers: CLIENT_HEADERS });
    assert.equal(response.status, 204);
    assert.equal((await laptop.post('/api/auth/refresh', { headers: CLIENT_HEADERS })).status, 401);
  });

  it('answers 401 for missing, forged and expired access tokens', async function badTokens() {
    const client = createClient(server.baseUrl);
    assert.equal((await client.get('/api/me')).status, 401);
    assert.equal((await client.get('/api/me', { token: 'abc.def.ghi' })).status, 401);
    // Signed with the right secret but already expired: its own code, so the
    // client knows to refresh instead of logging out.
    const expired = jwt.sign({ name: 'Old' }, config.jwt.secret, { subject: '6767a1f2c3d4e5f601234567', expiresIn: -10, issuer: 'tripweave', audience: 'tripweave-api' });
    const response = await client.get('/api/me', { token: expired });
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'TOKEN_EXPIRED');
    // A token signed with "none" (no signature) is refused.
    function part(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
    const exp = Math.floor(Date.now() / 1000) + 600;
    const unsigned = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: '6767a1f2c3d4e5f601234567', iss: 'tripweave', aud: 'tripweave-api', exp })}.x`;
    assert.equal((await client.get('/api/me', { token: unsigned })).status, 401);
  });

  it('allows the React site in CORS, and no other origin', async function cors() {
    const client = createClient(server.baseUrl);
    const allowed = await client.get('/api', { headers: { origin: 'http://localhost:5173' } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    const other = await client.get('/api', { headers: { origin: 'https://evil.example' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
  });

  it('sends security headers and JSON 404s (401 first for strangers: routes are not mapped for them)', async function headers() {
    const person = await signUp(server.baseUrl);
    assert.equal((await createClient(server.baseUrl).get('/api/nothing-here')).status, 401);
    const response = await person.client.get('/api/nothing-here', { token: person.token });
    assert.equal(response.status, 404);
    assert.equal(response.body.error.code, 'NOT_FOUND');
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.ok(response.headers.get('x-request-id'));
  });
});
