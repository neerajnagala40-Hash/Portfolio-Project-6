// Route optimiser: orders a day's places by total travel distance (B5).
//
// 1. Graph. Each place is a node, linked to its k nearest neighbours
//    (haversine metres), plus the edges of a minimum spanning tree found
//    with Prim's algorithm, which guarantees the graph is connected.
//    Why not every pair: with straight-line weights on a complete graph the
//    direct edge is always the shortest path, so Dijkstra would teach us
//    nothing. A sparse "nearby hops" graph is a stand-in for a street
//    network (with a real road graph the code would be the same).
// 2. Dijkstra from every node (binary heap) → all-pairs travel distances.
// 3. Order: nearest-neighbour greedy from the fixed start (and, if given,
//    keeping the fixed end last), then 2-opt (reverse a stretch of the route
//    whenever that makes it shorter) alternated with Or-opt (move a run of
//    1–3 stops elsewhere), until neither helps. Also tried:
//    the MST pre-order tour (a classic 2-approximation) and the user's own
//    order; each is improved with 2-opt and the shortest wins, so the
//    result is never longer than the order the user had.
//
// The exact optimum is the travelling-salesman problem, which is NP-hard:
// no known algorithm is fast for every input. With n ≤ 25 places a day,
// these heuristics run in milliseconds; tests compare them with brute force
// for n ≤ 8.
import MinHeap from './min-heap.js';
import { haversineMeters } from './geo.js';

const EPSILON = 1e-9;

function directDistances(points) {
  return points.map(function row(a) {
    return points.map(function col(b) { return haversineMeters(a.location, b.location); });
  });
}

// Prim's MST on a dense distance matrix: O(n²) time, O(n) extra space; the
// array version beats a heap here because every pair is an edge.
// Returns [[parent, child], …] (n − 1 edges), grown from `root`.
export function primMst(d, root = 0) {
  const n = d.length;
  if (n === 0) return [];
  const inTree = new Array(n).fill(false);
  const best = new Array(n).fill(Infinity);
  const parent = new Array(n).fill(-1);
  best[root] = 0;
  const edges = [];
  for (let step = 0; step < n; step += 1) {
    let u = -1;
    for (let v = 0; v < n; v += 1) if (!inTree[v] && (u === -1 || best[v] < best[u])) u = v;
    inTree[u] = true;
    if (parent[u] !== -1) edges.push([parent[u], u]);
    for (let v = 0; v < n; v += 1) {
      if (!inTree[v] && d[u][v] < best[v]) {
        best[v] = d[u][v];
        parent[v] = u;
      }
    }
  }
  return edges;
}

// Adjacency list: graph[i] = [{ to, w }]. Symmetric, no duplicate edges.
// Building it: O(n² log n) for the neighbour sort; E ≤ n·k + n − 1 edges.
export function buildGraph(points, k = 4) {
  const n = points.length;
  const d = directDistances(points);
  const graph = Array.from({ length: n }, function empty() { return []; });
  const seen = new Set();
  function link(a, b) {
    if (a === b) return;
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (seen.has(key)) return;
    seen.add(key);
    graph[a].push({ to: b, w: d[a][b] });
    graph[b].push({ to: a, w: d[a][b] });
  }
  for (let i = 0; i < n; i += 1) {
    const others = [];
    for (let j = 0; j < n; j += 1) if (j !== i) others.push(j);
    others.sort(function nearer(a, b) { return d[i][a] - d[i][b]; });
    for (const j of others.slice(0, k)) link(i, j);
  }
  for (const [a, b] of primMst(d)) link(a, b);
  return graph;
}

// Dijkstra with a binary min-heap and lazy deletion (a node may be in the
// heap more than once; stale entries are skipped when popped).
// O((V + E) log V) time, O(V + E) space. Weights are distances, never
// negative, which is what Dijkstra needs.
export function dijkstra(graph, source) {
  const dist = new Array(graph.length).fill(Infinity);
  dist[source] = 0;
  const heap = new MinHeap(function closer(a, b) { return a[0] - b[0]; });
  heap.push([0, source]);
  while (heap.size > 0) {
    const [d, u] = heap.pop();
    if (d > dist[u]) continue;
    for (const { to, w } of graph[u]) {
      const candidate = d + w;
      if (candidate < dist[to]) {
        dist[to] = candidate;
        heap.push([candidate, to]);
      }
    }
  }
  return dist;
}

