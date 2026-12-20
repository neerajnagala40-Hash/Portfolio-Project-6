// The bcrypt rule in one place: the hash is stored, never the password.
import bcrypt from 'bcrypt';
import config from '../../config/index.js';

export default function passwordPlugin(schema) {
  schema.add({
    // select: false, so a normal query never loads the hash; login asks for it
    // explicitly with .select('+password').
    password: { type: String, required: [true, 'Password is required'], minlength: 8, select: false }
  });

  // Mongoose 9: pre hooks get no `next`; an async function resolves or throws.
  // A regular function (not an arrow) because Mongoose passes the document as `this`.
  schema.pre('save', async function hashPassword() {
    if (!this.isModified('password')) return;
    this.password = await bcrypt.hash(this.password, config.bcryptRounds);
  });

  schema.methods.comparePassword = function comparePassword(candidate) {
    if (!this.password) throw new Error('comparePassword needs the password field: query with .select("+password")');
    return bcrypt.compare(String(candidate), this.password);
  };
}

// Used when a login email doesn't exist: comparing against a dummy hash takes
// as long as a real check, so response time doesn't reveal which emails exist.
let dummyHash;
export async function compareWithDummy(candidate) {
  if (!dummyHash) dummyHash = await bcrypt.hash('not-a-real-password', config.bcryptRounds);
  await bcrypt.compare(String(candidate), dummyHash);
  return false;
}
