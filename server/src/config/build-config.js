// Turns raw environment variables into one validated, frozen config object.
// Why a pure function (no dotenv, no process.env inside): the unit tests can
// feed it any environment and check that bad ones are refused, without
// touching the real environment of the test process.

const ENVIRONMENTS = ['development', 'test', 'production'];

// Development and test get working defaults so `npm run dev` and `npm test`
// run on a fresh clone with no .env. Production gets none: a missing secret
// there must stop the app at start-up, not fail later on the first login.
const DEV_SECRET = 'dev-only-secret-change-me-dev-only-secret';
const TEST_SECRET = 'test-only-secret-not-for-production-use-1234';
const COOKIE_MODES = ['strict', 'lax', 'none'];

export class ConfigError extends Error {
  constructor(problems) {
    super('Invalid configuration:\n  - ' + problems.join('\n  - '));
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

function toInt(value, fallback) {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) ? n : NaN;
}

function toList(value) {
  if (!value) return [];
  return value.split(',').map(function trim(item) { return item.trim().replace(/\/$/, ''); }).filter(Boolean);
}

function isLocalMongoUri(uri) {
  return /^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri);
}

export function buildConfig(env) {
  const problems = [];
  const nodeEnv = env.NODE_ENV || 'development';
  if (!ENVIRONMENTS.includes(nodeEnv)) {
    problems.push(`NODE_ENV must be one of ${ENVIRONMENTS.join(', ')} (got "${nodeEnv}")`);
  }
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';

  function secret(name) {
    const value = env[name];
    if (value) {
      if (value.length < 32) problems.push(`${name} must be at least 32 characters`);
      return value;
    }
    if (isProduction) {
      problems.push(`${name} is required in production`);
      return '';
    }
    return (isTest ? TEST_SECRET : DEV_SECRET) + name;
  }

  // Tests read TEST_MONGODB_URI only, never MONGODB_URI: a developer's .env
  // points MONGODB_URI at tripweave-dev (or worse, Atlas), and the test suite
  // empties its database before every test.
  let mongoUri;
  if (isTest) {
    mongoUri = env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/tripweave-test?replicaSet=rs0';
    if (!isLocalMongoUri(mongoUri) || !/-test(\?|$)/.test(mongoUri)) {
      problems.push('TEST_MONGODB_URI must be a local database whose name ends in "-test"');
    }
  } else {
    mongoUri = env.MONGODB_URI || (isProduction ? '' : 'mongodb://127.0.0.1:27017/tripweave-dev?replicaSet=rs0');
    if (!mongoUri) problems.push('MONGODB_URI is required in production');
  }

  const port = toInt(env.PORT, 4000);
  if (!(port >= 0 && port <= 65535)) problems.push('PORT must be a whole number between 0 and 65535');
  // Which network interface to listen on. Empty = all (development). On EC2
  // it is 127.0.0.1: only Nginx on the same machine can reach Node, even if
  // the firewall were opened by mistake.
  const host = env.HOST || '';
  if (host && !/^(127\.0\.0\.1|0\.0\.0\.0|localhost|::1?)$/.test(host)) problems.push('HOST must be 127.0.0.1, localhost, 0.0.0.0, ::1 or empty');

  // Number of proxies in front of the app. On EC2 it is exactly one: Nginx on
  // the same machine (B14). The Render fallback for the API sets 3 (measured in
  // Project 4: Cloudflare, Render's load balancer and a local proxy).
  const trustProxyHops = toInt(env.TRUST_PROXY_HOPS, isProduction ? 1 : 0);
  if (!(trustProxyHops >= 0 && trustProxyHops <= 10)) problems.push('TRUST_PROXY_HOPS must be a whole number from 0 to 10');

  const smtpPort = toInt(env.SMTP_PORT, 2525);
  if (Number.isNaN(smtpPort)) problems.push('SMTP_PORT must be a whole number');
  const smtp = { host: env.SMTP_HOST || '', port: smtpPort, user: env.SMTP_USER || '', pass: env.SMTP_PASS || '' };
  if (isProduction && (!smtp.host || !smtp.user || !smtp.pass)) {
    problems.push('SMTP_HOST, SMTP_USER and SMTP_PASS are required in production');
  }
  const mailFrom = env.MAIL_FROM || 'TripWeave <no-reply@tripweave.local>';
  if (isProduction && !env.MAIL_FROM) problems.push('MAIL_FROM is required in production');

  const ops = { user: env.OPS_USER || '', password: env.OPS_PASSWORD || '' };
  if (ops.password && ops.password.length < 12) problems.push('OPS_PASSWORD must be at least 12 characters');

  // Where the React app lives: invite and reminder emails link there, and it
  // is the only browser origin allowed by CORS (for the Socket.io connection).
  const clientUrl = (env.CLIENT_URL || (isProduction ? '' : 'http://localhost:5173')).replace(/\/$/, '');
  if (!clientUrl) problems.push('CLIENT_URL is required in production (the React site address)');
  const corsOrigins = Array.from(new Set([clientUrl, ...toList(env.CORS_ORIGINS)].filter(Boolean)));

  // SameSite for the refresh cookie. "strict" works because the client calls
  // /api on its own origin (Vite proxy locally, Render rewrite to EC2 live), so the
  // cookie is first-party. "none" is the documented fallback if the API is
  // ever called cross-site; it needs Secure (HTTPS).
  const cookieSameSite = (env.COOKIE_SAMESITE || 'strict').toLowerCase();
  if (!COOKIE_MODES.includes(cookieSameSite)) problems.push(`COOKIE_SAMESITE must be one of ${COOKIE_MODES.join(', ')}`);
  if (cookieSameSite === 'none' && !isProduction) problems.push('COOKIE_SAMESITE=none needs HTTPS, so it is only allowed in production');

  // Hourly is enough: reminders are "3 days before the trip" and a weekly
  // digest, and each is sent once (idempotency keys), whenever the job runs.
  const reminderMinutes = toInt(env.REMINDER_INTERVAL_MINUTES, 60);
  if (!(reminderMinutes >= 1 && reminderMinutes <= 1440)) problems.push('REMINDER_INTERVAL_MINUTES must be 1 to 1440');

  // Only the access token is a JWT. Refresh tokens are random strings stored
  // hashed in the database, so they can be revoked and rotated (a JWT can't
  // be "un-issued" before it expires).
  const accessSecret = secret('JWT_SECRET');
  const refreshDays = toInt(env.REFRESH_TOKEN_DAYS, 7);
  if (!(refreshDays >= 1 && refreshDays <= 90)) problems.push('REFRESH_TOKEN_DAYS must be 1 to 90');

  if (problems.length > 0) throw new ConfigError(problems);

  return Object.freeze({
    env: nodeEnv,
    isProduction,
    isTest,
    isDevelopment: nodeEnv === 'development',
    port,
    host,
    trustProxyHops,
    appUrl: (env.APP_URL || env.RENDER_EXTERNAL_URL || `http://localhost:${port}`).replace(/\/$/, ''),
    clientUrl,
    corsOrigins: Object.freeze(corsOrigins),
    mongoUri,
    jwt: Object.freeze({
      secret: accessSecret,
      // Short access tokens limit the damage of a stolen one; the refresh
      // cookie quietly gets a new one, so users don't notice.
      accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN || '15m',
      refreshDays
    }),
    cookie: Object.freeze({ sameSite: cookieSameSite, secure: isProduction }),
    logLevel: env.LOG_LEVEL || (isTest ? 'error' : 'info'),
    // Bcrypt cost 12 in real use; tests use the minimum (4) so hundreds of
    // hashes don't take minutes. The hashing code path is identical.
    bcryptRounds: isTest ? 4 : 12,
    smtp: Object.freeze(smtp),
    mailFrom,
    ops: Object.freeze(ops),
    // The reminder job doesn't run by itself in tests; they call it directly.
    reminders: Object.freeze({ enabled: !isTest && env.REMINDERS_ENABLED !== 'false', intervalMinutes: reminderMinutes })
  });
}
