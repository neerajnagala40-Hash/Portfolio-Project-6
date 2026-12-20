// The seeded places dataset (B7): well-known places in a few cities,
// written for this project (names, categories, approximate coordinates and
// typical hours; facts only, no copied text). Searched in memory with the
// index in lib/place-search.js; stored here so new entries survive restarts.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { CATEGORIES } from '../lib/place-fields.js';
import { CURRENCY_CODES } from '../lib/money.js';
import { locationSchema, hoursSchema } from './place.js';

const catalogPlaceSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  city: { type: String, required: true, trim: true, maxlength: 60 },
  country: { type: String, required: true, trim: true, maxlength: 60 },
  category: { type: String, enum: CATEGORIES, required: true },
  location: { type: locationSchema, required: true },
  durationMinutes: { type: Number, min: 5, max: 720, required: true },
  openingHours: { type: hoursSchema, default: null },
  costMinor: { type: Number, min: 0, default: 0 },
  currency: { type: String, enum: CURRENCY_CODES, required: true }
}, { timestamps: true });

// The same name twice in one city would make search results ambiguous.
catalogPlaceSchema.index({ city: 1, name: 1 }, { unique: true });

catalogPlaceSchema.plugin(toJsonPlugin);

export const CatalogPlace = mongoose.models.CatalogPlace || mongoose.model('CatalogPlace', catalogPlaceSchema);
