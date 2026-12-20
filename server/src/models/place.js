// A place on a day of a trip (a stop in the itinerary).
//
// Why a copy of the catalogue fields and not just a reference: a trip edits
// its own stop (we'll spend 3 hours, not the typical 2; our tickets cost
// less) without changing the shared catalogue, and a place typed in by hand
// has no catalogue entry at all. catalogPlace keeps the link for "added from
// the dataset".
//
// Why each place is its own document with a fractional position (not an
// array of refs inside Day, as the brief sketched): moving one place writes
// one small document, and two people reordering the same day rarely touch
// the same document (B10).
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { CATEGORIES, PRIORITIES, LIMITS } from '../lib/place-fields.js';
import { MAX_AMOUNT_MINOR } from '../lib/money.js';

export const locationSchema = new mongoose.Schema({
  lat: { type: Number, min: -90, max: 90, required: true },
  lng: { type: Number, min: -180, max: 180, required: true }
}, { _id: false });

export const hoursSchema = new mongoose.Schema({
  open: { type: Number, min: 0, max: 1439, required: true },
  close: { type: Number, min: 1, max: 1440, required: true }
}, { _id: false });

const placeSchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  day: { type: mongoose.Schema.Types.ObjectId, ref: 'Day', required: true },
  position: { type: Number, required: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.nameLength },
  category: { type: String, enum: CATEGORIES, default: 'other' },
  // Optional: a place typed in without coordinates is kept, but the route
  // optimiser can only order places it can measure (it reports the others).
  location: { type: locationSchema, default: null },
  durationMinutes: { type: Number, min: LIMITS.minDuration, max: LIMITS.maxDuration, default: 60 },
  costMinor: { type: Number, min: 0, max: MAX_AMOUNT_MINOR, default: 0, validate: { validator: Number.isSafeInteger, message: 'Cost must be a whole number of minor units' } },
  // null = no hours known: treated as always open.
  openingHours: { type: hoursSchema, default: null },
  priority: { type: Number, enum: PRIORITIES, default: 2 },
  // A booked time (a tour at 10:00): the scheduler must place it exactly there.
  fixedStartMinute: { type: Number, min: 0, max: 1439, default: null },
  notes: { type: String, trim: true, maxlength: LIMITS.notesLength, default: '' },
  catalogPlace: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogPlace', default: null },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  version: { type: Number, default: 0 }
}, { timestamps: true });

// A day's places in order: the most common query.
placeSchema.index({ day: 1, position: 1 });
placeSchema.index({ trip: 1 });

placeSchema.plugin(toJsonPlugin);

export const Place = mongoose.models.Place || mongoose.model('Place', placeSchema);
