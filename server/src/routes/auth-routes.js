import express from 'express';
import authenticate from '../middleware/authenticate.js';
import requireClientHeader from '../middleware/require-client-header.js';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/auth-validators.js';
import * as auth from '../controllers/auth-controller.js';

export function createAuthRouter({ loginLimiter }) {
  const router = express.Router();
  router.post('/register', rules.registerRules, rejectInvalid, auth.register);
  router.post('/login', rules.loginRules, rejectInvalid, auth.createLoginHandler(loginLimiter));
  // The two routes that read the refresh cookie also need the client header (CSRF).
  router.post('/refresh', requireClientHeader, auth.refresh);
  router.post('/logout', requireClientHeader, auth.logout);
  router.post('/logout-all', requireClientHeader, authenticate, auth.logoutAll);
  return router;
}
