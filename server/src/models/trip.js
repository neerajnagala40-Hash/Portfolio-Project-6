import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { ROLES } from '../lib/permissions.js';
import { CURRENCY_CODES, MAX_AMOUNT_MINOR } from '../lib/money.js';

const memberSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ROLES, required: true },
  joinedAt: { type: Date, default: Date.now }
}, { _id: false });

const dateString = { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ };

const tripSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  destination: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  // Calendar dates in the destination, as strings (see lib/trip-dates.js).
  startDate: dateString,
  endDate: dateString,
  // One currency per trip (B4); every amount in it is an integer in minor units.
  currency: { type: String, enum: CURRENCY_CODES, required: true },
  budgetMinor: { type: Number, min: 0, max: MAX_AMOUNT_MINOR, default: 0, validate: { validator: Number.isSafeInteger, message: 'Budget must be a whole number of minor units' } },
  // Members are embedded: a trip has at most 20, they are always read with
  // the trip (every permission check needs them), and one document update
  // changes a role atomically.
  members: { type: [memberSchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // Bumped on every change, so clients can ignore stale socket events (B10).
  version: { type: Number, default: 0 },
  // Public read-only link (B11): only the SHA-256 of its token is stored.
  share: {
    tokenHash: { type: String, default: null },
    createdAt: { type: Date, default: null }
  },
  // Reminder keys already sent ("start:2027-04-14"), so the job never sends
  // the same reminder twice (B13).
  remindersSent: { type: [String], default: [] }
}, { timestamps: true });

// "My trips" is a query on members.user; this index makes it fast.
tripSchema.index({ 'members.user': 1, startDate: 1 });

// Share links are looked up by hash; most trips have none (partial index).
tripSchema.index({ 'share.tokenHash': 1 }, { unique: true, partialFilterExpression: { 'share.tokenHash': { $type: 'string' } } });

tripSchema.plugin(toJsonPlugin, { hide: ['share', 'remindersSent'] });

export const Trip = mongoose.models.Trip || mongoose.model('Trip', tripSchema);
