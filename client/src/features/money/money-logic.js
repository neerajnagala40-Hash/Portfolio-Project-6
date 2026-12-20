// Pure helpers for the Money tab (no React, no network): previews and
// summaries. The server recomputes and is the source of truth; the preview
// only shows people what they'll get before they press Save.

export const EXPENSE_CATEGORIES = Object.freeze(['food', 'transport', 'lodging', 'activities', 'shopping', 'other']);
export const CATEGORY_TEXT = Object.freeze({ food: 'Food', transport: 'Transport', lodging: 'Lodging', activities: 'Activities', shopping: 'Shopping', other: 'Other' });
export const SPLIT_TEXT = Object.freeze({ equal: 'Equally', shares: 'By shares', exact: 'Exact amounts' });

// Same rule as the server's lib/splits.js (kept in step by a test on each
// side with the same examples): leftover minor units go one each to the
// first participants, in member order.
export function previewSplit({ mode, totalMinor, participants }) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0 || participants.length === 0) return { shares: [], problem: totalMinor > 0 ? 'Choose at least one person' : null };
  if (mode === 'equal') {
    const base = Math.floor(totalMinor / participants.length);
    let remainder = totalMinor - base * participants.length;
    return {
      shares: participants.map(function share(p) {
        const extra = remainder > 0 ? 1 : 0;
        remainder -= extra;
        return { user: p.user, amountMinor: base + extra };
      }),
      problem: null
    };
  }
  if (mode === 'shares') {
    const totalWeight = participants.reduce(function sum(acc, p) { return acc + (p.weight || 0); }, 0);
    if (totalWeight === 0) return { shares: [], problem: 'Give at least one person a share' };
    const amounts = participants.map(function floorShare(p) { return Math.floor((totalMinor * (p.weight || 0)) / totalWeight); });
    let remainder = totalMinor - amounts.reduce(function sum(a, b) { return a + b; }, 0);
    for (let i = 0; remainder > 0; i = (i + 1) % participants.length) {
      if (participants[i].weight > 0) { amounts[i] += 1; remainder -= 1; }
    }
    return { shares: participants.map(function share(p, i) { return { user: p.user, amountMinor: amounts[i] }; }), problem: null };
  }
  // exact
  let sum = 0;
  for (const p of participants) {
    if (!Number.isSafeInteger(p.amountMinor) || p.amountMinor < 0) return { shares: [], problem: 'Enter an amount for everyone in the split' };
    sum += p.amountMinor;
  }
  return {
    shares: participants.map(function share(p) { return { user: p.user, amountMinor: p.amountMinor }; }),
    problem: sum === totalMinor ? null : { sum, difference: totalMinor - sum }
  };
}

// Totals by category, biggest first, from the expense list in the store
// (so a live change from another member updates the summary too).
export function summarise(expenses) {
  const totals = new Map();
  let totalMinor = 0;
  for (const e of expenses) {
    totalMinor += e.amountMinor;
    const row = totals.get(e.category) || { category: e.category, totalMinor: 0, count: 0 };
    row.totalMinor += e.amountMinor;
    row.count += 1;
    totals.set(e.category, row);
  }
  const byCategory = [...totals.values()].sort(function biggest(a, b) { return b.totalMinor - a.totalMinor || a.category.localeCompare(b.category); });
  return { totalMinor, byCategory };
}

// Spent vs budget: share of the bar (0–1, capped) and the state shown in
// words (never colour alone).
export function budgetState(spentMinor, budgetMinor) {
  if (!budgetMinor) return { ratio: 0, state: 'none', leftMinor: 0 };
  const ratio = spentMinor / budgetMinor;
  const state = ratio > 1 ? 'over' : ratio >= 0.8 ? 'close' : 'ok';
  return { ratio: Math.min(ratio, 1), state, leftMinor: budgetMinor - spentMinor };
}

// The newest copy wins (socket events can arrive after our own answer).
export function upsertExpense(list, expense) {
  const index = list.findIndex(function same(e) { return e.id === expense.id; });
  if (index === -1) return sortExpenses([expense, ...list]);
  if (list[index].version > expense.version) return list;
  const next = list.slice();
  next[index] = expense;
  return sortExpenses(next);
}

export function sortExpenses(list) {
  return list.slice().sort(function newestFirst(a, b) {
    return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0);
  });
}
