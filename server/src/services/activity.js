// The activity log. Ordinary changes: a listener turns every trip change
// that carries an `activity` line into a row, then announces it so the
// trip's socket room shows it live. Transactional changes (accepting an
// invite) call writeActivity() with the session themselves and announce the
// row after the commit.
import { Activity } from '../models/activity.js';
import appEvents, { EVENTS } from './events.js';

export async function writeActivity({ tripId, actor, type, summary, data = {} }, session = null) {
  const [row] = await Activity.create([{
    trip: tripId,
    actor: actor.id,
    actorName: actor.name,
    type,
    summary: summary.slice(0, 500),
    data
  }], { session });
  return row;
}

export function announceActivity(tripId, row) {
  appEvents.emit(EVENTS.ACTIVITY_CREATED, { tripId: String(tripId), activity: row.toJSON() });
}

export async function recordActivity(change) {
  if (!change.activity) return null;
  const row = await writeActivity({ tripId: change.tripId, actor: change.actor, type: change.type, summary: change.activity.summary, data: change.activity.data });
  announceActivity(change.tripId, row);
  return row;
}

let registered = false;

export function registerActivityListener() {
  if (registered) return;
  registered = true;
  appEvents.onAsync(EVENTS.TRIP_CHANGE, 'activity log', recordActivity);
}
