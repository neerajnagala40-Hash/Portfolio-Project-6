// One document per date of the trip. Created with the trip, and added or
// removed when the trip's dates change.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';

const daySchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  title: { type: String, trim: true, maxlength: 80, default: '' },
  notes: { type: String, trim: true, maxlength: 1000, default: '' },
  // Where the day starts, e.g. the hotel (minutes since midnight): the
  // scheduler's day window. Defaults 09:00–21:00 (B6).
  startMinute: { type: Number, min: 0, max: 1439, default: 540 },
  endMinute: { type: Number, min: 1, max: 1440, default: 1260 },
  version: { type: Number, default: 0 }
}, { timestamps: true });

// One day per date per trip: the database refuses a duplicate even if two
// date changes race.
daySchema.index({ trip: 1, date: 1 }, { unique: true });

daySchema.plugin(toJsonPlugin);

export const Day = mongoose.models.Day || mongoose.model('Day', daySchema);
