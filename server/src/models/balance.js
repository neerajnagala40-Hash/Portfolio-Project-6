// One running balance per person per trip (B3): kept up to date inside the
// same transaction as every expense and settlement, so reading balances is
// one indexed query instead of re-adding every expense ever recorded.
//   netMinor   > 0: the group owes them; < 0: they owe the group
//   paidMinor  everything they paid for the group
//   shareMinor their share of all expenses
// Invariant (tested): the netMinor values of a trip always sum to zero.
import mongoose from 'mongoose';

const balanceSchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  netMinor: { type: Number, default: 0 },
  paidMinor: { type: Number, default: 0 },
  shareMinor: { type: Number, default: 0 }
}, { timestamps: true });

balanceSchema.index({ trip: 1, user: 1 }, { unique: true });

export const Balance = mongoose.models.Balance || mongoose.model('Balance', balanceSchema);
