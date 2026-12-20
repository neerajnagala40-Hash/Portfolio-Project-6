// Fractional ordering for the places in a day (pure; from Project 5, B10).
// Each item has a number; the order is "sort by position". Moving an item
// between neighbours at 1024 and 2048 gives it 1536: ONE document is written,
// however long the list. (Storing an index 0, 1, 2… would rewrite every item
// after the insertion point.)
//
// The catch is floating point: halving the same gap again and again runs out
// of precision after about 50 moves (doubles have 52 bits of fraction). When
// the gap gets too small, the caller renumbers the whole list in one bulk
// write (rebalance), which is rare.
export const STEP = 1024;
// Below this gap, (a + b) / 2 may round to a or b.
export const MIN_GAP = 1e-6;

// Sort helper: by position, then by id so ties (two moves into the same gap
// at the same moment) still give every client the same order.
export function compareByPosition(a, b) {
  if (a.position !== b.position) return a.position - b.position;
  return String(a.id || a._id) < String(b.id || b._id) ? -1 : 1;
}

export function sortByPosition(items) {
  return items.slice().sort(compareByPosition);
}

// Where to put an item so it lands at `index` among `siblings` (sorted, NOT
// including the item being moved). Returns { position, rebalance }.
// rebalance: true means no safe number exists between the neighbours.
export function positionAt(siblings, index) {
  const count = siblings.length;
  const target = Math.max(0, Math.min(Number.isInteger(index) ? index : count, count));
  if (count === 0) return { position: STEP, rebalance: false };
  if (target === 0) return { position: siblings[0].position - STEP, rebalance: false };
  if (target === count) return { position: siblings[count - 1].position + STEP, rebalance: false };

  const before = siblings[target - 1].position;
  const after = siblings[target].position;
  const position = (before + after) / 2;
  const rebalance = after - before < MIN_GAP || !(position > before && position < after);
  return { position, rebalance };
}

// Fresh, evenly spaced positions with the moving item at `index`.
// Returns [{ id, position }] for a single bulkWrite.
export function rebalance(siblings, movingId, index) {
  const ids = siblings.map(function toId(item) { return String(item.id || item._id); })
    .filter(function notMoving(id) { return id !== String(movingId); });
  const target = Math.max(0, Math.min(Number.isInteger(index) ? index : ids.length, ids.length));
  ids.splice(target, 0, String(movingId));
  return ids.map(function spaced(id, i) { return { id, position: (i + 1) * STEP }; });
}

// Position for a new item at the end of a list.
export function positionAtEnd(siblings) {
  return siblings.length === 0 ? STEP : siblings[siblings.length - 1].position + STEP;
}
