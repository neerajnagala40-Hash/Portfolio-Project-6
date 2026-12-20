// /ops: a small JSON status page for the owner (uptime, database, live
// connections, the reminder job, PM2 restarts), behind HTTP basic auth
// (express-basic-auth, adapted from Project 5). Basic auth sends the password
// with every request, so it is only acceptable over HTTPS (Nginx + certbot on
// EC2) and for one admin. It answers 404 unless OPS_USER and OPS_PASSWORD
// are both set.
import express from 'express';
import basicAuth from 'express-basic-auth';
import config from '../config/index.js';
import { databaseState } from '../config/database.js';
import { createLoginLimiter, minutesText } from '../middleware/login-limiter.js';
import { NotFoundError, TooManyRequestsError } from '../errors/app-error.js';
import { User, Trip, Place, Expense } from '../models/index.js';
import { socketStats } from '../sockets/index.js';
import { reminderStatus } from '../services/reminder-job.js';

export function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return [days && `${days} d`, (days || hours) && `${hours} h`, `${minutes} min`].filter(Boolean).join(' ');
}

// PM2 starts the app with its own details in the environment (pm_id and
// restart_time among them). Outside PM2 (development, tests) they're absent.
function pm2Info(env = process.env) {
  if (env.pm_id === undefined) return null;
  return { id: Number(env.pm_id), name: env.name || null, restarts: env.restart_time === undefined ? null : Number(env.restart_time) };
}

export function createOpsRouter({ ops = config.ops, limiter = createLoginLimiter({ maxPerAccount: 10, maxPerIp: 20 }) } = {}) {
  const router = express.Router();
  const enabled = Boolean(ops.user && ops.password);

  router.use('/ops', function opsGuard(req, res, next) {
    if (!enabled) return next(new NotFoundError('Page not found'));
    res.setHeader('Cache-Control', 'no-store');
    // Basic auth has no lockout of its own: the same failure limiter as logins.
    const wait = limiter.retryAfter(req, 'ops');
    if (wait > 0) return next(new TooManyRequestsError(wait, `Too many failed attempts. Try again in ${minutesText(wait)}`));
    next();
  }, basicAuth({
    // safeCompare runs in constant time, so response timing doesn't leak how
    // much of the password was right. Both checks always run (& not &&).
    authorizer: function checkCredentials(user, password) {
      return Boolean(basicAuth.safeCompare(user, ops.user) & basicAuth.safeCompare(password, ops.password));
    },
    challenge: true,
    realm: 'TripWeave ops',
    unauthorizedResponse: function countFailure(req) {
      if (req.get('authorization')) limiter.failed(req, 'ops');
      return { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } };
    }
  }), function resetFailures(req, res, next) {
    limiter.succeeded(req, 'ops');
    next();
  });

  router.get('/ops', async function opsStatus(req, res) {
    const db = databaseState();
    let counts = null;
    if (db === 'up') {
      // Estimated counts read collection metadata: instant, never a scan.
      const [users, trips, places, expenses] = await Promise.all([
        User.estimatedDocumentCount(), Trip.estimatedDocumentCount(), Place.estimatedDocumentCount(), Expense.estimatedDocumentCount()
      ]);
      counts = { users, trips, places, expenses };
    }
    const memory = process.memoryUsage();
    res.json({
      environment: config.env,
      nodeVersion: process.version,
      uptime: formatUptime(Math.round(process.uptime())),
      database: db,
      memoryMb: Math.round(memory.rss / 1024 / 1024),
      pm2: pm2Info(),
      sockets: socketStats(),
      reminders: reminderStatus(),
      counts
    });
  });

  return router;
}
