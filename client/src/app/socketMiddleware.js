// Redux middleware that owns the Socket.io connection (P5 pattern, adapted).
// Components never touch the socket: they dispatch ordinary actions
// (fetchTrip, tripClosed, dayFocused, logout…) and this middleware reacts;
// server messages come back as ordinary actions (tripEventReceived…).
import { createAction } from '@reduxjs/toolkit';
import { io } from 'socket.io-client';
import { refreshSession, setSocketIdSource } from '../api/http.js';
import { login, register, restoreSession, logout, logoutEverywhere, sessionExpired, sessionRefreshed, changePassword } from '../features/auth/authSlice.js';
import { fetchTrip, tripClosed, tripEventReceived, tripAccessLost } from '../features/itinerary/itinerarySlice.js';
import { fetchTrips } from '../features/trips/tripsSlice.js';
import { connectionChanged, presenceUpdated, activityReceived, fetchMyInvites } from '../features/collab/collabSlice.js';
import { fetchMoney } from '../features/money/moneySlice.js';

// Which day the user is looking at (sent to the others as presence).
export const dayFocused = createAction('collab/dayFocused');

export function createDefaultSocket(getToken) {
  // Empty VITE_SOCKET_URL = this site's origin (the Vite proxy in development).
  const url = import.meta.env.VITE_SOCKET_URL || undefined;
  return io(url, {
    autoConnect: false,
    // A function, so every (re)connection sends the current token.
    auth: function sendToken(callback) { callback({ token: getToken() }); },
    transports: ['websocket', 'polling']
  });
}

const SIGNED_IN = [login.fulfilled.type, register.fulfilled.type, restoreSession.fulfilled.type, changePassword.fulfilled.type];
const SIGNED_OUT = [logout.fulfilled.type, logoutEverywhere.fulfilled.type, sessionExpired.type, restoreSession.rejected.type];

// createSocket is injected so tests can pass a fake socket.
export function createSocketMiddleware(createSocket = createDefaultSocket) {
  return function socketMiddleware(store) {
    let socket = null;
    let currentTrip = null;
    let currentDay = null;
    let hasConnectedBefore = false;

    function token() { return store.getState().auth.accessToken; }
    function online() { return Boolean(socket && socket.connected); }

    // The Money tab loaded for this trip? Then reload it too.
    function reloadMoney(tripId) {
      if (store.getState().money.tripId === tripId) store.dispatch(fetchMoney(tripId));
    }

    function sendDay() {
      if (online() && currentTrip) socket.emit('presence:day', { tripId: currentTrip, dayId: currentDay });
    }

    function joinCurrentTrip() {
      if (!online() || !currentTrip) return;
      const tripId = currentTrip;
      socket.emit('trip:join', { tripId }, function joined(reply) {
        if (!reply || !reply.ok || tripId !== currentTrip) return;
        store.dispatch(presenceUpdated({ tripId, users: reply.users }));
        sendDay();
      });
    }

    function setUp() {
      socket = createSocket(token);
      setSocketIdSource(function socketId() { return online() ? socket.id : null; });

      socket.on('connect', function connected() {
        store.dispatch(connectionChanged('connected'));
        joinCurrentTrip();
        // Events sent while we were offline are lost: reload the open trip so
        // nothing is missed (versions keep the merge safe).
        if (hasConnectedBefore && currentTrip) {
          store.dispatch(fetchTrip(currentTrip));
          reloadMoney(currentTrip);
        }
        hasConnectedBefore = true;
      });

      socket.on('disconnect', function disconnected(reason) {
        // 'io client disconnect' = we closed it on purpose (logout).
        store.dispatch(connectionChanged(reason === 'io client disconnect' ? 'offline' : 'reconnecting'));
      });

      socket.on('connect_error', async function failed(error) {
        if (error.message === 'TOKEN_EXPIRED') {
          // Refresh like the HTTP layer does, then try again with the new token.
          try {
            store.dispatch(sessionRefreshed(await refreshSession()));
            socket.connect();
          } catch {
            store.dispatch(sessionExpired());
          }
          return;
        }
        // Server unreachable: Socket.io keeps retrying by itself.
        store.dispatch(connectionChanged('reconnecting'));
      });

      socket.on('trip:event', function tripEvent(message) { store.dispatch(tripEventReceived(message)); });
      socket.on('activity:created', function activity(message) { store.dispatch(activityReceived(message)); });
      socket.on('presence', function presence(message) {
        if (message.tripId === currentTrip) store.dispatch(presenceUpdated(message));
      });

      // Roles or members changed: reload the trip, so members and buttons
      // match the new permissions (the server enforces them either way).
      socket.on('trip:members', function members({ tripId }) {
        if (tripId === currentTrip) {
          store.dispatch(fetchTrip(tripId));
          reloadMoney(tripId);
        }
      });

      // My own membership changed (joined, removed, trip deleted).
      socket.on('trips:changed', function mine({ tripId, role }) {
        store.dispatch(fetchTrips());
        store.dispatch(fetchMyInvites());
        if (role === null && tripId === currentTrip) store.dispatch(tripAccessLost({ tripId, reason: 'removed' }));
      });

      socket.on('trip:deleted', function deleted({ tripId }) {
        if (tripId === currentTrip) store.dispatch(tripAccessLost({ tripId, reason: 'deleted' }));
        store.dispatch(fetchTrips());
      });
    }

    return function wrapDispatch(next) {
      return function handle(action) {
        const result = next(action);

        if (SIGNED_IN.includes(action.type)) {
          if (!socket) setUp();
          if (!socket.connected) {
            store.dispatch(connectionChanged('connecting'));
            socket.connect();
          }
        } else if (SIGNED_OUT.includes(action.type)) {
          currentTrip = null;
          currentDay = null;
          hasConnectedBefore = false;
          if (socket) socket.disconnect();
          store.dispatch(connectionChanged('offline'));
        } else if (action.type === fetchTrip.pending.type) {
          if (action.meta.arg !== currentTrip) {
            if (currentTrip && online()) socket.emit('trip:leave', { tripId: currentTrip });
            currentTrip = action.meta.arg;
            currentDay = null;
            joinCurrentTrip();
          }
        } else if (action.type === tripClosed.type) {
          if (currentTrip && online()) socket.emit('trip:leave', { tripId: currentTrip });
          currentTrip = null;
          currentDay = null;
        } else if (action.type === dayFocused.type) {
          if (action.payload !== currentDay) {
            currentDay = action.payload;
            sendDay();
          }
        }
        return result;
      };
    };
  };
}

export const socketMiddleware = createSocketMiddleware();
