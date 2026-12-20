// Expenses and settlements.
import { body, query } from 'express-validator';
import { idParam, textRule } from './common.js';
import { MAX_AMOUNT_MINOR } from '../lib/money.js';
import { SPLIT_MODES, MAX_SHARE_WEIGHT } from '../lib/splits.js';
import { isValidDate } from '../lib/trip-dates.js';
import { EXPENSE_CATEGORIES } from '../models/expense.js';
import { LIMITS } from '../lib/place-fields.js';

function amountRule(field, { optional = false, min = 1 } = {}) {
  const chain = body(field);
  if (optional) chain.optional();
  return chain.isInt({ min, max: MAX_AMOUNT_MINOR }).withMessage(`Enter an amount (whole minor units, ${min}–${MAX_AMOUNT_MINOR})`).bail().toInt();
}

function expenseFields(optional) {
  function maybe(chain) { return optional ? chain.optional() : chain; }
  return [
    textRule('description', 'Description', { max: 100, optional }),
    amountRule('amountMinor', { optional }),
    maybe(body('category')).isString().bail().isIn(EXPENSE_CATEGORIES).withMessage(`Category must be one of ${EXPENSE_CATEGORIES.join(', ')}`),
    maybe(body('date')).isString().bail().custom(isValidDate).withMessage('Date must be YYYY-MM-DD'),
    maybe(body('paidBy')).isString().bail().isMongoId().withMessage('Choose who paid'),
    maybe(body('split.mode')).isString().bail().isIn(SPLIT_MODES).withMessage(`Split must be one of ${SPLIT_MODES.join(', ')}`),
    maybe(body('split.participants')).isArray({ min: 1, max: LIMITS.membersPerTrip }).withMessage('Choose who shares this expense'),
    body('split.participants.*.user').isString().bail().isMongoId().withMessage('Not a valid person'),
    body('split.participants.*.weight').optional({ values: 'null' }).isInt({ min: 0, max: MAX_SHARE_WEIGHT }).withMessage(`Shares must be 0–${MAX_SHARE_WEIGHT}`).toInt(),
    body('split.participants.*.amountMinor').optional({ values: 'null' }).isInt({ min: 0, max: MAX_AMOUNT_MINOR }).withMessage('Amounts must be whole minor units').toInt()
  ];
}

export const listExpensesRules = [idParam('tripId'), query('category').optional().isIn(EXPENSE_CATEGORIES).withMessage('Unknown category')];
export const createExpenseRules = [idParam('tripId'), ...expenseFields(false)];
export const updateExpenseRules = [idParam('expenseId'), ...expenseFields(true), body('version').optional().isInt({ min: 0 }).toInt()];
export const expenseIdRules = [idParam('expenseId')];
export const balancesRules = [idParam('tripId')];
export const createSettlementRules = [
  idParam('tripId'),
  body('from').isString().bail().isMongoId().withMessage('Choose who paid'),
  body('to').isString().bail().isMongoId().withMessage('Choose who received it'),
  amountRule('amountMinor'),
  textRule('note', 'Note', { min: 0, max: 200, optional: true })
];
export const settlementIdRules = [idParam('settlementId')];
