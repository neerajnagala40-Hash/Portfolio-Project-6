// The algorithms over HTTP: route preview / apply, day schedule, search.
import { validData } from '../validators/common.js';
import { loadDayPlaces, proposeRoute, applyRoute, planSchedule } from '../services/day-planning.js';
import { getSearchIndex } from '../services/search-index.js';
import { announce } from '../services/trip-events.js';
import { formatDistance } from '../lib/geo.js';
import { presentCatalogPlace } from './catalog-controller.js';
import { NotFoundError } from '../errors/app-error.js';

function checkEnds(places, { startPlaceId, endPlaceId }) {
  const ids = new Set(places.map(function id(p) { return p.id; }));
  if (startPlaceId && !ids.has(startPlaceId)) throw new NotFoundError('The start place is not on this day');
  if (endPlaceId && !ids.has(endPlaceId)) throw new NotFoundError('The end place is not on this day');
}

// Anyone in the trip may preview; nothing is saved.
export async function previewRoute(req, res) {
  const options = validData(req, ['query']);
  const places = await loadDayPlaces(req.access.day._id);
  checkEnds(places, options);
  res.json({ route: proposeRoute(places, options) });
}

// Editors apply it. The order is computed again here, never taken from the
// client: the server is the source of truth (and can't be fed a bad order).
export async function applyOptimisedRoute(req, res) {
  const options = validData(req);
  const places = await loadDayPlaces(req.access.day._id);
  checkEnds(places, options);
  const route = proposeRoute(places, options);
  const positions = route.changed ? await applyRoute(places, route) : null;
  if (positions) {
    const { day } = req.access;
    announce(req, 'route.applied', {
      payload: { dayId: String(day._id), positions },
      activity: { summary: `${req.user.name} optimised the route for ${day.date}: ${formatDistance(route.distanceMeters)} instead of ${formatDistance(route.originalDistanceMeters)}`, data: { dayId: String(day._id) } }
    });
  }
  res.json({ route, positions });
}

export async function schedule(req, res) {
  const places = await loadDayPlaces(req.access.day._id);
  res.json({ schedule: planSchedule(req.access.day, places) });
}

export async function search(req, res) {
  const { q, city, limit = 20 } = validData(req, ['query']);
  const started = process.hrtime.bigint();
  const index = await getSearchIndex();
  const results = index.search(q, { city, limit });
  const micros = Number(process.hrtime.bigint() - started) / 1000;
  res.json({
    places: results.map(function present(r) { return { ...presentCatalogPlace({ ...r, _id: r.id }), score: r.score }; }),
    meta: { query: q, count: results.length, searchedPlaces: index.size, microseconds: Math.round(micros) }
  });
}
