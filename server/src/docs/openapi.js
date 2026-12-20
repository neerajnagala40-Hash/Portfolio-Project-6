// The OpenAPI 3 spec for Swagger UI, written by hand (swagger-jsdoc isn't a
// course tool). A test compares it with the routes Express really has, so a
// new route without docs (or docs for a removed route) fails the build.
import config from '../config/index.js';
import { ROLES, ACTIONS } from '../lib/permissions.js';
import { CURRENCY_CODES } from '../lib/money.js';
import { CATEGORIES, PRIORITIES, LIMITS } from '../lib/place-fields.js';

const id = { type: 'string', pattern: '^[a-f0-9]{24}$', example: '6767a1f2c3d4e5f601234567' };
const date = { type: 'string', format: 'date-time' };
const dateOnly = { type: 'string', format: 'date', example: '2027-04-14', description: 'A calendar date in the destination' };
const clock = { type: 'string', pattern: '^\\d{2}:\\d{2}$', example: '09:30' };
const minor = { type: 'integer', minimum: 0, description: 'Integer minor units (paise, cents; yen have none)', example: 150000 };
const index = { type: 'integer', minimum: 0, description: 'Where to put it among the day\'s places (0 = first)' };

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
  tripId: pathParam('tripId', 'Trip id'),
  dayId: pathParam('dayId', 'Day id'),
  placeId: pathParam('placeId', 'Place id'),
  catalogPlaceId: pathParam('catalogPlaceId', 'Catalogue entry id'),
  inviteId: pathParam('inviteId', 'Invite id'),
  expenseId: pathParam('expenseId', 'Expense id'),
  settlementId: pathParam('settlementId', 'Settlement id'),
  memberId: pathParam('userId', 'The member\'s user id'),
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
  UserResponse: obj({ user: ref('User') }),
  Member: obj({ user: ref('User'), role: { type: 'string', enum: ROLES }, joinedAt: date }),
  TripSummary: obj({
    id, title: { type: 'string' }, destination: { type: 'string' }, startDate: dateOnly, endDate: dateOnly,
    currency: { type: 'string', enum: CURRENCY_CODES }, budgetMinor: minor, memberCount: { type: 'integer' }, version: { type: 'integer' },
    myRole: { type: 'string', enum: ROLES }, permissions: { type: 'array', items: { type: 'string', enum: ACTIONS } }, createdAt: date, updatedAt: date
  }),
  Trip: { allOf: [ref('TripSummary'), obj({ members: { type: 'array', items: ref('Member') }, days: { type: 'array', items: ref('Day') } })] },
  Day: obj({ id, trip: id, date: dateOnly, title: { type: 'string' }, notes: { type: 'string' }, startTime: clock, endTime: clock, version: { type: 'integer' }, places: { type: 'array', items: ref('Place') } }),
  Location: obj({ lat: { type: 'number', minimum: -90, maximum: 90 }, lng: { type: 'number', minimum: -180, maximum: 180 } }, ['lat', 'lng']),
  Hours: obj({ open: clock, close: clock }, ['open', 'close']),
  PlaceFields: obj({
    name: { type: 'string', maxLength: LIMITS.nameLength }, category: { type: 'string', enum: CATEGORIES },
    location: { ...ref('Location'), nullable: true }, durationMinutes: { type: 'integer', minimum: LIMITS.minDuration, maximum: LIMITS.maxDuration },
    costMinor: minor, openingHours: { ...ref('Hours'), nullable: true, description: 'null = always open. A close before open means past midnight' },
    priority: { type: 'integer', enum: PRIORITIES, description: '1 must see, 2 would like to, 3 if there is time' },
    fixedStart: { ...clock, nullable: true, description: 'A booked time the scheduler must keep' }, notes: { type: 'string', maxLength: LIMITS.notesLength }
  }),
  Place: { allOf: [ref('PlaceFields'), obj({ id, trip: id, day: id, position: { type: 'number' }, catalogPlace: { ...id, nullable: true }, createdBy: id, version: { type: 'integer' }, createdAt: date, updatedAt: date })] },
  Reordered: { type: 'array', nullable: true, items: obj({ id, position: { type: 'number' } }), description: 'Set when the whole day was renumbered: every place\'s new position' },
  CatalogPlace: obj({ id, name: { type: 'string' }, city: { type: 'string' }, country: { type: 'string' }, category: { type: 'string', enum: CATEGORIES }, location: ref('Location'), durationMinutes: { type: 'integer' }, openingHours: { ...ref('Hours'), nullable: true }, costMinor: minor, currency: { type: 'string', enum: CURRENCY_CODES } }),
  Route: obj({
    order: { type: 'array', items: id, description: 'Places with coordinates, in the suggested order' },
    unplaced: { type: 'array', items: id, description: 'Places without coordinates (kept at the end)' },
    distanceMeters: { type: 'integer' }, originalDistanceMeters: { type: 'integer' }, savedMeters: { type: 'integer' },
    legsMeters: { type: 'array', items: { type: 'integer' } }, method: { type: 'string', example: 'nearest neighbour + 2-opt/Or-opt' }, changed: { type: 'boolean' }
  }),
  Schedule: obj({
    dayStart: clock, dayEnd: clock,
    items: { type: 'array', items: obj({ placeId: id, name: { type: 'string' }, start: clock, end: clock, travelMinutes: { type: 'integer' }, fixed: { type: 'boolean' } }) },
    unscheduled: { type: 'array', items: obj({ placeId: id, name: { type: 'string' }, reason: { type: 'string', enum: ['closed', 'no-time', 'fixed-conflict', 'made-room'] } }) },
    totals: obj({ visitMinutes: { type: 'integer' }, travelMinutes: { type: 'integer' }, freeMinutes: { type: 'integer' } })
  }),
  Invite: obj({
    id, email: { type: 'string', format: 'email' }, role: { type: 'string', enum: ['owner', 'editor', 'viewer'] }, expiresAt: date, createdAt: date,
    trip: obj({ id, title: { type: 'string' }, destination: { type: 'string' }, startDate: dateOnly, endDate: dateOnly }),
    invitedBy: obj({ id, name: { type: 'string' } })
  }),
  Expense: obj({
    id, trip: id, description: { type: 'string', example: 'Dinner at Trastevere' }, amountMinor: minor,
    category: { type: 'string', enum: ['food', 'transport', 'lodging', 'activities', 'shopping', 'other'] }, date: dateOnly, paidBy: id,
    splitMode: { type: 'string', enum: ['equal', 'shares', 'exact'] },
    shares: { type: 'array', items: obj({ user: id, amountMinor: minor, weight: { type: 'integer', nullable: true }, requestedMinor: { ...minor, nullable: true } }) },
    version: { type: 'integer' }, createdBy: id, createdAt: date, updatedAt: date
  }),
  ExpenseInput: obj({
    description: { type: 'string', maxLength: 100 }, amountMinor: { ...minor, minimum: 1 }, category: { type: 'string', enum: ['food', 'transport', 'lodging', 'activities', 'shopping', 'other'] }, date: dateOnly, paidBy: id,
    split: obj({ mode: { type: 'string', enum: ['equal', 'shares', 'exact'] }, participants: { type: 'array', items: obj({ user: id, weight: { type: 'integer', minimum: 0, maximum: 100 }, amountMinor: minor }, ['user']) } }, ['mode', 'participants'])
  }),
  Balances: obj({
    balances: { type: 'array', items: obj({ user: obj({ id, name: { type: 'string' } }), isMember: { type: 'boolean' }, netMinor: { type: 'integer', description: '> 0 the group owes them; < 0 they owe' }, paidMinor: minor, shareMinor: minor }) },
    suggestions: { type: 'array', items: obj({ from: obj({ id, name: { type: 'string' } }), to: obj({ id, name: { type: 'string' } }), amountMinor: minor }), description: 'At most n − 1 payments (two max-heaps); not always the minimum' }
  }),
  Settlement: obj({ id, trip: id, from: id, to: id, amountMinor: minor, note: { type: 'string' }, createdBy: id, createdAt: date }),
  Activity: obj({ id, trip: id, actor: id, actorName: { type: 'string' }, type: { type: 'string', example: 'place.moved' }, summary: { type: 'string', example: 'Eli moved Louvre Museum to 2027-04-15' }, data: { type: 'object' }, createdAt: date }),
  PageMeta: obj({ page: { type: 'integer' }, limit: { type: 'integer' }, total: { type: 'integer' }, pages: { type: 'integer' } })
};

