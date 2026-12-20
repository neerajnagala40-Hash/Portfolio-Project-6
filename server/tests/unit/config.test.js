import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildConfig, ConfigError } from '../../src/config/build-config.js';

const PRODUCTION = {
  NODE_ENV: 'production',
  MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/tripweave?retryWrites=true',
  JWT_SECRET: 'x'.repeat(40),
  CLIENT_URL: 'https://tripweave.example.com/',
  SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u', SMTP_PASS: 'p', MAIL_FROM: 'TripWeave <a@b.c>'
};

function problemsOf(env) {
  try {
    buildConfig(env);
    return [];
  } catch (error) {
    assert.ok(error instanceof ConfigError);
    return error.problems;
  }
}

describe('buildConfig', function suite() {
  it('runs development with no .env at all', function devDefaults() {
    const config = buildConfig({});
    assert.equal(config.env, 'development');
    assert.equal(config.port, 4000);
    assert.equal(config.mongoUri, 'mongodb://127.0.0.1:27017/tripweave-dev?replicaSet=rs0');
    assert.deepEqual(config.corsOrigins, ['http://localhost:5173']);
    assert.equal(config.cookie.sameSite, 'strict');
    assert.equal(config.cookie.secure, false);
  });

  it('accepts a complete production environment and trusts 1 proxy (Nginx on EC2)', function production() {
    const config = buildConfig(PRODUCTION);
    assert.equal(config.trustProxyHops, 1);
    assert.equal(buildConfig({ ...PRODUCTION, TRUST_PROXY_HOPS: '3' }).trustProxyHops, 3);
    assert.equal(config.clientUrl, 'https://tripweave.example.com');
    assert.equal(config.cookie.secure, true);
    assert.equal(config.bcryptRounds, 12);
  });

  it('refuses production without its secrets, listing every problem', function missing() {
    const problems = problemsOf({ NODE_ENV: 'production' });
    for (const expected of ['JWT_SECRET', 'MONGODB_URI', 'CLIENT_URL', 'SMTP_HOST', 'MAIL_FROM']) {
      assert.ok(problems.some(function mentions(p) { return p.includes(expected); }), `missing ${expected}`);
    }
  });

  it('listens on every interface by default, or only on localhost behind Nginx', function host() {
    assert.equal(buildConfig({}).host, '');
    assert.equal(buildConfig({ ...PRODUCTION, HOST: '127.0.0.1' }).host, '127.0.0.1');
    assert.equal(problemsOf({ ...PRODUCTION, HOST: 'example.com' }).length, 1);
  });

  it('refuses short secrets and bad numbers', function bad() {
    const problems = problemsOf({ ...PRODUCTION, JWT_SECRET: 'short', PORT: 'abc', REFRESH_TOKEN_DAYS: '0' });
    assert.equal(problems.length, 3);
  });

  it('never lets tests use a non-local or non-test database', function testDb() {
    assert.equal(problemsOf({ NODE_ENV: 'test', TEST_MONGODB_URI: 'mongodb+srv://a@b/tripweave-test' }).length, 1);
    assert.equal(problemsOf({ NODE_ENV: 'test', TEST_MONGODB_URI: 'mongodb://127.0.0.1:27017/tripweave-dev' }).length, 1);
    assert.equal(buildConfig({ NODE_ENV: 'test', MONGODB_URI: 'mongodb+srv://prod' }).mongoUri, 'mongodb://127.0.0.1:27017/tripweave-test?replicaSet=rs0');
  });

  it('allows SameSite=None only with HTTPS (production)', function sameSite() {
    assert.equal(problemsOf({ COOKIE_SAMESITE: 'none' }).length, 1);
    assert.equal(buildConfig({ ...PRODUCTION, COOKIE_SAMESITE: 'None' }).cookie.sameSite, 'none');
    assert.equal(problemsOf({ COOKIE_SAMESITE: 'sometimes' }).length, 1);
  });

  it('adds extra CORS origins without duplicates', function cors() {
    const config = buildConfig({ CLIENT_URL: 'http://localhost:5173', CORS_ORIGINS: 'http://localhost:5173, http://127.0.0.1:5173/' });
    assert.deepEqual(config.corsOrigins, ['http://localhost:5173', 'http://127.0.0.1:5173']);
  });

  it('returns a frozen object', function frozen() {
    const config = buildConfig({});
    assert.ok(Object.isFrozen(config) && Object.isFrozen(config.jwt));
  });
});
