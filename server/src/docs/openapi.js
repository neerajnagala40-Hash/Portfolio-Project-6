// The OpenAPI 3 spec for Swagger UI, written by hand (swagger-jsdoc isn't a
// course tool). A test compares it with the routes Express really has, so a
// new route without docs (or docs for a removed route) fails the build.
import config from '../config/index.js';

const id = { type: 'string', pattern: '^[a-f0-9]{24}$', example: '6767a1f2c3d4e5f601234567' };
const date = { type: 'string', format: 'date-time' };

function ref(name) {
  return { $ref: `#/components/schemas/${name}` };
}

function json(schema) {
  return { content: { 'application/json': { schema } } };
}

function pathParam(name, description) {
  return { name, in: 'path', required: true, schema: id, description };
}

const P = {
  userId: pathParam('userId', 'User id'),
  clientHeader: { name: 'X-TripWeave-Client', in: 'header', required: true, schema: { type: 'string', enum: ['1'] }, description: 'CSRF guard: required on the routes that read the refresh cookie' }
};

const ERRORS = {
  400: 'Validation failed (details list each field)',
  401: 'Not logged in, or the access token expired (code TOKEN_EXPIRED: refresh and retry)',
  403: 'A member whose role does not allow this',
  404: 'Not found, or not a member of the trip (existence is not revealed)',
  409: 'Conflict with the current state',
  413: 'Upload too large',
  415: 'File type not allowed',
  429: 'Too many failed attempts (see Retry-After)'
};

// op(tag, summary, options): one operation with the usual responses.
function op(tag, summary, { auth = true, params = [], body, ok = 200, okSchema, errors = [], description } = {}) {
  const responses = {};
  responses[ok] = ok === 204 ? { description: 'Done (no content)' } : { description: 'OK', ...(okSchema ? json(okSchema) : {}) };
  const codes = new Set(errors);
  if (auth) codes.add(401);
  if (body) codes.add(400);
  for (const code of [...codes].sort()) responses[code] = { description: ERRORS[code], ...json(ref('Error')) };
  const operation = { tags: [tag], summary, parameters: params, responses };
  if (description) operation.description = description;
  if (!auth) operation.security = [];
  if (body) operation.requestBody = { required: true, ...json(body) };
  return operation;
}

function obj(properties, required = []) {
  return { type: 'object', properties, required };
}

const schemas = {
  Error: obj({ error: obj({ code: { type: 'string', example: 'FORBIDDEN' }, message: { type: 'string' }, details: {}, requestId: { type: 'string' } }, ['code', 'message']) }),
  User: obj({ id, name: { type: 'string' }, email: { type: 'string', format: 'email' }, avatarUrl: { type: 'string', nullable: true, example: '/api/users/6767a1f2c3d4e5f601234567/avatar?v=1766200000000' } }),
  Session: obj({ user: ref('User'), accessToken: { type: 'string', description: 'JWT, 15 minutes; send as Authorization: Bearer' }, expiresIn: { type: 'integer', example: 900 } }),
  UserResponse: obj({ user: ref('User') })
};

const avatarUpload = {
  required: true,
  content: { 'multipart/form-data': { schema: obj({ avatar: { type: 'string', format: 'binary', description: 'PNG, JPEG or WebP, at most 1 MB' } }, ['avatar']) } }
};

const paths = {
  '/': { get: op('Meta', 'API name and docs link', { auth: false, okSchema: obj({ name: { type: 'string' }, version: { type: 'string' }, docs: { type: 'string' } }) }) },

  '/auth/register': { post: op('Auth', 'Create an account', { auth: false, ok: 201, okSchema: ref('Session'), errors: [409], body: obj({ name: { type: 'string' }, email: { type: 'string' }, password: { type: 'string', minLength: 8 } }, ['name', 'email', 'password']), description: 'Sets the httpOnly refresh cookie (path /api/auth).' }) },
  '/auth/login': { post: op('Auth', 'Log in', { auth: false, okSchema: ref('Session'), errors: [429], body: obj({ email: { type: 'string' }, password: { type: 'string' } }, ['email', 'password']), description: '5 failures per IP and email lock that pair for 15 minutes.' }) },
  '/auth/refresh': { post: op('Auth', 'Get a new access token with the refresh cookie (rotates the cookie)', { auth: false, params: [P.clientHeader], okSchema: ref('Session'), errors: [403], description: 'A refresh token used twice revokes every token from that login (theft detection).' }) },
  '/auth/logout': { post: op('Auth', 'Log out (revokes the refresh cookie)', { auth: false, params: [P.clientHeader], ok: 204, errors: [403] }) },
  '/auth/logout-all': { post: op('Auth', 'Log out on every device', { params: [P.clientHeader], ok: 204, errors: [403] }) },

  '/me': {
    get: op('Profile', 'My profile', { okSchema: ref('UserResponse'), errors: [404] }),
    patch: op('Profile', 'Change my name', { okSchema: ref('UserResponse'), body: obj({ name: { type: 'string', minLength: 2, maxLength: 60 } }, ['name']), errors: [404] })
  },
  '/me/password': { post: op('Profile', 'Change my password (ends every other session)', { okSchema: ref('Session'), body: obj({ currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } }, ['currentPassword', 'newPassword']), errors: [404], description: 'A wrong current password is a 400 on the field currentPassword. Sets a new refresh cookie.' }) },
  '/me/avatar': {
    put: { ...op('Profile', 'Upload my avatar', { okSchema: ref('UserResponse'), errors: [400, 404, 413, 415], description: 'The file type is checked from its bytes, not its name.' }), requestBody: avatarUpload },
    delete: op('Profile', 'Remove my avatar', { okSchema: ref('UserResponse'), errors: [404] })
  },
  '/users/{userId}/avatar': {
    get: {
      ...op('Profile', 'A user\'s avatar (public: used in <img src>)', { auth: false, params: [P.userId], errors: [404] }),
      responses: { 200: { description: 'The picture, cached for a year (the URL changes with each new picture)', content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } }, 404: { description: 'No picture', ...json(ref('Error')) } }
    }
  }
};

export function buildOpenApiSpec() {
  return {
    openapi: '3.0.3',
    info: {
      title: 'TripWeave API',
      version: '1.0.0',
      description: 'REST API of TripWeave, a collaborative trip planner. Changes are made over REST; Socket.io (same server) broadcasts them to everyone in the trip after the database commit.\n\n'
        + '**Try it:** call `POST /auth/login` (demo logins in the README), copy `accessToken`, press **Authorize** and paste it. Tokens last 15 minutes.\n\n'
        + 'Errors always look like `{ "error": { "code", "message", "details?" } }`. Money is always an integer in minor units (paise, cents).'
    },
    servers: [{ url: `${config.appUrl}/api` }],
    tags: ['Auth', 'Profile', 'Meta'].map(function tag(name) { return { name }; }),
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas
    },
    security: [{ bearer: [] }],
    paths
  };
}

