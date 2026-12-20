// Invites, members and the activity log.
import { body, param, query } from 'express-validator';
import { emailRule, idParam } from './common.js';
import { ROLES } from '../lib/permissions.js';

function roleRule() {
  return body('role').isString().bail().isIn(ROLES).withMessage(`Role must be one of ${ROLES.join(', ')}`);
}

// 32 random bytes in base64url = 43 characters.
function tokenRule() {
  return body('token').isString().withMessage('The invitation link is incomplete').bail()
    .matches(/^[A-Za-z0-9_-]{43}$/).withMessage('The invitation link is incomplete');
}

export const tripIdRules = [idParam('tripId')];
export const createInviteRules = [idParam('tripId'), emailRule('email'), roleRule()];
export const tripInviteRules = [idParam('tripId'), idParam('inviteId')];
export const inviteIdRules = [idParam('inviteId')];
export const tokenRules = [tokenRule()];
export const memberRoleRules = [idParam('tripId'), param('userId').isMongoId().withMessage('Not found'), roleRule()];
export const memberRules = [idParam('tripId'), param('userId').isMongoId().withMessage('Not found')];
export const activityRules = [
  idParam('tripId'),
  query('before').optional().isMongoId().withMessage('before must be an activity id'),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be 1–50').toInt()
];
