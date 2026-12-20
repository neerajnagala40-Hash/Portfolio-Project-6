// Turns trip documents into what the API sends: the trip with its members
// (public profiles), my role and permissions, and its days with their
// places in order. One place for this shape, used by REST responses now and
// by socket events in Phase 5.
import { User } from '../models/user.js';
import { Day } from '../models/day.js';
import { Place } from '../models/place.js';
import { permissionsFor } from '../lib/permissions.js';
import { sortByPosition } from '../lib/positions.js';
import { fromMinutes } from '../lib/clock-times.js';

// A Mongoose document or a lean object → the API's plain shape (id, no _id/__v).
function plain(doc) {
  if (typeof doc.toJSON === 'function') return doc.toJSON();
  const { _id, __v, ...rest } = doc;
  return { ...rest, id: String(_id) };
}

// Places and days store minutes; people read "HH:MM".
export function presentPlace(place) {
  const json = plain(place);
  return {
    ...json,
    trip: String(json.trip),
    day: String(json.day),
    catalogPlace: json.catalogPlace ? String(json.catalogPlace) : null,
    createdBy: String(json.createdBy),
    openingHours: json.openingHours ? { open: fromMinutes(json.openingHours.open), close: fromMinutes(json.openingHours.close) } : null,
    fixedStart: json.fixedStartMinute === null || json.fixedStartMinute === undefined ? null : fromMinutes(json.fixedStartMinute),
    fixedStartMinute: undefined
  };
}

export function presentDay(day, places = []) {
  const json = plain(day);
  return {
    id: json.id,
    trip: String(json.trip),
    date: json.date,
    title: json.title,
    notes: json.notes,
    startTime: fromMinutes(json.startMinute),
    endTime: fromMinutes(json.endMinute),
    version: json.version,
    places: sortByPosition(places.map(presentPlace))
  };
}

export async function presentMembers(trip) {
  const users = await User.find({ _id: { $in: trip.members.map(function id(m) { return m.user; }) } });
  const byId = new Map(users.map(function entry(user) { return [String(user._id), user]; }));
  return trip.members
    .filter(function exists(member) { return byId.has(String(member.user)); })
    .map(function present(member) {
      return { user: byId.get(String(member.user)).toPublic(), role: member.role, joinedAt: member.joinedAt };
    });
}

// The trip header without days (lists, socket "trip.updated").
export function presentTripSummary(trip, myRole) {
  return {
    id: String(trip._id),
    title: trip.title,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    currency: trip.currency,
    budgetMinor: trip.budgetMinor,
    memberCount: trip.members.length,
    version: trip.version,
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
    ...(myRole ? { myRole, permissions: permissionsFor(myRole) } : {})
  };
}

// Everything the trip page needs, in three queries (trip is already loaded):
// members' users, days, places. Places are grouped by day with a Map, O(n).
export async function presentTripFull(trip, myRole) {
  const [members, days, places] = await Promise.all([
    presentMembers(trip),
    Day.find({ trip: trip._id }).sort({ date: 1 }).lean(),
    Place.find({ trip: trip._id }).lean()
  ]);
  const byDay = new Map();
  for (const place of places) {
    const key = String(place.day);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(place);
  }
  return {
    ...presentTripSummary(trip, myRole),
    members,
    days: days.map(function withPlaces(day) { return presentDay(day, byDay.get(String(day._id)) || []); })
  };
}
