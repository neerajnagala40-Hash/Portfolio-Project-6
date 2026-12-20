// One row per refresh token ever issued. Only a SHA-256 hash is stored, so a
// database leak doesn't hand out working sessions.
// "family" links every token rotated from the same login: if an old
// (already used) token comes back, someone copied it, so the whole family is
// revoked and both the thief and the user must log in again.
import mongoose from 'mongoose';

const refreshTokenSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  family: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null }
}, { timestamps: true });

// TTL index: MongoDB deletes expired rows by itself (about once a minute),
// so the collection doesn't grow forever and no clean-up job is needed.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshToken = mongoose.models.RefreshToken || mongoose.model('RefreshToken', refreshTokenSchema);
