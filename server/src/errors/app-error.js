// One error type for every expected failure. Controllers throw these; the
// error middleware turns them into a JSON body (API) or an error page (portal),
// so no controller formats its own error response.
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    // "Expected" errors (bad input, not found…) are logged as warnings, not
    // as server errors with stack traces.
    this.expose = true;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'The request is not valid', details) {
    super(400, 'BAD_REQUEST', message, details);
  }
}

export class ValidationFailedError extends AppError {
  constructor(details, message = 'Some fields are not valid') {
    super(400, 'VALIDATION_FAILED', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Please log in first') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You are not allowed to do that') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'That already exists', details) {
    super(409, 'CONFLICT', message, details);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'The upload is too large') {
    super(413, 'PAYLOAD_TOO_LARGE', message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(retryAfterSeconds, message = 'Too many attempts. Please try again later') {
    super(429, 'TOO_MANY_REQUESTS', message, { retryAfterSeconds });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'The service is temporarily unavailable') {
    super(503, 'SERVICE_UNAVAILABLE', message);
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'That file type is not allowed') {
    super(415, 'UNSUPPORTED_MEDIA_TYPE', message);
  }
}
