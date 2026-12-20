// Shared validation helpers (express-validator).
// Every text field starts with isString(): a JSON object ({ "$gt": "" }) or an
// array is refused before it can reach a MongoDB query (NoSQL injection).
// Text is not HTML-escaped here: React escapes on output, so escaping on
// input would show "&amp;" to users.
import { body, param, query, validationResult, matchedData } from 'express-validator';
import { NotFoundError, ValidationFailedError } from '../errors/app-error.js';

export const PASSWORD_MIN = 8;
// bcrypt ignores everything after 72 bytes; refusing longer passwords keeps
// "the password you typed is the password that's checked" true.
export const PASSWORD_MAX_BYTES = 72;

export function emailRule(field = 'email') {
  return body(field).isString().withMessage('Enter an email address').bail()
    .trim().toLowerCase()
    .isEmail().withMessage('Enter a valid email address').bail()
    .isLength({ max: 254 }).withMessage('Email is too long');
}

export function newPasswordRule(field = 'password') {
  return body(field).isString().withMessage('Enter a password').bail()
    .isLength({ min: PASSWORD_MIN }).withMessage(`Password must be at least ${PASSWORD_MIN} characters`).bail()
    .custom(function maxBytes(value) { return Buffer.byteLength(value) <= PASSWORD_MAX_BYTES; }).withMessage(`Password must be at most ${PASSWORD_MAX_BYTES} bytes`);
}

// Login only checks the shape: the rules for new passwords may change later
// and old accounts must still be able to log in.
export function loginPasswordRule(field = 'password') {
  return body(field).isString().withMessage('Enter your password').bail()
    .isLength({ min: 1, max: 200 }).withMessage('Enter your password');
}

export function textRule(field, label, { min = 1, max = 100, optional = false } = {}) {
  const chain = body(field);
  if (optional) chain.optional();
  return chain.isString().withMessage(`${label} must be text`).bail()
    .trim().isLength({ min, max }).withMessage(min > 0 ? `${label} must be ${min}–${max} characters` : `${label} must be at most ${max} characters`);
}

// Ids in the URL are checked before any query: "not-an-id" is a 404, not a 500.
export function idParam(name) {
  return param(name).isMongoId().withMessage('Not found');
}

export function idBody(field, { optional = false } = {}) {
  const chain = body(field);
  if (optional) chain.optional({ values: 'null' });
  return chain.isString().bail().isMongoId().withMessage(`${field} is not a valid id`);
}

export function pageQuery() {
  return [
    query('page').optional().isInt({ min: 1, max: 1000 }).withMessage('page must be 1–1000').toInt(),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be 1–100').toInt()
  ];
}

// Stops with a 400 listing every invalid field. A malformed id in the URL is
// a 404: the thing can't exist, and "invalid id" would only help guessing.
export function rejectInvalid(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const errors = result.array();
  if (errors.some(function isPathId(error) { return error.location === 'params'; })) {
    return next(new NotFoundError());
  }
  const details = errors.map(function toDetail(error) { return { field: error.path, message: error.msg }; });
  next(new ValidationFailedError(details));
}

// Only fields that a rule declared (matchedData), so a request can't set
// fields it shouldn't ("role": "owner", "trip": "…"): no mass assignment.
export function validData(req, locations = ['body']) {
  return matchedData(req, { locations, includeOptionals: false });
}
