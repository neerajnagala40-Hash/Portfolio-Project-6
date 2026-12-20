import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STEP, positionAt, positionAtEnd, rebalance, sortByPosition } from '../../src/lib/positions.js';

function items(...positions) {
  return positions.map(function make(position, i) { return { id: `i${i}`, position }; });
}

describe('fractional positions', function suite() {
  it('starts an empty list at STEP and appends STEP after the last', function ends() {
    assert.deepEqual(positionAt([], 0), { position: STEP, rebalance: false });
    assert.equal(positionAtEnd(items(1024, 2048)), 3072);
    assert.equal(positionAt(items(1024, 2048), 2).position, 3072);
  });

  it('goes before the first item (negative numbers are fine)', function first() {
    assert.equal(positionAt(items(1024), 0).position, 0);
    assert.equal(positionAt(items(0), 0).position, -1024);
  });

  it('takes the midpoint between neighbours', function middle() {
    assert.deepEqual(positionAt(items(1024, 2048), 1), { position: 1536, rebalance: false });
  });

  it('clamps an index outside the list to the nearest end', function clamp() {
    assert.equal(positionAt(items(1024, 2048), 99).position, 3072);
    assert.equal(positionAt(items(1024, 2048), -5).position, 0);
    assert.equal(positionAt(items(1024, 2048), undefined).position, 3072);
  });

  it('asks for a rebalance once halving runs out of precision', function precision() {
    let list = items(1024, 2048);
    let moves = 0;
    for (;;) {
      const { position, rebalance: needed } = positionAt(list, 1);
      if (needed) break;
      // Always insert right after the first item: the worst case.
      list = [list[0], { id: `m${moves}`, position }, ...list.slice(1)];
      moves += 1;
      assert.ok(moves < 100, 'should have needed a rebalance by now');
    }
    // About 30 moves into one gap before the gap drops below MIN_GAP.
    assert.ok(moves > 20, `only ${moves} moves`);
  });

  it('flags equal neighbours (two moves into the same gap at once)', function ties() {
    assert.equal(positionAt(items(1024, 1024), 1).rebalance, true);
  });

  it('rebalances to evenly spaced numbers with the moving item at the index', function spaced() {
    const result = rebalance(items(1, 1.0000001, 1.0000002), 'i2', 0);
    assert.deepEqual(result, [{ id: 'i2', position: 1024 }, { id: 'i0', position: 2048 }, { id: 'i1', position: 3072 }]);
    assert.deepEqual(rebalance(items(5), 'new', 9).map(function id(r) { return r.id; }), ['i0', 'new']);
  });

  it('sorts by position, then by id for ties', function sorting() {
    const sorted = sortByPosition([{ id: 'b', position: 1 }, { id: 'a', position: 1 }, { id: 'c', position: 0.5 }]);
    assert.deepEqual(sorted.map(function id(i) { return i.id; }), ['c', 'a', 'b']);
  });
});
