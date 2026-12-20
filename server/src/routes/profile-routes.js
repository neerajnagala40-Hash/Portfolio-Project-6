import express from 'express';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/profile-validators.js';
import uploadAvatar from '../middleware/upload.js';
import * as profile from '../controllers/profile-controller.js';

// Routes for the signed-in user (mounted after authenticate).
export function createProfileRouter() {
  const router = express.Router();
  router.get('/me', profile.getProfile);
  router.patch('/me', rules.updateProfileRules, rejectInvalid, profile.updateProfile);
  router.post('/me/password', rules.changePasswordRules, rejectInvalid, profile.changePassword);
  router.put('/me/avatar', uploadAvatar, profile.uploadAvatar);
  router.delete('/me/avatar', profile.removeAvatar);
  return router;
}

// Public: avatars are shown with <img src>, which sends no token.
export function createPublicUserRouter() {
  const router = express.Router();
  router.get('/users/:userId/avatar', rules.userIdRules, rejectInvalid, profile.serveAvatar);
  return router;
}
