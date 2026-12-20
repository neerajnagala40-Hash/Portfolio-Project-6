// Route optimiser: sparse k-nearest-neighbour graph (+ Prim's MST so it is
// connected) → Dijkstra from every place → nearest-neighbour order → 2-opt.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, dijkstra, allPairsShortest, nearestNeighbourOrder, twoOpt, routeLength, optimizeRoute, bruteForceBest, mstTour, primMst } from '../../src/lib/route-optimizer.js';

// A tiny deterministic random generator, so property tests are repeatable.
function random(seed) {
  let s = seed;
  return function next() {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

function cityPoints(n, seed) {
  const rand = random(seed);
  return Array.from({ length: n }, function point(_, i) {
    return { id: `p${i}`, location: { lat: 48.85 + rand() * 0.06, lng: 2.29 + rand() * 0.1 } };
  });
}

describe('graph + Dijkstra', function suite() {
  it('links each place to its k nearest, symmetric, and always connected', function graph() {
    const points = cityPoints(15, 7);
    const graph = buildGraph(points, 3);
    for (let i = 0; i < points.length; i += 1) {
      assert.ok(graph[i].length >= 1);
      for (const edge of graph[i]) assert.ok(graph[edge.to].some(function back(e) { return e.to === i; }), 'symmetric');
    }
    const dist = dijkstra(graph, 0);
    assert.ok(dist.every(Number.isFinite), 'every place reachable');
  });

  it('finds shortest paths through the graph (worked example)', function shortest() {
    // 0 -1- 1 -1- 2, plus a direct 0-2 edge of 5: the path via 1 wins.
    const graph = [[{ to: 1, w: 1 }, { to: 2, w: 5 }], [{ to: 0, w: 1 }, { to: 2, w: 1 }], [{ to: 1, w: 1 }, { to: 0, w: 5 }]];
    assert.deepEqual(dijkstra(graph, 0), [0, 1, 2]);
  });

  it('gives all-pairs distances that are symmetric and obey the triangle inequality', function allPairs() {
    const points = cityPoints(10, 3);
    const d = allPairsShortest(buildGraph(points, 4));
    for (let i = 0; i < 10; i += 1) {
      assert.equal(d[i][i], 0);
      for (let j = 0; j < 10; j += 1) {
        assert.ok(Math.abs(d[i][j] - d[j][i]) < 1e-6);
        for (let k = 0; k < 10; k += 1) assert.ok(d[i][j] <= d[i][k] + d[k][j] + 1e-6);
      }
    }
  });

  it('builds a minimum spanning tree with Prim (n − 1 edges)', function prim() {
    const points = cityPoints(9, 11);
    const d = allPairsShortest(buildGraph(points, 4));
    const tree = primMst(d);
    assert.equal(tree.length, 8);
  });
});

describe('ordering a day', function suite() {
  // Four corners of a square, listed in a zig-zag: the best tour walks the edge.
  const square = [[0, 0], [10, 10], [0, 10], [10, 0]];
  const d = square.map(function row(a) { return square.map(function col(b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }); });

  it('nearest neighbour then 2-opt untangles a crossing route', function untangle() {
    const zigzag = [0, 1, 2, 3];
    assert.ok(routeLength(zigzag, d) > 30);
    const improved = twoOpt(zigzag, d, { fixedEnd: false });
    assert.equal(improved[0], 0, 'the start stays first');
    assert.equal(Math.round(routeLength(improved, d)), 30);
    assert.equal(nearestNeighbourOrder(d, 0)[0], 0);
  });

  it('is never worse than the original order, visits every place once, keeps a fixed start and end', function properties() {
    for (let seed = 1; seed <= 25; seed += 1) {
      const points = cityPoints(4 + (seed % 9), seed);
      const result = optimizeRoute(points, { endId: seed % 2 ? points[points.length - 1].id : null });
      assert.equal(result.order.length, points.length);
      assert.equal(new Set(result.order).size, points.length);
      assert.equal(result.order[0], points[0].id, 'start fixed');
      if (seed % 2) assert.equal(result.order.at(-1), points.at(-1).id, 'end fixed');
      assert.ok(result.distanceMeters <= result.originalDistanceMeters + 1e-6);
    }
  });

  it('stays close to the true optimum (brute force for n ≤ 8)', function nearOptimal() {
    let worst = 1;
    for (let seed = 1; seed <= 30; seed += 1) {
      const points = cityPoints(8, seed * 13);
      const dist = allPairsShortest(buildGraph(points, 4));
      const best = routeLength(bruteForceBest(dist, 0), dist);
      const ours = optimizeRoute(points).distanceMeters;
      worst = Math.max(worst, ours / best);
    }
    // 2-opt has no fixed guarantee, but on small city days it is near-optimal.
    assert.ok(worst < 1.15, `worst ratio ${worst}`);
  });

  it('compares with the MST (Prim) tour, a 2-approximation, never better than brute force', function mstCompare() {
    const points = cityPoints(8, 99);
    const dist = allPairsShortest(buildGraph(points, 4));
    const best = routeLength(bruteForceBest(dist, 0), dist);
    const mst = routeLength(mstTour(dist, 0), dist);
    assert.ok(mst >= best - 1e-6 && mst <= 2 * best * 1.0001);
  });

  it('reports places without coordinates instead of guessing, and handles tiny days', function edges() {
    const points = [...cityPoints(3, 5), { id: 'nowhere', location: null }];
    const result = optimizeRoute(points);
    assert.deepEqual(result.unplaced, ['nowhere']);
    assert.equal(result.order.length, 3);
    assert.deepEqual(optimizeRoute([]).order, []);
    assert.deepEqual(optimizeRoute(cityPoints(1, 1)).order, ['p0']);
    assert.equal(optimizeRoute(cityPoints(2, 1)).distanceMeters, optimizeRoute(cityPoints(2, 1)).originalDistanceMeters);
  });
});
