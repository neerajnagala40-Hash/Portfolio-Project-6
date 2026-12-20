// Builds the Express app. It does not listen: server.js does that, and the
// integration tests call listen(0) on a random port.
import express from 'express';
import cookieParser from 'cookie-parser';
import config from './config/index.js';
import { databaseState } from './config/database.js';
import securityHeaders from './middleware/security-headers.js';
import requestLogger from './middleware/request-logger.js';
import notFound from './middleware/not-found.js';
import errorHandler from './middleware/error-handler.js';
import { createLoginLimiter } from './middleware/login-limiter.js';
import { createApiRouter } from './routes/index.js';
import { createOpsRouter } from './routes/ops-routes.js';
import { createDocsRouter } from './routes/docs-routes.js';

// Options let tests inject a login limiter with a fake clock.
// ops: { user, password } for tests; production reads OPS_USER/OPS_PASSWORD.
export function createApp({ loginLimiter = createLoginLimiter(), ops = null } = {}) {
  const app = express();
  app.locals.loginLimiter = loginLimiter;

  // On EC2 exactly one proxy (Nginx) sits in front of the app. Trusting
  // exactly that many hops makes req.secure and req.ip correct (Project 4
  // found this on the live site); trusting more would let a client fake its
  // IP with its own X-Forwarded-For header.
  if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);
  app.disable('x-powered-by');

  app.use(securityHeaders);
  app.use(requestLogger);
  // Small limit: no JSON body needs more (pictures go through Multer).
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/healthz', function healthCheck(req, res) {
    const db = databaseState();
    // 503 when the database is down so uptime checks notice.
    res.status(db === 'up' ? 200 : 503).json({ status: db === 'up' ? 'ok' : 'degraded', database: db, uptimeSeconds: Math.round(process.uptime()) });
  });

  // The API's own address opened in a browser: say what this is and where
  // the app is, instead of a bare 404.
  app.get('/', function apiHome(req, res) {
    res.json({ name: 'TripWeave API', app: config.clientUrl, docs: '/api-docs', health: '/healthz' });
  });

  app.use(createDocsRouter());
  const apiRouter = createApiRouter({ loginLimiter });
  // Kept for the docs test, which lists every route.
  app.locals.apiRouter = apiRouter;
  app.use('/api', apiRouter);

  app.use(createOpsRouter(ops ? { ops } : {}));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
