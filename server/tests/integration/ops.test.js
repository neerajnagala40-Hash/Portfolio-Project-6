import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers/test-server.js';
import { formatUptime } from '../../src/routes/ops-routes.js';

// Test-only credentials (never used anywhere else).
const OPS = { user: 'ops-test', password: 'ops-test-password-123' };

function basic(user, password) {
  return `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
}

describe('/ops status page', function suite() {
  let server;
  let closed;

  before(async function start() {
    server = await startTestServer({ ops: OPS });
    closed = await startTestServer();
  });
  after(async function stop() {
    await server.close();
    await closed.close();
  });

  it('is 404 when no credentials are configured', async function off() {
    assert.equal((await fetch(`${closed.baseUrl}/ops`)).status, 404);
  });

  it('asks for basic auth, refuses wrong passwords and locks out after repeated failures', async function auth() {
    const anonymous = await fetch(`${server.baseUrl}/ops`);
    assert.equal(anonymous.status, 401);
    assert.match(anonymous.headers.get('www-authenticate'), /Basic realm="TripWeave ops"/);
    let last;
    for (let i = 0; i < 12; i += 1) last = await fetch(`${server.baseUrl}/ops`, { headers: { Authorization: basic(OPS.user, 'wrong') } });
    assert.equal(last.status, 429, 'the login limiter also guards /ops');
  });

  it('shows status with the right credentials, never cached', async function status() {
    const fresh = await startTestServer({ ops: OPS });
    try {
      const response = await fetch(`${fresh.baseUrl}/ops`, { headers: { Authorization: basic(OPS.user, OPS.password) } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = await response.json();
      assert.equal(body.database, 'up');
      assert.equal(body.environment, 'test');
      assert.equal(body.pm2, null, 'not running under PM2 in tests');
      assert.equal(body.reminders.enabled, false);
      assert.deepEqual(Object.keys(body.counts).sort(), ['expenses', 'places', 'trips', 'users']);
    } finally {
      await fresh.close();
    }
  });

  it('formats uptime for people', function uptime() {
    assert.equal(formatUptime(59), '0 min');
    assert.equal(formatUptime(3 * 3600 + 120), '3 h 2 min');
    assert.equal(formatUptime(2 * 86400 + 60), '2 d 0 h 1 min');
  });
});
