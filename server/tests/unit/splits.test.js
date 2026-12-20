import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeSplit, expenseDeltas, settlementDeltas, invertDeltas, combineDeltas, SplitError } from '../../src/lib/splits.js';

function amounts(result) { return result.map(function a(s) { return s.amountMinor; }); }
function total(result) { return result.reduce(function sum(acc, s) { return acc + s.amountMinor; }, 0); }

// Deterministic pseudo-random numbers (same every run).
function generator(seed) {
  let state = seed;
  return function next(max) {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % max;
  };
}

describe('computeSplit', function suite() {
  const three = [{ user: 'a' }, { user: 'b' }, { user: 'c' }];

  it('splits equally, the remainder going to the first people', function equal() {
    assert.deepEqual(amounts(computeSplit({ mode: 'equal', totalMinor: 10000, participants: three })), [3334, 3333, 3333]);
    assert.deepEqual(amounts(computeSplit({ mode: 'equal', totalMinor: 10001, participants: three })), [3334, 3334, 3333]);
    assert.deepEqual(amounts(computeSplit({ mode: 'equal', totalMinor: 2, participants: three })), [1, 1, 0]);
  });

  it('splits by shares, never charging someone with 0 shares', function shares() {
    const people = [{ user: 'a', weight: 2 }, { user: 'b', weight: 1 }, { user: 'c', weight: 0 }];
    assert.deepEqual(amounts(computeSplit({ mode: 'shares', totalMinor: 1000, participants: people })), [667, 333, 0]);
    const zeroFirst = [{ user: 'c', weight: 0 }, { user: 'a', weight: 1 }, { user: 'b', weight: 1 }];
    assert.deepEqual(amounts(computeSplit({ mode: 'shares', totalMinor: 101, participants: zeroFirst })), [0, 51, 50]);
  });

  it('checks that exact amounts add up', function exact() {
    const ok = computeSplit({ mode: 'exact', totalMinor: 500, participants: [{ user: 'a', amountMinor: 200 }, { user: 'b', amountMinor: 300 }] });
    assert.deepEqual(amounts(ok), [200, 300]);
    assert.throws(function wrongSum() {
      computeSplit({ mode: 'exact', totalMinor: 500, participants: [{ user: 'a', amountMinor: 200 }, { user: 'b', amountMinor: 200 }] });
    }, /add up to 400, not 500/);
  });

  it('refuses bad input with a SplitError', function bad() {
    const cases = [
      { mode: 'equal', totalMinor: 0, participants: three },
      { mode: 'equal', totalMinor: 10.5, participants: three },
      { mode: 'thirds', totalMinor: 100, participants: three },
      { mode: 'equal', totalMinor: 100, participants: [] },
      { mode: 'equal', totalMinor: 100, participants: [{ user: 'a' }, { user: 'a' }] },
      { mode: 'shares', totalMinor: 100, participants: [{ user: 'a', weight: 0 }] },
      { mode: 'shares', totalMinor: 100, participants: [{ user: 'a', weight: 1.5 }] },
      { mode: 'exact', totalMinor: 100, participants: [{ user: 'a', amountMinor: -1 }, { user: 'b', amountMinor: 101 }] }
    ];
    for (const input of cases) assert.throws(function run() { computeSplit(input); }, SplitError, JSON.stringify(input));
  });

  it('always sums exactly to the total and differs by at most 1 (property, 2,000 random cases)', function property() {
    const random = generator(42);
    for (let run = 0; run < 2000; run += 1) {
      const n = 1 + random(20);
      const totalMinor = 1 + random(10_000_000);
      const people = Array.from({ length: n }, function person(_, i) { return { user: `u${i}`, weight: random(6) }; });
      if (people.every(function zero(p) { return p.weight === 0; })) people[0].weight = 1;

      const equal = amounts(computeSplit({ mode: 'equal', totalMinor, participants: people }));
      assert.equal(equal.reduce(function s(a, b) { return a + b; }, 0), totalMinor);
      assert.ok(Math.max(...equal) - Math.min(...equal) <= 1);

      const byShares = computeSplit({ mode: 'shares', totalMinor, participants: people });
      assert.equal(total(byShares), totalMinor);
      const totalWeight = people.reduce(function s(acc, p) { return acc + p.weight; }, 0);
      byShares.forEach(function close(share, i) {
        const ideal = (totalMinor * people[i].weight) / totalWeight;
        assert.ok(Math.abs(share.amountMinor - ideal) < n, 'within the remainder of the ideal share');
        if (people[i].weight === 0) assert.equal(share.amountMinor, 0);
      });
    }
  });
});

describe('balance deltas', function suite() {
  it('credits the payer and debits every share', function expense() {
    const deltas = expenseDeltas({ paidBy: 'a', amountMinor: 900, shares: [{ user: 'a', amountMinor: 300 }, { user: 'b', amountMinor: 300 }, { user: 'c', amountMinor: 300 }] });
    assert.deepEqual(Object.fromEntries(deltas), { a: 600, b: -300, c: -300 });
    assert.equal([...deltas.values()].reduce(function s(x, y) { return x + y; }, 0), 0);
  });

  it('moves a settlement the other way, and undoes edits exactly', function settle() {
    assert.deepEqual(Object.fromEntries(settlementDeltas({ from: 'b', to: 'a', amountMinor: 300 })), { b: 300, a: -300 });
    const before = expenseDeltas({ paidBy: 'a', amountMinor: 100, shares: [{ user: 'b', amountMinor: 100 }] });
    const after = expenseDeltas({ paidBy: 'b', amountMinor: 100, shares: [{ user: 'a', amountMinor: 100 }] });
    assert.deepEqual(Object.fromEntries(combineDeltas(invertDeltas(before), after)), { a: -200, b: 200 });
  });
});
