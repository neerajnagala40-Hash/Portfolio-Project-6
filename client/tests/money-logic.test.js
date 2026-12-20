import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { previewSplit, summarise, budgetState, upsertExpense } from '../src/features/money/money-logic.js';

function amounts(result) { return result.shares.map(function a(s) { return s.amountMinor; }); }

describe('previewSplit (same examples as the server)', function suite() {
  const three = [{ user: 'a' }, { user: 'b' }, { user: 'c' }];
  it('equal: remainder to the first people', function equal() {
    assert.deepEqual(amounts(previewSplit({ mode: 'equal', totalMinor: 10000, participants: three })), [3334, 3333, 3333]);
    assert.deepEqual(amounts(previewSplit({ mode: 'equal', totalMinor: 2, participants: three })), [1, 1, 0]);
  });
  it('shares: weights, nobody with 0 shares pays', function shares() {
    assert.deepEqual(amounts(previewSplit({ mode: 'shares', totalMinor: 1000, participants: [{ user: 'a', weight: 2 }, { user: 'b', weight: 1 }, { user: 'c', weight: 0 }] })), [667, 333, 0]);
    assert.deepEqual(amounts(previewSplit({ mode: 'shares', totalMinor: 101, participants: [{ user: 'c', weight: 0 }, { user: 'a', weight: 1 }, { user: 'b', weight: 1 }] })), [0, 51, 50]);
    assert.equal(previewSplit({ mode: 'shares', totalMinor: 100, participants: [{ user: 'a', weight: 0 }] }).problem, 'Give at least one person a share');
  });
  it('exact: reports how far off the amounts are', function exact() {
    assert.equal(previewSplit({ mode: 'exact', totalMinor: 500, participants: [{ user: 'a', amountMinor: 200 }, { user: 'b', amountMinor: 300 }] }).problem, null);
    assert.deepEqual(previewSplit({ mode: 'exact', totalMinor: 500, participants: [{ user: 'a', amountMinor: 200 }] }).problem, { sum: 200, difference: 300 });
  });
});

describe('summaries', function suite() {
  it('totals by category, biggest first', function totals() {
    const result = summarise([{ category: 'food', amountMinor: 300 }, { category: 'lodging', amountMinor: 1000 }, { category: 'food', amountMinor: 200 }]);
    assert.equal(result.totalMinor, 1500);
    assert.deepEqual(result.byCategory.map(function c(r) { return [r.category, r.totalMinor, r.count]; }), [['lodging', 1000, 1], ['food', 500, 2]]);
  });
  it('describes the budget in words', function budget() {
    assert.deepEqual(budgetState(500, 1000), { ratio: 0.5, state: 'ok', leftMinor: 500 });
    assert.equal(budgetState(850, 1000).state, 'close');
    assert.deepEqual(budgetState(1200, 1000), { ratio: 1, state: 'over', leftMinor: -200 });
    assert.equal(budgetState(100, 0).state, 'none');
  });
  it('keeps the newer copy of an expense', function upsert() {
    const list = [{ id: '1', version: 2, date: '2027-01-02', createdAt: 'b' }];
    assert.equal(upsertExpense(list, { id: '1', version: 1, date: '2027-01-02', createdAt: 'b' }), list);
    assert.equal(upsertExpense(list, { id: '1', version: 3, date: '2027-01-02', createdAt: 'b' })[0].version, 3);
    assert.deepEqual(upsertExpense(list, { id: '2', version: 0, date: '2027-01-01', createdAt: 'a' }).map(function id(e) { return e.id; }), ['1', '2']);
  });
});