const tripBody = obj({
  title: { type: 'string', minLength: 2, maxLength: 80 }, destination: { type: 'string', minLength: 2, maxLength: 80 },
  startDate: dateOnly, endDate: dateOnly, currency: { type: 'string', enum: CURRENCY_CODES }, budgetMinor: minor
}, ['title', 'destination', 'startDate', 'endDate', 'currency']);

const TOKEN = obj({ token: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$', description: 'From the link\'s #token=… fragment' } }, ['token']);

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
  '/trips': {
    get: op('Trips', 'My trips (with my role)', { okSchema: obj({ trips: { type: 'array', items: ref('TripSummary') } }) }),
    post: op('Trips', 'Create a trip (you become its owner); one day per date is created with it', { ok: 201, okSchema: obj({ trip: ref('Trip') }), body: tripBody, errors: [409], description: 'At most 30 days. Trip and days are written in one transaction.' })
  },
  '/trips/{tripId}': {
    get: op('Trips', 'A trip with members, days and places', { params: [P.tripId], okSchema: obj({ trip: ref('Trip') }), errors: [404] }),
    patch: op('Trips', 'Edit a trip (owner, editor)', { params: [P.tripId], okSchema: obj({ trip: ref('Trip') }), body: { ...tripBody, required: [] }, errors: [403, 404, 409], description: 'New dates add empty days and remove days outside the range; a removed day that still has places is a 409 listing those dates.' }),
    delete: op('Trips', 'Delete a trip with everything in it (owner)', { params: [P.tripId], ok: 204, errors: [403, 404], description: 'One transaction: all or nothing.' })
  },
  '/days/{dayId}': { patch: op('Itinerary', 'Edit a day\'s title, notes and time window', { params: [P.dayId], okSchema: obj({ day: ref('Day') }), body: obj({ title: { type: 'string' }, notes: { type: 'string' }, startTime: clock, endTime: clock }), errors: [403, 404] }) },
  '/days/{dayId}/route': {
    get: op('Planning', 'Preview the shortest order for a day (nothing is saved)', { params: [P.dayId, { name: 'startPlaceId', in: 'query', schema: id }, { name: 'endPlaceId', in: 'query', schema: id }], okSchema: obj({ route: ref('Route') }), errors: [404], description: 'Sparse k-nearest graph + Prim MST (connected), Dijkstra from every place, then nearest neighbour / MST tour / your order, each improved with 2-opt and Or-opt. Never longer than your order. The first place stays first unless startPlaceId is given.' }),
    post: op('Planning', 'Apply the shortest order (owner, editor)', { params: [P.dayId], body: obj({ startPlaceId: id, endPlaceId: id }), okSchema: obj({ route: ref('Route'), positions: { ...ref('Reordered') } }), errors: [403, 404], description: 'The order is computed again on the server; the client cannot send one.' })
  },
  '/days/{dayId}/schedule': { get: op('Planning', 'Fit the day into time slots by priority and opening hours', { params: [P.dayId], okSchema: obj({ schedule: ref('Schedule') }), errors: [404], description: 'Bookings first, then a min-heap by (earliest feasible start, priority, closing time); must-sees may push out optional places (made-room).' }) },
  '/days/{dayId}/places': { post: op('Itinerary', 'Add a place to a day (typed in, or from the catalogue)', { params: [P.dayId], ok: 201, okSchema: obj({ place: ref('Place'), reordered: ref('Reordered') }), body: { allOf: [ref('PlaceFields'), obj({ catalogPlaceId: id, index })] }, errors: [403, 404, 409], description: `Name is required unless catalogPlaceId is given (its fields are copied, and anything sent overrides them). At most ${LIMITS.placesPerDay} places a day.` }) },
  '/places/{placeId}': {
    patch: op('Itinerary', 'Edit a place', { params: [P.placeId], okSchema: obj({ place: ref('Place') }), body: { allOf: [ref('PlaceFields'), obj({ version: { type: 'integer', description: 'Optional: refuse (409) if the place changed since this version' } })] }, errors: [403, 404, 409], description: 'A 409 carries details.current: the latest place.' }),
    delete: op('Itinerary', 'Remove a place', { params: [P.placeId], ok: 204, errors: [403, 404] })
  },
  '/places/{placeId}/move': { post: op('Itinerary', 'Move a place within its day or to another day of the trip', { params: [P.placeId], okSchema: obj({ place: ref('Place'), from: id, reordered: ref('Reordered') }), body: obj({ dayId: id, index }, ['index']), errors: [403, 404, 409], description: 'Usually writes one document (fractional position).' }) },
  '/catalog/cities': { get: op('Catalogue', 'Cities in the places dataset', { okSchema: obj({ cities: { type: 'array', items: obj({ city: { type: 'string' }, country: { type: 'string' }, places: { type: 'integer' }, center: ref('Location') }) } }) }) },
  '/catalog/search': { get: op('Catalogue', 'Search places by name prefix, word or category', { params: [{ name: 'q', in: 'query', required: true, schema: { type: 'string', maxLength: 100 } }, { name: 'city', in: 'query', schema: { type: 'string' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } }], okSchema: obj({ places: { type: 'array', items: { allOf: [ref('CatalogPlace'), obj({ score: { type: 'integer', description: '3 name prefix, 2 word prefix, 1 category' } })] } }, meta: obj({ query: { type: 'string' }, count: { type: 'integer' }, searchedPlaces: { type: 'integer' }, microseconds: { type: 'integer' } }) }), errors: [400], description: 'In-memory index: Map(token → ids) + binary search over sorted tokens and names. Accents and case are ignored.' }) },
  '/catalog/places': { get: op('Catalogue', 'Browse the places dataset', { params: [{ name: 'city', in: 'query', schema: { type: 'string' } }, { name: 'category', in: 'query', schema: { type: 'string', enum: CATEGORIES } }, { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 50 } }], okSchema: obj({ places: { type: 'array', items: ref('CatalogPlace') }, meta: ref('PageMeta') }), errors: [400] }) },
  '/catalog/places/{catalogPlaceId}': { get: op('Catalogue', 'One catalogue entry', { params: [P.catalogPlaceId], okSchema: obj({ place: ref('CatalogPlace') }), errors: [404] }) },
  '/trips/{tripId}/invites': {
    get: op('Members', 'Pending invites of a trip (owner)', { params: [P.tripId], okSchema: obj({ invites: { type: 'array', items: ref('Invite') } }), errors: [403, 404] }),
    post: op('Members', 'Invite someone by email (owner)', { params: [P.tripId], ok: 201, body: obj({ email: { type: 'string', format: 'email' }, role: { type: 'string', enum: ['owner', 'editor', 'viewer'] } }, ['email', 'role']), okSchema: obj({ invite: ref('Invite'), inviteUrl: { type: 'string' }, emailed: { type: 'boolean', description: 'false for demo addresses (never emailed)' } }), errors: [400, 403, 404, 409], description: 'Valid 7 days. Re-inviting the same address replaces the old link. The token is stored hashed.' })
  },
  '/trips/{tripId}/invites/{inviteId}': { delete: op('Members', 'Revoke an invite (owner)', { params: [P.tripId, P.inviteId], ok: 204, errors: [403, 404] }) },
  '/me/invites': { get: op('Members', 'Invites waiting for my email address', { okSchema: obj({ invites: { type: 'array', items: ref('Invite') } }) }) },
  '/invites/preview': { post: op('Members', 'What an invitation link is for (public)', { auth: false, body: TOKEN, okSchema: obj({ invite: ref('Invite'), accountExists: { type: 'boolean' } }), errors: [400, 404] }) },
  '/invites/accept': { post: op('Members', 'Accept an invitation link', { body: TOKEN, okSchema: obj({ trip: obj({ id, title: { type: 'string' } }), role: { type: 'string' } }), errors: [400, 403, 404, 409], description: 'One transaction: add the member + delete the invite + log the activity. Only the invited address can accept. Accepting twice adds the member once.' }) },
  '/invites/{inviteId}/accept': { post: op('Members', 'Accept an invite from my list', { params: [P.inviteId], okSchema: obj({ trip: obj({ id, title: { type: 'string' } }), role: { type: 'string' } }), errors: [404, 409] }) },
  '/invites/{inviteId}': { delete: op('Members', 'Decline an invite from my list', { params: [P.inviteId], ok: 204, errors: [404] }) },
  '/trips/{tripId}/members/{userId}': {
    patch: op('Members', 'Change a member\'s role (owner)', { params: [P.tripId, P.memberId], body: obj({ role: { type: 'string', enum: ['owner', 'editor', 'viewer'] } }, ['role']), okSchema: obj({ member: obj({ userId: id, role: { type: 'string' } }) }), errors: [400, 403, 404, 409], description: 'The last owner can\'t be demoted (409); the check is part of the atomic update.' }),
    delete: op('Members', 'Leave (yourself) or remove someone (owner)', { params: [P.tripId, P.memberId], ok: 204, errors: [403, 404, 409], description: 'Their open tabs are taken out of the trip\'s live room at once.' })
  },
  '/trips/{tripId}/activity': { get: op('Members', 'The trip\'s activity log, newest first', { params: [P.tripId, { name: 'before', in: 'query', schema: id, description: 'Cursor: nextBefore of the previous page' }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } }], okSchema: obj({ activity: { type: 'array', items: ref('Activity') }, nextBefore: { ...id, nullable: true } }), errors: [404] }) },
  '/trips/{tripId}/expenses': {
    get: op('Money', 'Expenses of a trip, with totals by category', { params: [P.tripId, { name: 'category', in: 'query', schema: { type: 'string' } }], okSchema: obj({ expenses: { type: 'array', items: ref('Expense') }, summary: obj({ totalMinor: minor, budgetMinor: minor, byCategory: { type: 'array', items: obj({ category: { type: 'string' }, totalMinor: minor, count: { type: 'integer' } }) } }) }), errors: [404] }),
    post: op('Money', 'Record an expense (owner, editor)', { params: [P.tripId], ok: 201, body: { allOf: [ref('ExpenseInput')], required: ['description', 'amountMinor', 'date', 'paidBy', 'split'] }, okSchema: { allOf: [obj({ expense: ref('Expense') }), ref('Balances')] }, errors: [400, 403, 404, 409], description: 'One transaction: the expense, every affected balance row and the activity line. Equal and shares splits give the leftover minor units to the first members (in member order), so shares always sum to the total.' })
  },
  '/expenses/{expenseId}': {
    patch: op('Money', 'Edit an expense (owner, editor)', { params: [P.expenseId], body: { allOf: [ref('ExpenseInput'), obj({ version: { type: 'integer' } })] }, okSchema: { allOf: [obj({ expense: ref('Expense') }), ref('Balances')] }, errors: [400, 403, 404, 409], description: 'Undoes the old effect on balances and applies the new one in the same transaction. With version: 409 + details.current if someone saved first.' }),
    delete: op('Money', 'Delete an expense (owner, editor)', { params: [P.expenseId], okSchema: ref('Balances'), errors: [403, 404] })
  },
  '/trips/{tripId}/balances': { get: op('Money', 'Who owes whom, and suggested payments', { params: [P.tripId], okSchema: { allOf: [ref('Balances'), obj({ settlements: { type: 'array', items: ref('Settlement') } })] }, errors: [404] }) },
  '/trips/{tripId}/settlements': { post: op('Money', 'Record a payment between two members (owner, editor)', { params: [P.tripId], ok: 201, body: obj({ from: id, to: id, amountMinor: { ...minor, minimum: 1 }, note: { type: 'string', maxLength: 200 } }, ['from', 'to', 'amountMinor']), okSchema: { allOf: [obj({ settlement: ref('Settlement') }), ref('Balances')] }, errors: [400, 403, 404], description: 'Recorded, not sent: no money moves. One transaction with the two balance rows.' }) },
  '/settlements/{settlementId}': { delete: op('Money', 'Remove a recorded payment (owner, editor)', { params: [P.settlementId], okSchema: ref('Balances'), errors: [403, 404] }) },
  '/trips/{tripId}/share': {
    get: op('Members', 'Is the public link on? (owner)', { params: [P.tripId], okSchema: obj({ share: obj({ enabled: { type: 'boolean' }, createdAt: { ...date, nullable: true } }) }), errors: [403, 404] }),
    post: op('Members', 'Create a new public read-only link (owner)', { params: [P.tripId], ok: 201, okSchema: obj({ share: obj({ enabled: { type: 'boolean' }, createdAt: date, url: { type: 'string' } }) }), errors: [403, 404], description: 'Any older link stops working. The token is stored hashed, so the link is shown only now.' }),
    delete: op('Members', 'Turn the public link off (owner)', { params: [P.tripId], ok: 204, errors: [403, 404] })
  },
  '/share/view': { post: op('Members', 'The itinerary behind a public link (public)', { auth: false, body: TOKEN, okSchema: obj({ trip: obj({ title: { type: 'string' }, destination: { type: 'string' }, startDate: dateOnly, endDate: dateOnly, currency: { type: 'string' }, memberCount: { type: 'integer' }, days: { type: 'array', items: ref('Day') } }) }), errors: [400, 404], description: 'No expenses, balances, names or email addresses. Sent with X-Robots-Tag: noindex.' }) },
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
        + '**Live updates:** connect Socket.io with `auth: { token }`, emit `trip:join` `{ tripId }` (ack `{ ok, users }`), then listen for `trip:event`, `activity:created`, `presence`, `trip:members`, `trip:deleted`. Emit `presence:day` `{ tripId, dayId }` to show which day you are looking at.\n\n'
        + 'Errors always look like `{ "error": { "code", "message", "details?" } }`. Money is always an integer in minor units (paise, cents).'
    },
    servers: [{ url: `${config.appUrl}/api` }],
    tags: ['Auth', 'Profile', 'Trips', 'Itinerary', 'Planning', 'Members', 'Money', 'Catalogue', 'Meta'].map(function tag(name) { return { name }; }),
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas
    },
    security: [{ bearer: [] }],
    paths
  };
}

