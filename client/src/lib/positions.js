// The client's half of fractional ordering (pure): sort like the server, and
// compute where a dragged place lands, so the list can move before the
// server answers (optimistic update; the server's answer then confirms or
// corrects it).
export const STEP = 1024;

export function compareByPosition(a, b) {
  if (a.position !== b.position) return a.position - b.position;
  return String(a.id) < String(b.id) ? -1 : 1;
}

export function sortByPosition(items) {
  return items.slice().sort(compareByPosition);
}

// Position for an item landing at `index` among `siblings` (sorted, without it).
export function positionAt(siblings, index) {
  const count = siblings.length;
  const target = Math.max(0, Math.min(index, count));
  if (count === 0) return STEP;
  if (target === 0) return siblings[0].position - STEP;
  if (target === count) return siblings[count - 1].position + STEP;
  return (siblings[target - 1].position + siblings[target].position) / 2;
}
