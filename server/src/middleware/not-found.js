import { NotFoundError } from '../errors/app-error.js';

// originalUrl, not path: inside a router, req.path is relative to where it is mounted.
export default function notFound(req, res, next) {
  next(new NotFoundError(req.originalUrl.startsWith('/api') ? 'This API route does not exist' : 'Page not found'));
}
