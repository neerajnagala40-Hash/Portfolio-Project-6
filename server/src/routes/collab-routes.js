// Invites, members and the activity log.
import express from 'express';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/collab-validators.js';
import { access } from '../middleware/access.js';
import * as invites from '../controllers/invites-controller.js';
import * as members from '../controllers/members-controller.js';
import * as activity from '../controllers/activity-controller.js';

// Before authentication: the invite page shows who invited whom before the
// visitor has an account. The token itself is the permission.
export function createPublicInviteRouter() {
  const router = express.Router();
  router.post('/invites/preview', rules.tokenRules, rejectInvalid, invites.preview);
  return router;
}

export function createCollabRouter() {
  const router = express.Router();
  router.get('/trips/:tripId/invites', rules.tripIdRules, rejectInvalid, access('trip', 'invites.manage'), invites.listForTrip);
  router.post('/trips/:tripId/invites', rules.createInviteRules, rejectInvalid, access('trip', 'invites.manage'), invites.create);
  router.delete('/trips/:tripId/invites/:inviteId', rules.tripInviteRules, rejectInvalid, access('trip', 'invites.manage'), invites.revoke);

  router.get('/me/invites', invites.listMine);
  router.post('/invites/accept', rules.tokenRules, rejectInvalid, invites.acceptByToken);
  router.post('/invites/:inviteId/accept', rules.inviteIdRules, rejectInvalid, invites.acceptById);
  router.delete('/invites/:inviteId', rules.inviteIdRules, rejectInvalid, invites.decline);

  router.patch('/trips/:tripId/members/:userId', rules.memberRoleRules, rejectInvalid, access('trip', 'members.manage'), members.changeRole);
  // Any member may call it (to leave); removing someone else is checked inside.
  router.delete('/trips/:tripId/members/:userId', rules.memberRules, rejectInvalid, access('trip', 'trip.view'), members.remove);

  router.get('/trips/:tripId/activity', rules.activityRules, rejectInvalid, access('trip', 'trip.view'), activity.list);
  return router;
}
