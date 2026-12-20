// Moves a place to an index among its siblings (database side of
// lib/positions.js). Usually one write; occasionally a rebalance of the whole
// day in one bulkWrite.
import { positionAt, rebalance } from '../lib/positions.js';

// siblingFilter: which documents share the order (the same day).
// extraSet: other fields to set on the moved item (its new day).
// Returns { doc, reordered } where reordered is null or [{ id, position }]
// for every sibling whose position changed (clients apply it as is).
export async function placeAt(Model, siblingFilter, itemId, index, extraSet = {}) {
  const siblings = await Model.find({ ...siblingFilter, _id: { $ne: itemId } })
    .select('_id position').sort({ position: 1, _id: 1 }).lean();
  const { position, rebalance: needed } = positionAt(siblings, index);

  if (!needed) {
    const doc = await Model.findOneAndUpdate(
      { _id: itemId },
      { $set: { ...extraSet, position }, $inc: { version: 1 } },
      { returnDocument: 'after', runValidators: true }
    );
    return { doc, reordered: null };
  }

  const spaced = rebalance(siblings, itemId, index);
  await Model.bulkWrite(spaced.map(function toUpdate(entry) {
    const isMoving = entry.id === String(itemId);
    return {
      updateOne: {
        filter: { _id: entry.id },
        update: { $set: isMoving ? { ...extraSet, position: entry.position } : { position: entry.position }, $inc: { version: 1 } }
      }
    };
  }));
  const doc = await Model.findById(itemId);
  return { doc, reordered: spaced };
}
