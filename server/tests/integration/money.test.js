// Expenses, balances and settlements: every write is a transaction, and the
// balances always equal what the expenses and settlements say.
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { crew } from '../helpers/api.js';
import { waitFor } from '../helpers/wait.js';
import { Expense, Settlement, Balance, Activity } from '../../src/models/index.js';
import { expenseHooks } from '../../src/controllers/expenses-controller.js';

describe('expenses, balances and settlements', function suite() {
  let server;
  let cast;

  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(async function reset() {
    await clearDatabase();
    cast = await crew(server.baseUrl);
  });
  afterEach(function unhook() { expenseHooks.afterExpenseSaved = null; });

  function everyone() {
    return [cast.owner, cast.editor, cast.viewer].map(function participant(p) { return { user: p.user.id }; });
  }

  function expenseData(overrides = {}) {
    return { description: 'Dinner', amountMinor: 10000, category: 'food', date: '2027-04-14', paidBy: cast.owner.user.id, split: { mode: 'equal', participants: everyone() }, ...overrides };
  }

  async function addExpense(person, overrides) {
    const response = await person.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: person.token, json: expenseData(overrides) });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return response.body;
  }

  function nets(body) {
    return Object.fromEntries(body.balances.map(function pair(b) { return [b.user.name, b.netMinor]; }));
  }

  it('records an equal split and updates everyone\'s balance at once', async function equal() {
    const body = await addExpense(cast.editor);
    assert.deepEqual(body.expense.shares.map(function a(s) { return s.amountMinor; }), [3334, 3333, 3333], 'the remainder goes to the first member (the owner)');
    assert.deepEqual(nets(body), { 'Olivia Owner': 6666, 'Eli Editor': -3333, 'Vera Viewer': -3333 });
    assert.equal(body.suggestions.length, 2);
    assert.equal(body.suggestions.reduce(function sum(acc, p) { return acc + p.amountMinor; }, 0), 6666);
    assert.equal(await Activity.countDocuments({ type: 'expense.created' }), 1, 'written in the same transaction');

    const viewerList = await cast.viewer.client.get(`/api/trips/${cast.trip.id}/expenses`, { token: cast.viewer.token });
    assert.equal(viewerList.status, 200);
    assert.equal(viewerList.body.summary.totalMinor, 10000);
    assert.equal((await cast.viewer.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: cast.viewer.token, json: expenseData() })).status, 403);
    assert.equal((await cast.stranger.client.get(`/api/trips/${cast.trip.id}/balances`, { token: cast.stranger.token })).status, 404);
  });

  it('splits by shares and by exact amounts, and refuses splits that don\'t add up', async function modes() {
    const shares = await addExpense(cast.owner, { amountMinor: 1000, split: { mode: 'shares', participants: [{ user: cast.owner.user.id, weight: 2 }, { user: cast.editor.user.id, weight: 1 }] } });
    assert.deepEqual(shares.expense.shares.map(function a(s) { return s.amountMinor; }), [667, 333]);
    const exact = await addExpense(cast.owner, { amountMinor: 500, split: { mode: 'exact', participants: [{ user: cast.editor.user.id, amountMinor: 200 }, { user: cast.viewer.user.id, amountMinor: 300 }] } });
    assert.deepEqual(exact.expense.shares.map(function a(s) { return s.amountMinor; }), [200, 300]);

    const wrong = await cast.owner.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: cast.owner.token, json: expenseData({ amountMinor: 500, split: { mode: 'exact', participants: [{ user: cast.editor.user.id, amountMinor: 100 }] } }) });
    assert.equal(wrong.status, 400);
    assert.match(wrong.body.error.message, /add up to 100, not 500/);
    const outsider = await cast.owner.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: cast.owner.token, json: expenseData({ split: { mode: 'equal', participants: [{ user: cast.stranger.user.id }] } }) });
    assert.equal(outsider.status, 400);
    const float = await cast.owner.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: cast.owner.token, json: expenseData({ amountMinor: 10.5 }) });
    assert.equal(float.status, 400, 'money is whole minor units only');
  });

  it('rolls everything back if recording fails half-way (transaction)', async function atomic() {
    expenseHooks.afterExpenseSaved = async function crash() { throw new Error('simulated crash'); };
    const failed = await cast.owner.client.post(`/api/trips/${cast.trip.id}/expenses`, { token: cast.owner.token, json: expenseData() });
    assert.equal(failed.status, 500);
    assert.equal(await Expense.countDocuments(), 0);
    assert.equal(await Balance.countDocuments(), 0);
    assert.equal(await Activity.countDocuments({ type: 'expense.created' }), 0);
  });

  it('edits an expense by undoing the old effect, with a version check', async function edit() {
    const { expense } = await addExpense(cast.owner);
    const url = `/api/expenses/${expense.id}`;
    const edited = await cast.editor.client.patch(url, { token: cast.editor.token, json: { amountMinor: 3000, paidBy: cast.editor.user.id, version: 0 } });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.deepEqual(nets(edited.body), { 'Eli Editor': 2000, 'Olivia Owner': -1000, 'Vera Viewer': -1000 });
    const stale = await cast.owner.client.patch(url, { token: cast.owner.token, json: { description: 'Lunch', version: 0 } });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.details.current.version, 1);

    const removed = await cast.owner.client.delete(url, { token: cast.owner.token });
    assert.equal(removed.status, 200);
    assert.ok(removed.body.balances.every(function zero(b) { return b.netMinor === 0; }));
    assert.equal(removed.body.suggestions.length, 0);
  });

  it('records payments that settle balances, and can undo them', async function settle() {
    await addExpense(cast.owner, { amountMinor: 9000 });
    const { suggestions } = (await cast.viewer.client.get(`/api/trips/${cast.trip.id}/balances`, { token: cast.viewer.token })).body;
    let last;
    for (const s of suggestions) {
      last = await cast.editor.client.post(`/api/trips/${cast.trip.id}/settlements`, { token: cast.editor.token, json: { from: s.from.id, to: s.to.id, amountMinor: s.amountMinor, note: 'cash' } });
      assert.equal(last.status, 201);
    }
    assert.ok(last.body.balances.every(function zero(b) { return b.netMinor === 0; }), 'following the suggestions settles everyone');
    const undo = await cast.owner.client.delete(`/api/settlements/${last.body.settlement.id}`, { token: cast.owner.token });
    assert.equal(undo.status, 200);
    assert.equal(undo.body.suggestions.length, 1);
    const self = await cast.owner.client.post(`/api/trips/${cast.trip.id}/settlements`, { token: cast.owner.token, json: { from: cast.owner.user.id, to: cast.owner.user.id, amountMinor: 1 } });
    assert.equal(self.status, 400);
    await waitFor(async function logged() { return (await Activity.countDocuments({ type: 'settlement.created' })) === 2; });
    const line = await Activity.findOne({ type: 'settlement.created' }).lean();
    assert.match(line.summary, /^(Eli Editor|Vera Viewer) paid Olivia Owner €30\.00$/);
  });

  it('keeps balances equal to a fresh recount through 40 random operations', async function invariant() {
    let seed = 7;
    function random(max) { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % max; }
    const people = [cast.owner, cast.editor, cast.viewer];
    const live = [];
    for (let step = 0; step < 40; step += 1) {
      const choice = random(10);
      const actor = people[random(2)];
      if (choice < 5 || live.length === 0) {
        const participants = people.filter(function some() { return random(3) > 0; }).map(function p(x) { return { user: x.user.id, weight: 1 + random(3) }; });
        if (participants.length === 0) participants.push({ user: cast.viewer.user.id, weight: 1 });
        const body = await addExpense(actor, { amountMinor: 1 + random(100000), paidBy: people[random(3)].user.id, split: { mode: random(2) ? 'equal' : 'shares', participants } });
        live.push(body.expense);
      } else if (choice < 7) {
        const target = live[random(live.length)];
        const response = await actor.client.patch(`/api/expenses/${target.id}`, { token: actor.token, json: { amountMinor: 1 + random(50000), paidBy: people[random(3)].user.id } });
        assert.equal(response.status, 200);
        live[live.indexOf(target)] = response.body.expense;
      } else if (choice < 8) {
        const target = live.splice(random(live.length), 1)[0];
        assert.equal((await actor.client.delete(`/api/expenses/${target.id}`, { token: actor.token })).status, 200);
      } else {
        const [from, to] = [people[random(3)], people[random(3)]];
        if (from === to) continue;
        assert.equal((await actor.client.post(`/api/trips/${cast.trip.id}/settlements`, { token: actor.token, json: { from: from.user.id, to: to.user.id, amountMinor: 1 + random(20000) } })).status, 201);
      }

      // Recount from scratch and compare with the running balances.
      const expected = new Map();
      function add(user, value) { expected.set(String(user), (expected.get(String(user)) || 0) + value); }
      for (const e of await Expense.find({ trip: cast.trip.id }).lean()) {
        add(e.paidBy, e.amountMinor);
        for (const s of e.shares) add(s.user, -s.amountMinor);
      }
      for (const s of await Settlement.find({ trip: cast.trip.id }).lean()) {
        add(s.from, s.amountMinor);
        add(s.to, -s.amountMinor);
      }
      const rows = await Balance.find({ trip: cast.trip.id }).lean();
      let sum = 0;
      for (const row of rows) {
        sum += row.netMinor;
        assert.equal(row.netMinor, expected.get(String(row.user)) || 0, `step ${step}`);
      }
      assert.equal(sum, 0, `step ${step}: balances sum to zero`);
    }
  });

  it('won\'t change the currency once money is recorded, or let someone leave owing money', async function guards() {
    const before = await cast.owner.client.patch(`/api/trips/${cast.trip.id}`, { token: cast.owner.token, json: { currency: 'INR' } });
    assert.equal(before.status, 200, 'fine while nothing is recorded');
    await addExpense(cast.owner);
    const after = await cast.owner.client.patch(`/api/trips/${cast.trip.id}`, { token: cast.owner.token, json: { currency: 'USD' } });
    assert.equal(after.status, 409);

    const leave = await cast.viewer.client.delete(`/api/trips/${cast.trip.id}/members/${cast.viewer.user.id}`, { token: cast.viewer.token });
    assert.equal(leave.status, 409);
    assert.match(leave.body.error.message, /Settle up first/);
    await cast.viewer.client.post(`/api/trips/${cast.trip.id}/settlements`, { token: cast.editor.token, json: { from: cast.viewer.user.id, to: cast.owner.user.id, amountMinor: 3333 } });
    assert.equal((await cast.viewer.client.delete(`/api/trips/${cast.trip.id}/members/${cast.viewer.user.id}`, { token: cast.viewer.token })).status, 204);
  });

  it('totals by category and removes all money records with the trip', async function summary() {
    await addExpense(cast.owner, { category: 'food', amountMinor: 3000 });
    await addExpense(cast.owner, { category: 'food', amountMinor: 2000 });
    await addExpense(cast.owner, { category: 'transport', amountMinor: 1000 });
    const list = await cast.owner.client.get(`/api/trips/${cast.trip.id}/expenses`, { token: cast.owner.token });
    assert.deepEqual(list.body.summary.byCategory, [{ category: 'food', totalMinor: 5000, count: 2 }, { category: 'transport', totalMinor: 1000, count: 1 }]);
    assert.equal(list.body.summary.budgetMinor, 100000);
    const food = await cast.owner.client.get(`/api/trips/${cast.trip.id}/expenses?category=food`, { token: cast.owner.token });
    assert.equal(food.body.expenses.length, 2);

    assert.equal((await cast.owner.client.delete(`/api/trips/${cast.trip.id}`, { token: cast.owner.token })).status, 204);
    assert.equal(await Expense.countDocuments(), 0);
    assert.equal(await Balance.countDocuments(), 0);
  });
});
