// Keeps the catalogue collection in step with data/places.json.
// Runs at every start-up: an upsert per entry keyed by (city, name) adds new
// entries and updates changed ones, and never touches trips. So a deploy
// with an edited dataset updates Atlas without the (wiping) seed script.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CatalogPlace } from '../models/catalog-place.js';
import { catalogEntries } from '../lib/catalog-data.js';

const DATASET_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/places.json');

export function readDataset() {
  return JSON.parse(fs.readFileSync(DATASET_PATH, 'utf8'));
}

export async function syncCatalog() {
  const entries = catalogEntries(readDataset());
  const result = await CatalogPlace.bulkWrite(entries.map(function upsert(entry) {
    // timestamps: false, or every run would "change" all 200 rows (updatedAt)
    // and the log couldn't say whether the dataset really changed.
    return { updateOne: { filter: { city: entry.city, name: entry.name }, update: { $set: entry }, upsert: true, timestamps: false } };
  }), { ordered: false });
  return { entries: entries.length, added: result.upsertedCount, updated: result.modifiedCount };
}
