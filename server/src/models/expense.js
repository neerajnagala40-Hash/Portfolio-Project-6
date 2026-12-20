// One expense in a trip: who paid, how much, and how it is split (B4).
// The computed shares are stored with the expense, so the balance it caused
// can be undone exactly when it is edited or deleted, even if the split
// rule or the member order changes later.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { MAX_AMOUNT_MINOR } from '../lib/money.js';
import { SPLIT_MODES } from '../lib/splits.js';

export const EXPENSE_CATEGORIES = Object.freeze(['food', 'transport', 'lodging', 'activities', 'shopping', 'other']);

const minor = { type: Number, required: true, min: 0, max: MAX_AMOUNT_MINOR, validate: { validator: Number.isSafeInteger, message: 'Amounts are whole numbers of minor units' } };

const participantSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  // What was asked for (weight for "shares", amount for "exact")…
  weight: { type: Number, default: null },
  requestedMinor: { type: Number, default: null },
  // …and what was computed: always set, always summing to the total.
  amountMinor: minor
}, { _id: false });

const expenseSchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  description: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  amountMinor: { ...minor, min: 1 },
  category: { type: String, enum: EXPENSE_CATEGORIES, default: 'other' },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  splitMode: { type: String, enum: SPLIT_MODES, required: true },
  shares: { type: [participantSchema], required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  version: { type: Number, default: 0 }
}, { timestamps: true });

// The trip's list, newest date first.
expenseSchema.index({ trip: 1, date: -1, createdAt: -1 });
expenseSchema.plugin(toJsonPlugin);

export const Expense = mongoose.models.Expense || mongoose.model('Expense', expenseSchema);
