// The expense form's state (useReducer) and its conversion to the API's
// payload. Pure, so the tricky parts (money parsing, who is in the split)
// are tested without a browser.
import { parseMoney, toInputValue } from '../../lib/money.js';
import { previewSplit } from './money-logic.js';

// members: [{ user: { id, name } }] in member order.
export function emptyExpenseForm({ members, meId, date }) {
  const people = {};
  for (const m of members) people[m.user.id] = { included: true, weight: '1', amount: '' };
  return { description: '', amount: '', category: 'food', date, paidBy: meId, mode: 'equal', people };
}

export function formFromExpense(expense, members, currency) {
  const people = {};
  const byUser = new Map(expense.shares.map(function entry(s) { return [s.user, s]; }));
  for (const m of members) {
    const share = byUser.get(m.user.id);
    people[m.user.id] = {
      included: Boolean(share),
      weight: share && share.weight !== null ? String(share.weight) : '1',
      amount: share ? toInputValue(share.requestedMinor ?? share.amountMinor, currency) : ''
    };
  }
  return { description: expense.description, amount: toInputValue(expense.amountMinor, currency), category: expense.category, date: expense.date, paidBy: expense.paidBy, mode: expense.splitMode, people };
}

export function expenseFormReducer(state, action) {
  switch (action.type) {
    case 'load': return action.form;
    case 'set': return { ...state, [action.field]: action.value };
    case 'person': return { ...state, people: { ...state.people, [action.userId]: { ...state.people[action.userId], [action.field]: action.value } } };
    case 'everyone': {
      const people = {};
      for (const [id, p] of Object.entries(state.people)) people[id] = { ...p, included: action.value };
      return { ...state, people };
    }
    default: return state;
  }
}

// Who is in the split, in member order, with what they asked for.
export function participantsOf(form, members, currency) {
  return members
    .filter(function included(m) { return form.people[m.user.id] && form.people[m.user.id].included; })
    .map(function participant(m) {
      const p = form.people[m.user.id];
      if (form.mode === 'shares') return { user: m.user.id, weight: /^\d+$/.test(p.weight) ? Number(p.weight) : NaN };
      if (form.mode === 'exact') return { user: m.user.id, amountMinor: parseMoney(p.amount, currency) ?? 0 };
      return { user: m.user.id };
    });
}

// → { payload } or { errors: { field: message } }
export function expensePayload(form, members, currency) {
  const errors = {};
  const description = form.description.trim();
  if (!description) errors.description = 'Say what it was for';
  else if (description.length > 100) errors.description = 'At most 100 characters';
  const amountMinor = parseMoney(form.amount, currency);
  if (amountMinor === null || Number.isNaN(amountMinor) || amountMinor <= 0) errors.amountMinor = 'Enter an amount above zero, like 1250.50';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) errors.date = 'Choose a date';
  if (!form.paidBy) errors.paidBy = 'Choose who paid';

  const participants = participantsOf(form, members, currency);
  if (participants.length === 0) errors.split = 'Choose at least one person to split with';
  else if (form.mode === 'shares' && participants.some(function bad(p) { return Number.isNaN(p.weight) || p.weight > 100; })) errors.split = 'Shares are whole numbers from 0 to 100';
  else if (form.mode === 'exact' && participants.some(function bad(p) { return Number.isNaN(p.amountMinor); })) errors.split = 'Check the amounts: numbers like 250.50';
  else if (!errors.amountMinor) {
    const { problem } = previewSplit({ mode: form.mode, totalMinor: amountMinor, participants });
    if (typeof problem === 'string') errors.split = problem;
    else if (problem) errors.split = 'The amounts must add up to the total';
  }
  if (Object.keys(errors).length) return { errors };
  return { payload: { description, amountMinor, category: form.category, date: form.date, paidBy: form.paidBy, split: { mode: form.mode, participants } } };
}
