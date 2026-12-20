import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { settleUp } from '../../src/lib/settle-up.js';

function applyTransfers(balances, transfers) {
  const after = new Map(Object.entries(balances));
  for (const t of transfers) {
    after.set(t.from, after.get(t.from) + t.amountMinor);
    after.set(t.to, after.get(t.to) - t.amountMinor);
  }
  return after;
}

describe('settleUp (heaps of creditors and debtors)', function suite() {
  it('worked example: one payer, three who owe', function example() {
    // Asha paid 900 for four people (225 each): Ben, Cai and Dev owe her 225.
    const balances = { asha: 675, ben: -225, cai: -225, dev: -225 };
    const transfers = settleUp(balances);
    assert.equal(transfers.length, 3);
    assert.ok(transfers.every(function toAsha(t) { return t.to === 'asha' && t.amountMinor === 225; }));
  });

  it('matches the largest debtor with the largest creditor first', function largestFirst() {
    const transfers = settleUp({ a: 500, b: 100, c: -400, d: -200 });
    assert.deepEqual(transfers[0], { from: 'c', to: 'a', amountMinor: 400 });
  });

  it('refuses balances that do not sum to zero, or are not integers', function invalid() {
    assert.throws(function notZero() { settleUp({ a: 10, b: -9 }); }, /sum to zero/);
    assert.throws(function notInt() { settleUp({ a: 0.5, b: -0.5 }); }, /whole/);
    assert.deepEqual(settleUp({}), []);
    assert.deepEqual(settleUp({ a: 0, b: 0 }), []);
  });

  it('always zeroes every balance with at most n − 1 positive integer payments (property test)', function properties() {
    let s = 7;
    function rand() { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }
    for (let run = 0; run < 300; run += 1) {
      const n = 2 + Math.floor(rand() * 10);
      const balances = {};
      let sum = 0;
      for (let i = 0; i < n - 1; i += 1) {
        const value = Math.floor(rand() * 20001) - 10000;
        balances[`m${i}`] = value;
        sum += value;
      }
      balances[`m${n - 1}`] = -sum;
      const transfers = settleUp(balances);
      const nonZero = Object.values(balances).filter(function nz(v) { return v !== 0; }).length;
      assert.ok(transfers.length <= Math.max(0, nonZero - 1));
      assert.ok(transfers.every(function positive(t) { return Number.isInteger(t.amountMinor) && t.amountMinor > 0 && t.from !== t.to; }));
      for (const value of applyTransfers(balances, transfers).values()) assert.equal(value, 0);
    }
  });

  it('is deterministic (same input, same payments)', function deterministic() {
    const balances = { x: 300, y: 300, z: -300, w: -300 };
    assert.deepEqual(settleUp(balances), settleUp({ w: -300, z: -300, y: 300, x: 300 }));
  });

  it('is not always the minimum (the minimum is NP-hard): documented example', function notMinimum() {
    // Pairs that cancel exactly: {a:+5, c:-5} and {b:+3, d:-3} can be settled
    // in 2 payments, and greedy happens to find 2 here; the guide shows a
    // case where it needs n − 1 while a subset split needs fewer.
    const transfers = settleUp({ a: 5, b: 3, c: -5, d: -3 });
    assert.equal(transfers.length, 2);
  });
});
