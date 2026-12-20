// Balances: applying an expense's or settlement's effect (inside the
// caller's transaction), and presenting balances with settle-up suggestions.
import { Balance } from '../models/balance.js';
import { User } from '../models/user.js';
import { settleUp } from '../lib/settle-up.js';
import logger from '../config/logger.js';

// Map(userId → { net, paid, share }) for one expense, signed (+1 apply, −1 undo).
export function expenseEffects(expense, sign = 1) {
  const effects = new Map();
  function add(user, field, value) {
    const key = String(user);
    if (!effects.has(key)) effects.set(key, { net: 0, paid: 0, share: 0 });
    effects.get(key)[field] += sign * value;
  }
  add(expense.paidBy, 'net', expense.amountMinor);
  add(expense.paidBy, 'paid', expense.amountMinor);
  for (const s of expense.shares) {
    add(s.user, 'net', -s.amountMinor);
    add(s.user, 'share', s.amountMinor);
  }
  return effects;
}

export function settlementEffects(settlement, sign = 1) {
  return new Map([
    [String(settlement.from), { net: sign * settlement.amountMinor, paid: 0, share: 0 }],
    [String(settlement.to), { net: -sign * settlement.amountMinor, paid: 0, share: 0 }]
  ]);
}

// One bulkWrite of $inc upserts: each person's row changes atomically, and
// with the session it commits or rolls back together with the expense.
export async function applyEffects(tripId, effects, session) {
  const ops = [];
  for (const [user, change] of effects) {
    if (change.net === 0 && change.paid === 0 && change.share === 0) continue;
    ops.push({
      updateOne: {
        filter: { trip: tripId, user },
        update: { $inc: { netMinor: change.net, paidMinor: change.paid, shareMinor: change.share } },
        upsert: true
      }
    });
  }
  if (ops.length) await Balance.bulkWrite(ops, { session });
}

// Everyone with a balance row or in the trip, with names and suggestions.
export async function presentBalances(trip) {
  const rows = await Balance.find({ trip: trip._id }).lean();
  const memberIds = trip.members.map(function id(m) { return String(m.user); });
  const ids = [...new Set([...memberIds, ...rows.map(function id(r) { return String(r.user); })])];
  const users = await User.find({ _id: { $in: ids } }).select('name').lean();
  const names = new Map(users.map(function entry(u) { return [String(u._id), u.name]; }));
  const byUser = new Map(rows.map(function entry(r) { return [String(r.user), r]; }));
  const memberSet = new Set(memberIds);

  const balances = ids.map(function present(id) {
    const row = byUser.get(id);
    return {
      user: { id, name: names.get(id) || 'Former member' },
      isMember: memberSet.has(id),
      netMinor: row ? row.netMinor : 0,
      paidMinor: row ? row.paidMinor : 0,
      shareMinor: row ? row.shareMinor : 0
    };
  }).filter(function relevant(b) { return b.isMember || b.netMinor !== 0 || b.paidMinor !== 0; })
    .sort(function byNet(a, b) { return b.netMinor - a.netMinor || a.user.name.localeCompare(b.user.name); });

  const nets = Object.fromEntries(balances.map(function pair(b) { return [b.user.id, b.netMinor]; }));
  let suggestions = [];
  try {
    suggestions = settleUp(nets).map(function present(p) {
      return { from: { id: p.from, name: names.get(p.from) || 'Former member' }, to: { id: p.to, name: names.get(p.to) || 'Former member' }, amountMinor: p.amountMinor };
    });
  } catch (error) {
    // Can only happen if the zero-sum invariant broke: loud in the log,
    // balances still shown so the group can see what's wrong.
    logger.error('Balances do not sum to zero', { tripId: String(trip._id), error: error.message });
  }
  return { balances, suggestions };
}
