// Expenses and settlements. Every write is a MongoDB transaction (B3):
// the expense, every affected person's balance row and the activity line
// commit together. Without it, a crash after saving the expense but before
// updating the balances would leave the group's money permanently wrong,
// and no later write could notice.
import mongoose from 'mongoose';
import { Expense } from '../models/expense.js';
import { Settlement } from '../models/settlement.js';
import { validData } from '../validators/common.js';
import { runInTransaction } from '../services/transaction.js';
import { writeActivity, announceActivity } from '../services/activity.js';
import { expenseEffects, settlementEffects, applyEffects, presentBalances } from '../services/balances.js';
import { announce } from '../services/trip-events.js';
import { computeSplit, SplitError } from '../lib/splits.js';
import { formatMinor } from '../lib/money.js';
import { ConflictError, NotFoundError, ValidationFailedError } from '../errors/app-error.js';
import { Trip } from '../models/trip.js';
import { User } from '../models/user.js';

export const MAX_EXPENSES_PER_TRIP = 1000;

// Tests set this to fail inside the transaction after the expense was saved.
export const expenseHooks = { afterExpenseSaved: null };

function presentExpense(expense) {
  const e = expense.toJSON ? expense.toJSON() : expense;
  return {
    id: String(e.id || e._id),
    trip: String(e.trip),
    description: e.description,
    amountMinor: e.amountMinor,
    category: e.category,
    date: e.date,
    paidBy: String(e.paidBy),
    splitMode: e.splitMode,
    shares: e.shares.map(function share(s) {
      return { user: String(s.user), amountMinor: s.amountMinor, weight: s.weight ?? null, requestedMinor: s.requestedMinor ?? null };
    }),
    createdBy: String(e.createdBy),
    version: e.version,
    createdAt: e.createdAt,
    updatedAt: e.updatedAt
  };
}

function presentSettlement(s) {
  return { id: String(s._id), trip: String(s.trip), from: String(s.from), to: String(s.to), amountMinor: s.amountMinor, note: s.note, createdBy: String(s.createdBy), createdAt: s.createdAt };
}

// Who may appear in an expense: current members only (O(1) checks on the
// role Map built by access()). Participants are put in member order, so
// the remainder of an uneven split always goes to the same people.
function buildShares({ roles, trip, data }) {
  if (!roles.has(String(data.paidBy))) throw new ValidationFailedError([{ field: 'paidBy', message: 'The person who paid must be in the trip' }]);
  for (const p of data.split.participants) {
    if (!roles.has(String(p.user))) throw new ValidationFailedError([{ field: 'split', message: 'Everyone in the split must be in the trip' }]);
  }
  const order = new Map(trip.members.map(function index(m, i) { return [String(m.user), i]; }));
  const participants = data.split.participants.slice().sort(function byMemberOrder(a, b) { return order.get(String(a.user)) - order.get(String(b.user)); });
  try {
    const computed = computeSplit({ mode: data.split.mode, totalMinor: data.amountMinor, participants });
    return computed.map(function withRequest(share, i) {
      return { user: share.user, amountMinor: share.amountMinor, weight: participants[i].weight ?? null, requestedMinor: participants[i].amountMinor ?? null };
    });
  } catch (error) {
    if (error instanceof SplitError) throw new ValidationFailedError([{ field: error.field, message: error.message }], error.message);
    throw error;
  }
}

async function afterMoneyChange(req, type, payload, activityRow) {
  const fresh = await Trip.findById(req.access.trip._id);
  const balances = await presentBalances(fresh || req.access.trip);
  announce(req, type, { payload: { ...payload, ...balances } });
  if (activityRow) announceActivity(req.access.trip._id, activityRow);
  return balances;
}

