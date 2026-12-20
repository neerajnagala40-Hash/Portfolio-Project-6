// Runs the pure algorithms on a day loaded from the database: the route
// optimiser (and applying its order) and the scheduler.
import { Place } from '../models/place.js';
import { optimizeRoute } from '../lib/route-optimizer.js';
import { scheduleDay } from '../lib/scheduler.js';
import { haversineMeters, travelMinutes } from '../lib/geo.js';
import { sortByPosition, STEP } from '../lib/positions.js';
import { fromMinutes } from '../lib/clock-times.js';

// Without coordinates there is nothing to measure; 15 minutes is a modest
// guess, and the response says which places had no location.
const UNKNOWN_TRAVEL_MINUTES = 15;

export async function loadDayPlaces(dayId) {
  const places = await Place.find({ day: dayId }).lean();
  return sortByPosition(places.map(function withId(p) { return { ...p, id: String(p._id) }; }));
}

export function proposeRoute(places, { startPlaceId = null, endPlaceId = null } = {}) {
  const result = optimizeRoute(places, { startId: startPlaceId, endId: endPlaceId });
  const located = places.filter(function hasLocation(p) { return p.location; });
  const unchanged = result.order.every(function same(id, i) { return id === located[i].id; });
  return {
    order: result.order,
    unplaced: result.unplaced,
    distanceMeters: Math.round(result.distanceMeters),
    originalDistanceMeters: Math.round(result.originalDistanceMeters),
    savedMeters: Math.round(result.originalDistanceMeters - result.distanceMeters),
    legsMeters: result.legsMeters.map(Math.round),
    method: result.method,
    changed: !unchanged
  };
}

// The new order for every place of the day: the optimised ones first, then
// those without coordinates in their current relative order. One bulkWrite
// renumbers the day (STEP apart), bumping each place's version.
export async function applyRoute(places, proposal) {
  const order = [...proposal.order, ...proposal.unplaced];
  const positions = order.map(function spaced(id, i) { return { id, position: (i + 1) * STEP }; });
  await Place.bulkWrite(positions.map(function update(entry) {
    return { updateOne: { filter: { _id: entry.id }, update: { $set: { position: entry.position }, $inc: { version: 1 } } } };
  }));
  return positions;
}

function travelBetween(a, b) {
  if (!a || !b) return 0;
  if (!a.location || !b.location) return UNKNOWN_TRAVEL_MINUTES;
  return travelMinutes(haversineMeters(a.location, b.location));
}

export function planSchedule(day, places) {
  const result = scheduleDay({
    places: places.map(function forScheduler(p) {
      return { ...p, fixedStartMinute: p.fixedStartMinute ?? null, openingHours: p.openingHours || null };
    }),
    dayStart: day.startMinute,
    dayEnd: day.endMinute,
    travel: travelBetween
  });
  const names = new Map(places.map(function entry(p) { return [p.id, p.name]; }));
  return {
    dayStart: fromMinutes(day.startMinute),
    dayEnd: fromMinutes(day.endMinute),
    items: result.items.map(function present(item) {
      return { placeId: item.placeId, name: names.get(item.placeId), start: fromMinutes(item.start), end: fromMinutes(item.end), travelMinutes: item.travelMinutes, fixed: item.fixed };
    }),
    unscheduled: result.unscheduled.map(function present(u) { return { ...u, name: names.get(u.placeId) }; }),
    totals: result.totals
  };
}
