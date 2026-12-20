import { body, param, query } from 'express-validator';
import { textRule, idParam, idBody } from './common.js';
import { isValidDate } from '../lib/trip-dates.js';
import { CURRENCY_CODES, MAX_AMOUNT_MINOR } from '../lib/money.js';
import { CATEGORIES, PRIORITIES, LIMITS } from '../lib/place-fields.js';
import { isClockTime, parseHours } from '../lib/clock-times.js';

function dateRule(field, { optional = false } = {}) {
  const chain = body(field);
  if (optional) chain.optional();
  return chain.custom(isValidDate).withMessage('Enter a real date (YYYY-MM-DD)');
}

function amountRule(field, label) {
  return body(field).optional()
    .isInt({ min: 0, max: MAX_AMOUNT_MINOR }).withMessage(`${label} must be a whole number of minor units (paise, cents) from 0`).bail()
    .toInt();
}

// The trip fields, required on create and optional on update.
function tripFields(optional) {
  return [
    textRule('title', 'Title', { min: 2, max: 80, optional }),
    textRule('destination', 'Destination', { min: 2, max: 80, optional }),
    dateRule('startDate', { optional }),
    dateRule('endDate', { optional }),
    (optional ? body('currency').optional() : body('currency')).isIn(CURRENCY_CODES).withMessage(`Currency must be one of ${CURRENCY_CODES.join(', ')}`),
    amountRule('budgetMinor', 'Budget')
  ];
}

export const createTripRules = tripFields(false);
export const updateTripRules = [idParam('tripId'), ...tripFields(true)];
export const tripIdRules = [idParam('tripId')];

export const updateDayRules = [
  idParam('dayId'),
  textRule('title', 'Title', { min: 0, max: 80, optional: true }),
  textRule('notes', 'Notes', { min: 0, max: 1000, optional: true }),
  body('startTime').optional().custom(isClockTime).withMessage('Start time must be HH:MM'),
  body('endTime').optional().custom(function endTime(value) { return value === '24:00' || isClockTime(value); }).withMessage('End time must be HH:MM')
];

// Nested objects are checked whole with custom validators, so null ("no
// coordinates", "no hours known") is a valid value and nothing else slips in.
function isLocation(value) {
  return value === null || (typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(function known(key) { return key === 'lat' || key === 'lng'; })
    && typeof value.lat === 'number' && value.lat >= -90 && value.lat <= 90
    && typeof value.lng === 'number' && value.lng >= -180 && value.lng <= 180);
}

function isHours(value) {
  if (value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value) || typeof value.open !== 'string' || typeof value.close !== 'string') return false;
  return Object.keys(value).length === 2 && Boolean(parseHours(`${value.open}-${value.close}`));
}

function placeFields() {
  return [
    textRule('name', 'Name', { min: 1, max: LIMITS.nameLength, optional: true }),
    body('category').optional().isIn(CATEGORIES).withMessage(`Category must be one of ${CATEGORIES.join(', ')}`),
    body('location').optional().custom(isLocation).withMessage('Location must be { lat, lng } in degrees, or null'),
    body('durationMinutes').optional().isInt({ min: LIMITS.minDuration, max: LIMITS.maxDuration }).withMessage(`Duration must be ${LIMITS.minDuration}–${LIMITS.maxDuration} minutes`).bail().toInt(),
    amountRule('costMinor', 'Cost'),
    body('openingHours').optional().custom(isHours).withMessage('Opening hours must be { open: "HH:MM", close: "HH:MM" }, or null'),
    body('priority').optional().isInt().bail().toInt().isIn(PRIORITIES).withMessage('Priority must be 1 (must see), 2 or 3 (if there is time)'),
    body('fixedStart').optional({ values: 'undefined' }).custom(function fixed(value) { return value === null || isClockTime(value); }).withMessage('Fixed start must be HH:MM, or null'),
    textRule('notes', 'Notes', { min: 0, max: LIMITS.notesLength, optional: true })
  ];
}

export const createPlaceRules = [
  idParam('dayId'),
  idBody('catalogPlaceId', { optional: true }),
  ...placeFields(),
  body('index').optional().isInt({ min: 0, max: 1000 }).withMessage('index must be a whole number from 0').toInt()
];

export const updatePlaceRules = [
  idParam('placeId'),
  ...placeFields(),
  // Optional optimistic check (B10): if given and the place has changed
  // since, the server answers 409 with its current version.
  body('version').optional().isInt({ min: 0 }).withMessage('version must be a whole number').toInt()
];

export const movePlaceRules = [
  idParam('placeId'),
  idBody('dayId', { optional: true }),
  body('index').isInt({ min: 0, max: 1000 }).withMessage('index must be a whole number from 0').toInt()
];

export const placeIdRules = [idParam('placeId')];

export const catalogListRules = [
  query('city').optional().isString().bail().trim().isLength({ min: 1, max: 60 }),
  query('category').optional().isIn(CATEGORIES).withMessage(`category must be one of ${CATEGORIES.join(', ')}`),
  query('page').optional().isInt({ min: 1, max: 1000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
];

export const catalogIdRules = [param('catalogPlaceId').isMongoId().withMessage('Not found')];

function optionalId(location, field) {
  return location(field).optional().isString().bail().isMongoId().withMessage(`${field} is not a valid id`);
}

export const previewRouteRules = [idParam('dayId'), optionalId(query, 'startPlaceId'), optionalId(query, 'endPlaceId')];
export const applyRouteRules = [idParam('dayId'), optionalId(body, 'startPlaceId'), optionalId(body, 'endPlaceId')];
export const dayIdRules = [idParam('dayId')];

export const searchRules = [
  query('q').isString().withMessage('Type something to search for').bail().trim().isLength({ min: 1, max: 100 }).withMessage('Search text must be 1–100 characters'),
  query('city').optional().isString().bail().trim().isLength({ min: 1, max: 60 }),
  query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('limit must be 1–50').toInt()
];