export async function list(req, res) {
  const { category } = validData(req, ['query']);
  const filter = { trip: req.access.trip._id, ...(category ? { category } : {}) };
  const expenses = await Expense.find(filter).sort({ date: -1, createdAt: -1 }).lean();
  // Totals by category with the aggregation pipeline, on the server.
  const totals = await Expense.aggregate([
    { $match: { trip: new mongoose.Types.ObjectId(String(req.access.trip._id)) } },
    { $group: { _id: '$category', totalMinor: { $sum: '$amountMinor' }, count: { $sum: 1 } } },
    { $sort: { totalMinor: -1 } }
  ]);
  const totalMinor = totals.reduce(function sum(acc, row) { return acc + row.totalMinor; }, 0);
  res.json({
    expenses: expenses.map(presentExpense),
    summary: {
      totalMinor,
      budgetMinor: req.access.trip.budgetMinor,
      byCategory: totals.map(function row(t) { return { category: t._id, totalMinor: t.totalMinor, count: t.count }; })
    }
  });
}

export async function create(req, res) {
  const { trip, roles } = req.access;
  const data = validData(req);
  const shares = buildShares({ roles, trip, data });
  if (await Expense.countDocuments({ trip: trip._id }) >= MAX_EXPENSES_PER_TRIP) throw new ConflictError(`A trip can have at most ${MAX_EXPENSES_PER_TRIP} expenses`);

  const { expense, activity } = await runInTransaction(async function recordExpense(session) {
    const [saved] = await Expense.create([{
      trip: trip._id, description: data.description, amountMinor: data.amountMinor, category: data.category, date: data.date,
      paidBy: data.paidBy, splitMode: data.split.mode, shares, createdBy: req.user.id
    }], { session });
    if (expenseHooks.afterExpenseSaved) await expenseHooks.afterExpenseSaved();
    await applyEffects(trip._id, expenseEffects(saved), session);
    const row = await writeActivity({ tripId: trip._id, actor: req.user, type: 'expense.created', summary: `${req.user.name} added "${saved.description}" (${formatMinor(saved.amountMinor, trip.currency)})`, data: { expenseId: String(saved._id) } }, session);
    return { expense: saved, activity: row };
  });

  const presented = presentExpense(expense);
  const balances = await afterMoneyChange(req, 'expense.created', { expense: presented }, activity);
  res.status(201).json({ expense: presented, ...balances });
}

export async function update(req, res) {
  const { trip, roles, expense: current } = req.access;
  const data = validData(req);
  const merged = {
    description: data.description ?? current.description,
    amountMinor: data.amountMinor ?? current.amountMinor,
    category: data.category ?? current.category,
    date: data.date ?? current.date,
    paidBy: data.paidBy ?? String(current.paidBy),
    split: data.split && data.split.participants ? data.split : {
      mode: data.split && data.split.mode ? data.split.mode : current.splitMode,
      participants: current.shares.map(function previous(s) { return { user: String(s.user), weight: s.weight ?? undefined, amountMinor: s.requestedMinor ?? undefined }; })
    }
  };
  if (!merged.split.mode) merged.split.mode = current.splitMode;
  const shares = buildShares({ roles, trip, data: merged });

  const { expense, activity } = await runInTransaction(async function editExpense(session) {
    // Read again inside the transaction: the version check and the balance
    // reversal must use the copy this transaction will overwrite.
    const fresh = await Expense.findOne({ _id: current._id, trip: trip._id }).session(session);
    if (!fresh) throw new NotFoundError('That expense was deleted');
    if (data.version !== undefined && data.version !== fresh.version) {
      throw new ConflictError('Someone else changed this expense a moment ago. Here is the latest version', { current: presentExpense(fresh) });
    }
    const before = expenseEffects(fresh, -1);
    Object.assign(fresh, { description: merged.description, amountMinor: merged.amountMinor, category: merged.category, date: merged.date, paidBy: merged.paidBy, splitMode: merged.split.mode, shares });
    fresh.version += 1;
    await fresh.save({ session });
    // Undo the old effect and apply the new one in one bulk write.
    const after = expenseEffects(fresh, 1);
    for (const [user, change] of after) {
      const prev = before.get(user) || { net: 0, paid: 0, share: 0 };
      before.set(user, { net: prev.net + change.net, paid: prev.paid + change.paid, share: prev.share + change.share });
    }
    await applyEffects(trip._id, before, session);
    const row = await writeActivity({ tripId: trip._id, actor: req.user, type: 'expense.updated', summary: `${req.user.name} edited "${fresh.description}"`, data: { expenseId: String(fresh._id) } }, session);
    return { expense: fresh, activity: row };
  });

  const presented = presentExpense(expense);
  const balances = await afterMoneyChange(req, 'expense.updated', { expense: presented }, activity);
  res.json({ expense: presented, ...balances });
}

