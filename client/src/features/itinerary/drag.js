// Drag-and-drop decisions (pure, tested). The browser's own HTML5 drag API
// does the dragging (no library, owner rule); this decides where a drop
// lands. A drop "before row i" means index i among the day's other places.
export function dropIndex({ places, draggedId, targetIndex, sameDay }) {
  if (!sameDay) return targetIndex;
  const from = places.findIndex(function same(p) { return p.id === draggedId; });
  // Removing the dragged place first shifts everything after it up by one.
  return from >= 0 && from < targetIndex ? targetIndex - 1 : targetIndex;
}

export function isNoOp({ places, draggedId, index, sameDay }) {
  if (!sameDay) return false;
  const from = places.findIndex(function same(p) { return p.id === draggedId; });
  return from === Math.min(index, places.length - 1);
}
