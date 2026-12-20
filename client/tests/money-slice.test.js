import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import reducer, { fetchMoney, addExpense } from '../src/features/money/moneySlice.js';
import { tripEventReceived, tripClosed } from '../src/features/itinerary/itinerarySlice.js';

const balances = [{ user: { id: 'a', name: 'Ann' }, netMinor: 50 }, { user: { id: 'b', name: 'Ben' }, netMinor: -50 }];
const suggestions = [{ from: { id: 'b' }, to: { id: 'a' }, amountMinor: 50 }];
function expense(id, version = 0, date = '2027-04-14') { return { id, version, date, createdAt: `2027-01-01T00:00:0${version}Z`, amountMinor: 100, category: 'food' }; }

function loaded() {
  let state = reducer(undefined, fetchMoney.pending('r1', 't1'));
  state = reducer(state, fetchMoney.fulfilled({ tripId: 't1', expenses: [expense('e1')], balances: [], suggestions: [], settlements: [] }, 'r1', 't1'));
  return state;
}

describe('money slice', function suite() {
  it('loads a trip and resets when a different trip loads', function load() {
    const state = loaded();
    assert.equal(state.status, 'ready');
    assert.equal(state.expenses.length, 1);
    const other = reducer(state, fetchMoney.pending('r2', 't2'));
    assert.equal(other.expenses.length, 0);
    assert.equal(other.tripId, 't2');
  });

  it('applies live events with the balances they carry, ignoring older copies and other trips', function live() {
    let state = reducer(loaded(), tripEventReceived({ tripId: 't1', type: 'expense.created', payload: { expense: expense('e2', 0, '2027-04-15'), balances, suggestions } }));
    assert.deepEqual(state.expenses.map(function id(e) { return e.id; }), ['e2', 'e1']);
    assert.equal(state.suggestions.length, 1);
    state = reducer(state, tripEventReceived({ tripId: 't1', type: 'expense.updated', payload: { expense: { ...expense('e2', 2, '2027-04-15'), amountMinor: 999 }, balances, suggestions } }));
    state = reducer(state, tripEventReceived({ tripId: 't1', type: 'expense.updated', payload: { expense: expense('e2', 1, '2027-04-15'), balances, suggestions } }));
    assert.equal(state.expenses[0].amountMinor, 999, 'the stale event lost');
    state = reducer(state, tripEventReceived({ tripId: 'other', type: 'expense.deleted', payload: { expenseId: 'e1' } }));
    assert.equal(state.expenses.length, 2);
    state = reducer(state, tripEventReceived({ tripId: 't1', type: 'expense.deleted', payload: { expenseId: 'e1', balances: [], suggestions: [] } }));
    assert.deepEqual(state.expenses.map(function id(e) { return e.id; }), ['e2']);
    assert.equal(state.suggestions.length, 0);
  });

  it('forgets the share link when another owner makes a new one, and everything on close', function share() {
    let state = reducer(loaded(), addExpense.fulfilled({ expense: expense('e3'), balances, suggestions }, 'r3', {}));
    state = { ...state, share: { enabled: true, url: 'https://x/share#token=old', createdAt: 'x', status: 'ready' } };
    state = reducer(state, tripEventReceived({ tripId: 't1', type: 'share.changed', payload: { enabled: true } }));
    assert.equal(state.share.url, null);
    assert.equal(reducer(state, tripClosed()).tripId, null);
  });
});
