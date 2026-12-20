// Random tokens for refresh cookies and invite links, and their hashes.
// SHA-256 (not bcrypt) is right here: the token is 32 random bytes, far too
// many to guess, so a slow hash adds nothing. It also gives a stable value
// to look the row up by, which bcrypt's salted hashes can't.
import crypto from 'node:crypto';

export function createToken() {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}
