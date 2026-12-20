// Permission middleware: access(resource, action). B9.
//  1. loads the resource named in the URL (trip, day, place…)
//  2. loads its trip and builds the role Map (userId → role)
//  3. looks up the caller's role: not a member → 404, so a trip's existence
//     is not revealed to strangers; a member without the right → 403
// Controllers then find everything on req.access and never re-check roles.
import { Trip } from '../models/trip.js';
import { Day } from '../models/day.js';
import { Place } from '../models/place.js';
import { Expense } from '../models/expense.js';
import { Settlement } from '../models/settlement.js';
import { buildRoleMap, can } from '../lib/permissions.js';
import { ForbiddenError, NotFoundError } from '../errors/app-error.js';

function loaderFor(Model, param) {
  return async function loadResource(req) {
    const doc = await Model.findById(req.params[param]);
    return doc ? { tripId: doc.trip, doc } : null;
  };
}

// resource name → function(req) resolving to { tripId, doc } or null.
const loaders = new Map([
  ['trip', async function loadTripParam(req) { return { tripId: req.params.tripId, doc: null }; }],
  ['day', loaderFor(Day, 'dayId')],
  ['place', loaderFor(Place, 'placeId')],
  ['expense', loaderFor(Expense, 'expenseId')],
  ['settlement', loaderFor(Settlement, 'settlementId')]
]);

// Later phases (expenses, invites) add their own loaders.
export function registerLoader(resource, loader) {
  loaders.set(resource, loader);
}

const FORBIDDEN_MESSAGES = {
  viewer: 'Viewers can look but not change anything in this trip',
  editor: 'Only the trip owner can do that'
};

export function access(resource, action) {
  return async function checkAccess(req, res, next) {
    const load = loaders.get(resource);
    if (!load) throw new Error(`No access loader for "${resource}"`);
    const found = await load(req);
    if (!found) throw new NotFoundError();
    const trip = await Trip.findById(found.tripId);
    if (!trip) throw new NotFoundError();

    const roles = buildRoleMap(trip.members);
    const role = roles.get(req.user.id);
    if (!role) throw new NotFoundError();
    if (!can(role, action)) throw new ForbiddenError(FORBIDDEN_MESSAGES[role]);

    // The resource first: for resource 'trip' (doc null) the loaded trip
    // must win, not be overwritten.
    req.access = { [resource]: found.doc, trip, roles, role };
    next();
  };
}
