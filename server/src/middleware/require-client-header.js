// The refresh and logout routes are the only ones that use a cookie, so they
// are the only ones a forged cross-site form could reach (CSRF). Besides
// SameSite on the cookie, they require a custom header: a plain HTML form
// can't send one, and a script on another site can't either without a CORS
// pre-flight, which our allow-list refuses. (Defence in depth, no csurf.)
import { ForbiddenError } from '../errors/app-error.js';

export const CLIENT_HEADER = 'x-tripweave-client';

export default function requireClientHeader(req, res, next) {
  if (req.get(CLIENT_HEADER) !== '1') return next(new ForbiddenError('Missing client header'));
  next();
}
