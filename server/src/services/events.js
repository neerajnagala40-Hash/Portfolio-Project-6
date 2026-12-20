// The app's event bus (Node's core EventEmitter), adapted from Project 5.
// Controllers announce what happened *after* the database write (or the
// transaction) committed; listeners react: the activity log records it and
// Socket.io broadcasts it. Controllers don't know about sockets, and a new
// reaction (Phase 6 email) is one more listener, not a change everywhere.
import { EventEmitter } from 'node:events';
import logger from '../config/logger.js';

export const EVENTS = Object.freeze({
  // Every change inside a trip (see services/trip-events.js).
  TRIP_CHANGE: 'trip.change',
  // Someone joined, left, was removed or changed role.
  MEMBERS_CHANGED: 'trip.membersChanged',
  // The trip is gone (sent after the cascade transaction committed).
  TRIP_DELETED: 'trip.deleted',
  // An activity row was written (by the listener or inside a transaction).
  ACTIVITY_CREATED: 'activity.created'
});

class AppEvents extends EventEmitter {
  // Listener work still running (e.g. an activity row being written after
  // the response was sent). Shutdown waits for it before closing the
  // database, so a restart (PM2 reload on deploy) doesn't lose those writes.
  pending = new Set();

  // A rejected promise inside an EventEmitter listener would be an unhandled
  // rejection, so every async listener is wrapped: its failure is logged and
  // nothing else breaks (the user's request already succeeded).
  onAsync(event, name, listener) {
    const pending = this.pending;
    this.on(event, function runListener(payload) {
      const work = Promise.resolve()
        .then(function call() { return listener(payload); })
        .catch(function logFailure(error) {
          logger.error(`Listener "${name}" failed for ${event}`, { error: error.message, stack: error.stack });
        })
        .finally(function done() { pending.delete(work); });
      pending.add(work);
    });
  }

  // Resolves when every listener started so far has finished (or after
  // timeoutMs, so a stuck listener can't block shutdown).
  async drain(timeoutMs = 5000) {
    let timer;
    const timeout = new Promise(function wait(resolve) { timer = setTimeout(resolve, timeoutMs); });
    while (this.pending.size > 0) {
      const finished = await Promise.race([Promise.allSettled([...this.pending]).then(function all() { return true; }), timeout.then(function late() { return false; })]);
      if (!finished) break;
    }
    clearTimeout(timer);
  }
}

const appEvents = new AppEvents();
appEvents.setMaxListeners(50);
export default appEvents;
