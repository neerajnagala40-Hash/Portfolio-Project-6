import { body } from 'express-validator';
import { emailRule, newPasswordRule, loginPasswordRule } from './common.js';

export const registerRules = [
  body('name').isString().withMessage('Enter your name').bail().trim().isLength({ min: 2, max: 60 }).withMessage('Name must be 2–60 characters'),
  emailRule(),
  newPasswordRule()
];

export const loginRules = [emailRule(), loginPasswordRule()];
