// "Ann paid Ben ₹500" to settle up. Recorded, not sent: TripWeave moves no
// money, it only keeps the group's balances honest.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { MAX_AMOUNT_MINOR } from '../lib/money.js';

const settlementSchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  amountMinor: { type: Number, required: true, min: 1, max: MAX_AMOUNT_MINOR, validate: { validator: Number.isSafeInteger, message: 'Amounts are whole numbers of minor units' } },
  note: { type: String, trim: true, maxlength: 200, default: '' },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

settlementSchema.index({ trip: 1, createdAt: -1 });
settlementSchema.plugin(toJsonPlugin);

export const Settlement = mongoose.models.Settlement || mongoose.model('Settlement', settlementSchema);