export async function remove(req, res) {
  const { trip, expense: current } = req.access;
  const activity = await runInTransaction(async function deleteExpense(session) {
    const fresh = await Expense.findOneAndDelete({ _id: current._id, trip: trip._id }, { session });
    if (!fresh) throw new NotFoundError('That expense was already deleted');
    await applyEffects(trip._id, expenseEffects(fresh, -1), session);
    return writeActivity({ tripId: trip._id, actor: req.user, type: 'expense.deleted', summary: `${req.user.name} deleted "${fresh.description}" (${formatMinor(fresh.amountMinor, trip.currency)})`, data: { expenseId: String(fresh._id) } }, session);
  });
  const balances = await afterMoneyChange(req, 'expense.deleted', { expenseId: String(current._id) }, activity);
  res.json(balances);
}

export async function balances(req, res) {
  const [result, settlements] = await Promise.all([
    presentBalances(req.access.trip),
    Settlement.find({ trip: req.access.trip._id }).sort({ createdAt: -1 }).limit(50).lean()
  ]);
  res.json({ ...result, settlements: settlements.map(presentSettlement) });
}

export async function createSettlement(req, res) {
  const { trip, roles } = req.access;
  const data = validData(req);
  if (data.from === data.to) throw new ValidationFailedError([{ field: 'to', message: 'Choose two different people' }]);
  if (!roles.has(data.from) || !roles.has(data.to)) throw new ValidationFailedError([{ field: 'from', message: 'Both people must be in the trip' }]);

  const people = await User.find({ _id: { $in: [data.from, data.to] } }).select('name').lean();
  const names = new Map(people.map(function entry(u) { return [String(u._id), u.name]; }));

  const { settlement, activity } = await runInTransaction(async function recordSettlement(session) {
    const [saved] = await Settlement.create([{ trip: trip._id, from: data.from, to: data.to, amountMinor: data.amountMinor, note: data.note || '', createdBy: req.user.id }], { session });
    await applyEffects(trip._id, settlementEffects(saved), session);
    const row = await writeActivity({ tripId: trip._id, actor: req.user, type: 'settlement.created', summary: `${names.get(data.from)} paid ${names.get(data.to)} ${formatMinor(saved.amountMinor, trip.currency)}`, data: { settlementId: String(saved._id), from: data.from, to: data.to } }, session);
    return { settlement: saved, activity: row };
  });

  const presented = presentSettlement(settlement);
  const result = await afterMoneyChange(req, 'settlement.created', { settlement: presented }, activity);
  res.status(201).json({ settlement: presented, ...result });
}

export async function removeSettlement(req, res) {
  const { trip, settlement: current } = req.access;
  const activity = await runInTransaction(async function undoSettlement(session) {
    const fresh = await Settlement.findOneAndDelete({ _id: current._id, trip: trip._id }, { session });
    if (!fresh) throw new NotFoundError('That payment was already removed');
    await applyEffects(trip._id, settlementEffects(fresh, -1), session);
    return writeActivity({ tripId: trip._id, actor: req.user, type: 'settlement.deleted', summary: `${req.user.name} removed a payment of ${formatMinor(fresh.amountMinor, trip.currency)}`, data: { settlementId: String(fresh._id) } }, session);
  });
  const result = await afterMoneyChange(req, 'settlement.deleted', { settlementId: String(current._id) }, activity);
  res.json(result);
}
