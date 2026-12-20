// Register, log in, refresh, log out. Every successful sign-in answers with
// a short access token in the body (the client keeps it in memory, never in
// localStorage, where any injected script could read it) and sets the
// refresh token as an httpOnly cookie.
import { User } from '../models/user.js';
import { compareWithDummy } from '../models/plugins/password.js';
import { validData } from '../validators/common.js';
import { ConflictError, UnauthorizedError, TooManyRequestsError } from '../errors/app-error.js';
import { minutesText } from '../middleware/login-limiter.js';
import {
  REFRESH_COOKIE, signAccessToken, accessExpiresInSeconds, issueRefreshToken,
  rotateRefreshToken, revokeRefreshToken, revokeAllForUser, refreshCookieOptions
} from '../services/tokens.js';

async function signIn(res, user, status = 200) {
  const { token, expiresAt } = await issueRefreshToken(user._id);
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions(expiresAt));
  sendSession(res, user, status);
}

function sendSession(res, user, status = 200) {
  const accessToken = signAccessToken(user);
  res.status(status).json({ user: user.toPublic(), accessToken, expiresIn: accessExpiresInSeconds(accessToken) });
}

function clearRefreshCookie(res) {
  // clearCookie must get the same path/sameSite/secure as when it was set,
  // or the browser treats it as a different cookie and keeps the old one.
  const { expires, ...options } = refreshCookieOptions(new Date(0));
  res.clearCookie(REFRESH_COOKIE, options);
}

export async function register(req, res) {
  const { name, email, password } = validData(req);
  // The unique index is the real guard; this check gives a friendlier message
  // in the common case. (Saying "this email has an account" does reveal that
  // it exists: the usual trade-off for a sign-up form, noted in the guide.)
  if (await User.exists({ email })) throw new ConflictError('An account with this email already exists', { fields: ['email'] });
  const user = await User.create({ name, email, password });
  await signIn(res, user, 201);
}

export function createLoginHandler(limiter) {
  return async function login(req, res) {
    const { email, password } = validData(req);
    const wait = limiter.retryAfter(req, email);
    if (wait > 0) throw new TooManyRequestsError(wait, `Too many failed attempts. Try again in ${minutesText(wait)}`);

    const user = await User.findOne({ email }).select('+password');
    // Same message and (thanks to the dummy hash) same timing whether the
    // email is unknown or the password is wrong.
    const ok = user ? await user.comparePassword(password) : await compareWithDummy(password);
    if (!ok) {
      limiter.failed(req, email);
      throw new UnauthorizedError('Email or password is incorrect');
    }
    limiter.succeeded(req, email);
    await signIn(res, user);
  };
}

export async function refresh(req, res) {
  const rotated = await rotateRefreshToken(req.cookies[REFRESH_COOKIE]);
  const user = rotated && await User.findById(rotated.userId);
  if (!user) {
    clearRefreshCookie(res);
    // REFRESH_FAILED (not UNAUTHORIZED): the client must not try to refresh
    // again, or a dead session would loop.
    const error = new UnauthorizedError('Please log in again');
    error.code = 'REFRESH_FAILED';
    throw error;
  }
  res.cookie(REFRESH_COOKIE, rotated.token, refreshCookieOptions(rotated.expiresAt));
  sendSession(res, user);
}

export async function logout(req, res) {
  await revokeRefreshToken(req.cookies[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.status(204).end();
}

// "Log out everywhere": revokes every refresh token of this user. Access
// tokens already issued still work until they expire (at most 15 minutes).
export async function logoutAll(req, res) {
  await revokeAllForUser(req.user.id);
  clearRefreshCookie(res);
  res.status(204).end();
}
