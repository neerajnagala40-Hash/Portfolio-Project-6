// The public read-only link (B11). The owner creates it, regenerates it
// (the old link stops working) or turns it off. Anyone with the link sees
// the itinerary: no expenses, no balances, no email addresses, no names.
//
// The token travels in the URL fragment (/share#token=…) and then in a POST
// body, never in a path: fragments aren't sent to servers, and bodies
// aren't logged, so the link can't leak through Render's or our logs (the
// same reason as invite links).
import { Trip } from '../models/trip.js';
import { Day } from '../models/day.js';
import { Place } from '../models/place.js';
import config from '../config/index.js';
import { createToken, hashToken } from '../lib/secure-token.js';
import { presentDay } from '../services/trip-view.js';
import { announce } from '../services/trip-events.js';
import { validData } from '../validators/common.js';
import { NotFoundError } from '../errors/app-error.js';

function shareUrl(token) {
  return `${config.clientUrl}/share#token=${token}`;
}

export async function get(req, res) {
  const { share } = req.access.trip;
  // The link itself can't be shown again (only its hash is stored).
  res.json({ share: { enabled: Boolean(share && share.tokenHash), createdAt: share ? share.createdAt : null } });
}

export async function create(req, res) {
  const { trip } = req.access;
  const token = createToken();
  const createdAt = new Date();
  await Trip.updateOne({ _id: trip._id }, { $set: { share: { tokenHash: hashToken(token), createdAt } } });
  announce(req, 'share.changed', { payload: { enabled: true }, activity: { summary: `${req.user.name} created a new public link (any older link stopped working)` } });
  res.status(201).json({ share: { enabled: true, createdAt, url: shareUrl(token) } });
}

export async function revoke(req, res) {
  const { trip } = req.access;
  await Trip.updateOne({ _id: trip._id }, { $set: { share: { tokenHash: null, createdAt: null } } });
  announce(req, 'share.changed', { payload: { enabled: false }, activity: { summary: `${req.user.name} turned off the public link` } });
  res.status(204).end();
}

// Public. Knowing the token is the permission.
export async function view(req, res) {
  const { token } = validData(req);
  const trip = await Trip.findOne({ 'share.tokenHash': hashToken(token) });
  if (!trip) throw new NotFoundError('This link was turned off or replaced by a newer one');
  const [days, places] = await Promise.all([
    Day.find({ trip: trip._id }).sort({ date: 1 }).lean(),
    Place.find({ trip: trip._id }).lean()
  ]);
  const byDay = new Map();
  for (const place of places) {
    const key = String(place.day);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(place);
  }
  // Search engines must not index shared trips (also <meta> on the page).
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.json({
    trip: {
      title: trip.title,
      destination: trip.destination,
      startDate: trip.startDate,
      endDate: trip.endDate,
      currency: trip.currency,
      memberCount: trip.members.length,
      days: days.map(function day(d) {
        const presented = presentDay(d, byDay.get(String(d._id)) || []);
        // Only what a visitor needs: no ids of the people who added things.
        return {
          ...presented,
          places: presented.places.map(function strip(p) {
            const { createdBy, catalogPlace, trip: tripId, ...rest } = p;
            return rest;
          })
        };
      })
    }
  });
}
