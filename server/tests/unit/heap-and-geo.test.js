import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import MinHeap from '../../src/lib/min-heap.js';
import { haversineMeters, travelMinutes } from '../../src/lib/geo.js';

describe('MinHeap', function suite() {
  it('pops in comparator order (heap sort property)', function order() {
    const heap = new MinHeap(function byValue(a, b) { return a - b; });
    const values = [5, 3, 9, 1, 7, 3, 8, 2, 6, 4, 0];
    for (const v of values) heap.push(v);
    const out = [];
    while (heap.size) out.push(heap.pop());
    assert.deepEqual(out, values.slice().sort(function asc(a, b) { return a - b; }));
    assert.equal(heap.pop(), undefined);
  });

  it('works as a max-heap with a flipped comparator', function max() {
    const heap = new MinHeap(function byValueDesc(a, b) { return b - a; });
    for (const v of [2, 9, 4]) heap.push(v);
    assert.equal(heap.pop(), 9);
  });
});

describe('geo', function suite() {
  it('measures great-circle distance (Eiffel Tower → Louvre ≈ 3.2 km)', function haversine() {
    const d = haversineMeters({ lat: 48.8584, lng: 2.2945 }, { lat: 48.8606, lng: 2.3376 });
    assert.ok(d > 3000 && d < 3400, String(d));
    assert.equal(haversineMeters({ lat: 1, lng: 1 }, { lat: 1, lng: 1 }), 0);
  });

  it('estimates travel time: walking when close, transit when far', function travel() {
    assert.equal(travelMinutes(0), 0);
    assert.equal(travelMinutes(750), 10);
    // 10 km: 10 minutes to get on transit + 30 minutes at 20 km/h.
    assert.equal(travelMinutes(10_000), 40);
    assert.ok(travelMinutes(1600) >= travelMinutes(1400), 'never faster for a longer trip');
  });
});
