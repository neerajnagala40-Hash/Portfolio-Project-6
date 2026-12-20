// An invitation to join a trip, by email (P5 pattern). The link's token is
// 32 random bytes; only its SHA-256 hash is stored, so a database leak
// doesn't hand out working links. Pending invites expire after 7 days.
import mongoose from 'mongoose';
import toJsonPlugin from './plugins/to-json.js';
import { emailField } from './shared.js';
import { ROLES } from '../lib/permissions.js';

const inviteSchema = new mongoose.Schema({
  trip: { type: mongoose.Schema.Types.ObjectId, ref: 'Trip', required: true },
  email: emailField,
  // Owners can invite co-owners too; the role is checked on acceptance.
  role: { type: String, enum: ROLES, required: true },
  tokenHash: { type: String, required: true, unique: true },
  invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

// One pending invite per address per trip: re-inviting replaces it.
inviteSchema.index({ trip: 1, email: 1 }, { unique: true });
inviteSchema.index({ email: 1 });
// Expired invites are removed by MongoDB's TTL monitor (about once a minute);
// queries also filter on expiresAt, so a not-yet-removed one never works.
inviteSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
inviteSchema.plugin(toJsonPlugin, { hide: ['tokenHash'] });

export const Invite = mongoose.models.Invite || mongoose.model('Invite', inviteSchema);
