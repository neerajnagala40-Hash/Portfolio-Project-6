// The one place where errors become responses: { error: { code, message, details } }.
// Library errors (Mongoose, body-parser, Multer, JWT) are translated into
// AppErrors first, so the React client handles one shape everywhere.
import mongoose from 'mongoose';
import multer from 'multer';
import config from '../config/index.js';
import logger from '../config/logger.js';
import { AppError, BadRequestError, ConflictError, NotFoundError, PayloadTooLargeError, ValidationFailedError, UnauthorizedError, ServiceUnavailableError } from '../errors/app-error.js';

// Errors that mean "the database can't be reached right now", not "the code is wrong".
const DATABASE_DOWN = new Set(['MongoNotConnectedError', 'MongoServerSelectionError', 'MongooseServerSelectionError', 'MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoTopologyClosedError']);

export function normaliseError(error) {
  if (error instanceof AppError) return error;

  if (error instanceof mongoose.Error.ValidationError) {
    const details = Object.values(error.errors).map(function toDetail(fieldError) {
      return { field: fieldError.path, message: fieldError.message };
    });
    return new ValidationFailedError(details);
  }
  // A malformed id that slipped past validation means "no such thing", not a crash.
  if (error instanceof mongoose.Error.CastError) return new NotFoundError();
  if (error && error.code === 11000) {
    return new ConflictError('That already exists', { fields: Object.keys(error.keyPattern || {}) });
  }
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return new PayloadTooLargeError('The picture must be 1 MB or smaller');
    return new BadRequestError('The upload could not be read', { reason: error.code });
  }
  // body-parser marks its errors with a type.
  if (error && error.type === 'entity.too.large') return new PayloadTooLargeError('The request body is too large');
  if (error && error.type === 'entity.parse.failed') return new BadRequestError('The request body is not valid JSON');
  if (error && DATABASE_DOWN.has(error.name)) {
    // 503 tells clients (and Render) to retry later; the details stay in the log.
    return new ServiceUnavailableError('The database is temporarily unavailable. Please try again in a minute');
  }
  if (error && (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError')) {
    // TOKEN_EXPIRED is its own code: the React client refreshes on it and retries.
    const known = new UnauthorizedError(error.name === 'TokenExpiredError' ? 'Your session has expired' : 'The token is not valid');
    if (error.name === 'TokenExpiredError') known.code = 'TOKEN_EXPIRED';
    return known;
  }
  return null;
}

// eslint-disable-next-line no-unused-vars -- Express needs all four arguments to treat this as an error handler.
export default function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const known = normaliseError(error);
  const status = known ? known.status : 500;
  const code = known ? known.code : 'INTERNAL_ERROR';
  // Unknown errors could contain anything (queries, paths); in production
  // the client only learns that something failed, plus the request id.
  const message = known ? known.message : (config.isProduction ? 'Something went wrong' : error.message);
  const details = known ? known.details : undefined;

  if (status >= 500) {
    logger.error(error.message, { requestId: req.id, stack: error.stack, path: req.path });
  } else {
    logger.warn(`${code}: ${message}`, { requestId: req.id, path: req.path });
  }

  if (known && known.retryAfterSeconds) res.setHeader('Retry-After', String(known.retryAfterSeconds));

  const body = { error: { code, message } };
  if (details !== undefined) body.error.details = details;
  if (status >= 500) body.error.requestId = req.id;
  res.status(status).json(body);
}