// V runs of Dijkstra: O(V (V + E) log V). (Floyd–Warshall would be O(V³);
// on a sparse graph with V ≤ 25 both are instant, Dijkstra is the course's
// algorithm for this.)
export function allPairsShortest(graph) {
  return graph.map(function fromEach(_, source) { return dijkstra(graph, source); });
}

export function routeLength(order, d) {
  let total = 0;
  for (let i = 1; i < order.length; i += 1) total += d[order[i - 1]][order[i]];
  return total;
}

// Greedy: from the start, always go to the closest unvisited place; the
// fixed end (if any) is kept for last. O(n²).
export function nearestNeighbourOrder(d, start, end = null) {
  const n = d.length;
  const visited = new Array(n).fill(false);
  visited[start] = true;
  if (end !== null) visited[end] = true;
  const order = [start];
  let current = start;
  for (let step = 1; step < n - (end !== null ? 1 : 0); step += 1) {
    let next = -1;
    for (let v = 0; v < n; v += 1) if (!visited[v] && (next === -1 || d[current][v] < d[current][next])) next = v;
    visited[next] = true;
    order.push(next);
    current = next;
  }
  if (end !== null && end !== start) order.push(end);
  return order;
}

// 2-opt on an open path: reverse order[i..j] whenever the two edges it
// replaces are longer than the two it creates. Each pass is O(n²); passes
// repeat until nothing improves (capped). The first stop never moves, and
// with fixedEnd neither does the last.
export function twoOpt(initial, d, { fixedEnd = false, maxPasses = 50 } = {}) {
  const order = initial.slice();
  const n = order.length;
  const lastMovable = fixedEnd ? n - 2 : n - 1;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let improved = false;
    for (let i = 1; i < lastMovable; i += 1) {
      for (let j = i + 1; j <= lastMovable; j += 1) {
        const a = order[i - 1];
        const b = order[i];
        const c = order[j];
        const next = j + 1 < n ? order[j + 1] : null;
        const before = d[a][b] + (next === null ? 0 : d[c][next]);
        const after = d[a][c] + (next === null ? 0 : d[b][next]);
        if (after < before - EPSILON) {
          let lo = i;
          let hi = j;
          while (lo < hi) {
            [order[lo], order[hi]] = [order[hi], order[lo]];
            lo += 1;
            hi -= 1;
          }
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return order;
}

// Or-opt: move a run of 1–3 consecutive stops to another place in the route
// (optionally reversed) when that shortens it. 2-opt can only reverse
// stretches, so it gets stuck on routes where one stop is simply in the
// wrong spot; the two moves together escape most such local minima.
// O(n²) per segment length per pass.
export function orOpt(initial, d, { fixedEnd = false, maxPasses = 50 } = {}) {
  let order = initial.slice();
  const n = order.length;
  const firstMovable = 1;
  const lastMovable = fixedEnd ? n - 2 : n - 1;
  for (let pass = 0; pass < maxPasses; pass += 1) {
    let improved = false;
    for (let length = 1; length <= 3; length += 1) {
      for (let i = firstMovable; i + length - 1 <= lastMovable; i += 1) {
        const current = routeLength(order, d);
        const segment = order.slice(i, i + length);
        const rest = order.slice(0, i).concat(order.slice(i + length));
        let best = null;
        // Insert after position p of `rest` (never before the start, and
        // never after a fixed end).
        const lastInsert = fixedEnd ? rest.length - 2 : rest.length - 1;
        for (let p = 0; p <= lastInsert; p += 1) {
          for (const piece of [segment, segment.slice().reverse()]) {
            const candidate = rest.slice(0, p + 1).concat(piece, rest.slice(p + 1));
            const candidateLength = routeLength(candidate, d);
            if (candidateLength < current - EPSILON && (!best || candidateLength < best.length)) best = { order: candidate, length: candidateLength };
          }
        }
        if (best) {
          order = best.order;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return order;
}

// Alternate the two local searches until neither helps.
export function improve(order, d, options) {
  let current = order;
  for (let round = 0; round < 20; round += 1) {
    const next = orOpt(twoOpt(current, d, options), d, options);
    if (routeLength(next, d) >= routeLength(current, d) - EPSILON) return next;
    current = next;
  }
  return current;
}

// Pre-order walk of Prim's MST from the start: visits every node once and is
// at most twice the optimal tour when distances obey the triangle inequality
// (shortest-path distances do). Children are visited nearest first.
export function mstTour(d, start) {
  const children = Array.from({ length: d.length }, function empty() { return []; });
  for (const [parent, child] of primMst(d, start)) children[parent].push(child);
  const order = [];
  function visit(node) {
    order.push(node);
    children[node].sort(function nearer(a, b) { return d[node][a] - d[node][b]; });
    for (const child of children[node]) visit(child);
  }
  visit(start);
  return order;
}

// Exact answer by trying every order (recursion with pruning): O(n!) time.
// Only for tests (n ≤ 8: 5 040 orders).
export function bruteForceBest(d, start) {
  const n = d.length;
  const used = new Array(n).fill(false);
  used[start] = true;
  const path = [start];
  let best = null;
  let bestLength = Infinity;
  function extend(length) {
    if (length >= bestLength) return;
    if (path.length === n) {
      best = path.slice();
      bestLength = length;
      return;
    }
    for (let v = 0; v < n; v += 1) {
      if (used[v]) continue;
      used[v] = true;
      path.push(v);
      extend(length + d[path[path.length - 2]][v]);
      path.pop();
      used[v] = false;
    }
  }
  extend(0);
  return best;
}

// places: [{ id, location: { lat, lng } | null }] in the user's current order.
// Returns ids in the suggested order plus distances in metres.
export function optimizeRoute(places, { startId = null, endId = null, k = 4 } = {}) {
  const located = places.filter(function hasLocation(p) { return p.location; });
  const unplaced = places.filter(function noLocation(p) { return !p.location; }).map(function id(p) { return p.id; });
  const n = located.length;
  if (n === 0) return { order: [], distanceMeters: 0, originalDistanceMeters: 0, legsMeters: [], unplaced, method: 'none' };

  const graph = buildGraph(located, Math.min(k, n - 1));
  const d = allPairsShortest(graph);
  const indexOf = new Map(located.map(function entry(p, i) { return [p.id, i]; }));
  const start = startId !== null && indexOf.has(startId) ? indexOf.get(startId) : 0;
  const end = endId !== null && indexOf.has(endId) && indexOf.get(endId) !== start ? indexOf.get(endId) : null;
  const original = located.map(function index(_, i) { return i; });
  const originalLength = routeLength(original, d);

  function keepsEnds(order) {
    return order[0] === start && (end === null || order[order.length - 1] === end);
  }

  const candidates = [{ method: 'nearest neighbour + 2-opt/Or-opt', order: nearestNeighbourOrder(d, start, end) }];
  if (end === null) candidates.push({ method: 'MST tour + 2-opt/Or-opt', order: mstTour(d, start) });
  if (keepsEnds(original)) candidates.push({ method: 'your order + 2-opt/Or-opt', order: original });

  let best = null;
  for (const candidate of candidates) {
    const order = n > 2 ? improve(candidate.order, d, { fixedEnd: end !== null }) : candidate.order;
    const length = routeLength(order, d);
    if (!best || length < best.length - EPSILON) best = { order, length, method: candidate.method };
  }
  // Ties go to the user's order: don't shuffle places for zero gain.
  if (keepsEnds(original) && originalLength <= best.length + EPSILON) best = { order: original, length: originalLength, method: 'already optimal' };

  return {
    order: best.order.map(function id(i) { return located[i].id; }),
    distanceMeters: best.length,
    originalDistanceMeters: originalLength,
    legsMeters: best.order.slice(1).map(function leg(node, i) { return d[best.order[i]][node]; }),
    unplaced,
    method: best.method
  };
}
