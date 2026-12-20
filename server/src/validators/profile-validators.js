import { body } from 'express-validator';
import { newPasswordRule, loginPasswordRule, idParam } from './common.js';

export const updateProfileRules = [
  body('name').isString().withMessage('Enter your name').bail().trim().isLength({ min: 2, max: 60 }).withMessage('Name must be 2–60 characters')
];

export const changePasswordRules = [
  loginPasswordRule('currentPassword'),
  newPasswordRule('newPassword')
];

export const userIdRules = [idParam('userId')];
