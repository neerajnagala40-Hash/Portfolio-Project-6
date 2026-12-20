import mongoose from 'mongoose';
import passwordPlugin from './plugins/password.js';
import toJsonPlugin from './plugins/to-json.js';
import { emailField } from './shared.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 60 },
  // unique builds an index: the database, not only the code, refuses a second
  // account with the same address (two simultaneous sign-ups can't both win).
  email: { ...emailField, unique: true },
  // The avatar's bytes live in GridFS; the user only points at the file.
  // updatedAt goes into the avatar URL (?v=…), so a new picture gets a new
  // URL and browsers may cache each one for a long time.
  avatar: {
    fileId: { type: mongoose.Schema.Types.ObjectId, default: null },
    contentType: { type: String, default: null },
    updatedAt: { type: Date, default: null }
  },
  // The ISO week of the last "unsettled balances" digest ("2027-W02"), so a
  // restart or a second run in the same week never sends it twice (B13).
  digestSentFor: { type: String, default: null }
}, { timestamps: true });

userSchema.plugin(passwordPlugin);
userSchema.plugin(toJsonPlugin, { hide: ['digestSentFor'] });

userSchema.methods.avatarUrl = function avatarUrl() {
  if (!this.avatar || !this.avatar.fileId) return null;
  return `/api/users/${this._id}/avatar?v=${this.avatar.updatedAt.getTime()}`;
};

// What other people may see about a user (on a trip, in a member list).
userSchema.methods.toPublic = function toPublic() {
  return { id: String(this._id), name: this.name, email: this.email, avatarUrl: this.avatarUrl() };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
