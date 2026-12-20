// The one in-memory search index for the catalogue. Built from the database
// after the catalogue sync at start-up; built on first use if not (tests).
// One PM2 process (B14) means one index; several processes would each
// build their own copy from the same database, which still works.
import { CatalogPlace } from '../models/catalog-place.js';
import { PlaceSearchIndex } from '../lib/place-search.js';

let index = null;

export async function rebuildSearchIndex() {
  const entries = await CatalogPlace.find().lean();
  index = new PlaceSearchIndex(entries.map(function withId(e) { return { ...e, id: String(e._id) }; }));
  return index.size;
}

export async function getSearchIndex() {
  if (!index) await rebuildSearchIndex();
  return index;
}

export function resetSearchIndex() {
  index = null;
}
