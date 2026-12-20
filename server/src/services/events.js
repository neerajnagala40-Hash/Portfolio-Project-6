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
  // A rejected promise inside an EventEmitter listener would be an unhandled
  // rejection, so every async listener is wrapped: its failure is logged and
  // nothing else breaks (the user's request already succeeded).
  onAsync(event, name, listener) {
    this.on(event, function runListener(payload) {
      Promise.resolve()
        .then(function call() { return listener(payload); })
        .catch(function logFailure(error) {
          logger.error(`Listener "${name}" failed for ${event}`, { error: error.message, stack: error.stack });
        });
    });
  }
}

const appEvents = new AppEvents();
appEvents.setMaxListeners(50);
export default appEvents;
