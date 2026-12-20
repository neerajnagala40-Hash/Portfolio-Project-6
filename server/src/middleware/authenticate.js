// Reads "Authorization: Bearer <access token>" and sets req.user = { id, name }.
// No database lookup: the token is signed, so its contents can be trusted
// until it expires (15 minutes). That's the trade-off of stateless tokens: a
// deleted user keeps access until then (documented in the guide).
import { verifyAccessToken } from '../services/tokens.js';
import { UnauthorizedError } from '../errors/app-error.js';

export function readBearer(req) {
  const header = req.get('authorization') || '';
  const match = /^Bearer ([\w.-]+)$/.exec(header);
  return match ? match[1] : null;
}

export default function authenticate(req, res, next) {
  const token = readBearer(req);
  if (!token) return next(new UnauthorizedError('Please log in first'));
  // A bad or expired token throws; the error handler turns it into 401
  // (TOKEN_EXPIRED for an expired one, so the client knows to refresh).
  const payload = verifyAccessToken(token);
  req.user = { id: payload.sub, name: payload.name };
  next();
}
