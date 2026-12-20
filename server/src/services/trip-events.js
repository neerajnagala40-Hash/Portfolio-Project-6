// One helper for every change inside a trip (P5's board-events, adapted).
// "Write, then announce": controllers call announce() only after the write
// or transaction committed, so nobody is ever told about a change that
// didn't happen (B3, B10).
import appEvents, { EVENTS } from './events.js';

// type: 'place.created', 'place.moved', 'day.updated', 'route.applied'…
// payload: the full updated object(s) with their versions, so a client
//   replaces instead of merging, and ignores anything older than it holds.
// activity: { summary, data? } for a log line, or null (e.g. a rename of a
//   day's notes is logged, a position renumbering isn't).
export function announce(req, type, { payload, activity = null, tripId = req.access.trip._id }) {
  appEvents.emit(EVENTS.TRIP_CHANGE, {
    type,
    tripId: String(tripId),
    actor: { id: req.user.id, name: req.user.name },
    // The sender's socket id (header from the client): its own tab already
    // has the HTTP answer, so the broadcast skips it.
    originSocketId: req.get('x-socket-id') || null,
    payload,
    activity,
    at: new Date().toISOString()
  });
}
