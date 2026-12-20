// Splitting an expense between people, in integer minor units (B4). Pure.
//
// Three modes:
//   equal   everyone pays total / n
//   shares  by weights (2 shares for a couple, 1 for a single)
//   exact   amounts typed per person; they must add up to the total
//
// Integer division leaves a remainder (₹100 between 3 = 33 + 33 + 33 + 1).
// Floats would hide it (33.333…) and the sum would drift. Here the leftover
// units go one each to the first participants in the given order (the
// trip's member order), so the shares always sum exactly to the total and
// the same input always gives the same answer.
export const SPLIT_MODES = Object.freeze(['equal', 'shares', 'exact']);
export const MAX_SHARE_WEIGHT = 100;

export class SplitError extends Error {
  constructor(message, field = 'split') {
    super(message);
    this.name = 'SplitError';
    this.field = field;
  }
}

function distributeRemainder(amounts, remainder) {
  // remainder < amounts.length always holds for equal and shares.
  for (let i = 0; i < remainder; i += 1) amounts[i] += 1;
  return amounts;
}

// participants: [{ user, weight?, amountMinor? }] in member order.
// Returns [{ user, amountMinor }] in the same order; throws SplitError.
export function computeSplit({ mode, totalMinor, participants }) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0) throw new SplitError('The amount must be a whole number of minor units above zero', 'amountMinor');
  if (!SPLIT_MODES.includes(mode)) throw new SplitError(`Split must be one of ${SPLIT_MODES.join(', ')}`);
  if (!Array.isArray(participants) || participants.length === 0) throw new SplitError('Choose at least one person to split with');
  const seen = new Set();
  for (const p of participants) {
    if (seen.has(String(p.user))) throw new SplitError('Each person can appear only once in a split');
    seen.add(String(p.user));
  }

  if (mode === 'equal') {
    const n = participants.length;
    const base = Math.floor(totalMinor / n);
    const amounts = distributeRemainder(participants.map(function each() { return base; }), totalMinor - base * n);
    return participants.map(function share(p, i) { return { user: p.user, amountMinor: amounts[i] }; });
  }

  if (mode === 'shares') {
    for (const p of participants) {
      if (!Number.isInteger(p.weight) || p.weight < 0 || p.weight > MAX_SHARE_WEIGHT) throw new SplitError(`Shares must be whole numbers from 0 to ${MAX_SHARE_WEIGHT}`);
    }
    const totalWeight = participants.reduce(function sum(acc, p) { return acc + p.weight; }, 0);
    if (totalWeight === 0) throw new SplitError('At least one person needs a share above zero');
    // total × weight stays far below 2^53 (1e10 × 100 × 20).
    const amounts = participants.map(function floorShare(p) { return Math.floor((totalMinor * p.weight) / totalWeight); });
    const assigned = amounts.reduce(function sum(acc, a) { return acc + a; }, 0);
    // The leftover goes to the first people with a share above zero, so
    // someone with 0 shares never pays.
    let remainder = totalMinor - assigned;
    for (let i = 0; remainder > 0; i = (i + 1) % participants.length) {
      if (participants[i].weight > 0) { amounts[i] += 1; remainder -= 1; }
    }
    return participants.map(function share(p, i) { return { user: p.user, amountMinor: amounts[i] }; });
  }

  // exact
  let sum = 0;
  for (const p of participants) {
    if (!Number.isSafeInteger(p.amountMinor) || p.amountMinor < 0) throw new SplitError('Each amount must be a whole number of minor units, 0 or more');
    sum += p.amountMinor;
  }
  if (sum !== totalMinor) throw new SplitError(`The amounts add up to ${sum}, not ${totalMinor}`);
  return participants.map(function share(p) { return { user: p.user, amountMinor: p.amountMinor }; });
}

// How an expense changes each person's net balance (positive = is owed):
// the payer +total, every share −amount. The payer's own share nets out.
export function expenseDeltas({ paidBy, amountMinor, shares }) {
  const deltas = new Map();
  function add(user, value) {
    const key = String(user);
    deltas.set(key, (deltas.get(key) || 0) + value);
  }
  add(paidBy, amountMinor);
  for (const share of shares) add(share.user, -share.amountMinor);
  return deltas;
}

// A settlement "from paid to" moves money the other way round: the payer's
// debt shrinks (+), the receiver is owed less (−).
export function settlementDeltas({ from, to, amountMinor }) {
  return new Map([[String(from), amountMinor], [String(to), -amountMinor]]);
}

export function invertDeltas(deltas) {
  return new Map([...deltas].map(function negate([user, value]) { return [user, -value]; }));
}

// Two delta maps combined (editing = undo the old + apply the new).
export function combineDeltas(a, b) {
  const result = new Map(a);
  for (const [user, value] of b) result.set(user, (result.get(user) || 0) + value);
  return result;
}
