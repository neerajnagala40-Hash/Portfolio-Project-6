// The /api router: CORS, no-store, public routes, then authenticate, then the
// resource routers.
import express from 'express';
import cors from 'cors';
import config from '../config/index.js';
import authenticate from '../middleware/authenticate.js';
import notFound from '../middleware/not-found.js';
import { createLoginLimiter } from '../middleware/login-limiter.js';
import { CLIENT_HEADER } from '../middleware/require-client-header.js';
import { createAuthRouter } from './auth-routes.js';
import { createProfileRouter, createPublicUserRouter } from './profile-routes.js';
import { createTripRouter, createCatalogRouter, createPublicShareRouter } from './trip-routes.js';
import { createCollabRouter, createPublicInviteRouter } from './collab-routes.js';

export function corsOptions() {
  return {
    // Only the React site's address. Requests without an Origin header
    // (Postman, curl, Render's rewrite proxy) aren't browsers: CORS is a
    // browser rule and doesn't apply to them.
    origin: function checkOrigin(origin, callback) {
      callback(null, !origin || config.corsOrigins.includes(origin));
    },
    // Needed only for the cookie fallback (COOKIE_SAMESITE=none, cross-site).
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type', CLIENT_HEADER, 'X-Socket-Id'],
    exposedHeaders: ['Retry-After', 'X-Request-Id'],
    maxAge: 600
  };
}

export function createApiRouter({ loginLimiter = createLoginLimiter() } = {}) {
  const router = express.Router();
  router.use(cors(corsOptions()));
  router.use(function noStore(req, res, next) {
    // Responses are personal (trips, balances): never cached by proxies.
    // Avatars override this with their own long-lived caching.
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/', function apiIndex(req, res) {
    res.json({ name: 'TripWeave API', version: '1.0.0', docs: '/api-docs' });
  });
  // Mounts are recorded so docs/list-routes.js can list every route.
  router.mounts = [];
  function mount(prefix, subRouter) {
    router.mounts.push({ prefix, router: subRouter });
    if (prefix) router.use(prefix, subRouter);
    else router.use(subRouter);
  }

  mount('/auth', createAuthRouter({ loginLimiter }));
  mount('', createPublicUserRouter());
  mount('', createPublicInviteRouter());
  mount('', createPublicShareRouter());

  router.use(authenticate);
  mount('', createProfileRouter());
  mount('', createTripRouter());
  mount('', createCatalogRouter());
  mount('', createCollabRouter());

  router.use(notFound);
  return router;
}
