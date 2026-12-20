// Socket.io: live updates (adapted from Project 5). REST stays the only way
// to change data; sockets only tell other people what changed, after the
// database committed (B10).
//
// Rooms:
//   user:<userId>  every socket of a user (removed from a trip, trip deleted)
//   trip:<tripId>  everyone looking at a trip (changes, activity, presence)
//
// Security: the handshake needs a valid access token (the same JWT as the
// REST API), and joining a trip room re-checks membership in the database,
// so a guessed trip id gets nothing.
import { Server } from 'socket.io';
import config from '../config/index.js';
import logger from '../config/logger.js';
import { Trip } from '../models/trip.js';
import appEvents, { EVENTS } from '../services/events.js';
import { verifyAccessToken } from '../services/tokens.js';
import { Presence } from './presence.js';

const ID = /^[a-f\d]{24}$/i;

let io = null;
export const presence = new Presence();

function tripRoom(tripId) { return `trip:${tripId}`; }
function userRoom(userId) { return `user:${userId}`; }

function authenticateSocket(socket, next) {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (typeof token !== 'string' || !token) return next(new Error('AUTH_REQUIRED'));
  try {
    const payload = verifyAccessToken(token);
    socket.data.user = { id: payload.sub, name: payload.name };
    socket.data.trips = new Set();
    return next();
  } catch (error) {
    // The client refreshes its token and reconnects on this message.
    return next(new Error(error.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'AUTH_INVALID'));
  }
}

function broadcastPresence(tripId) {
  if (io) io.to(tripRoom(tripId)).emit('presence', { tripId, users: presence.list(tripId) });
}

function leaveTrip(socket, tripId) {
  if (!socket.data.trips.delete(tripId)) return;
  socket.leave(tripRoom(tripId));
  if (presence.leave(tripId, socket.data.user.id, socket.id)) broadcastPresence(tripId);
}

function noop() {}

function handleConnection(socket) {
  const { user } = socket.data;
  socket.join(userRoom(user.id));

  // Acknowledgements answer every request, so the client knows whether it
  // is in the room instead of guessing.
  socket.on('trip:join', async function joinTrip(data, ack) {
    const reply = typeof ack === 'function' ? ack : noop;
    const tripId = data && data.tripId;
    if (typeof tripId !== 'string' || !ID.test(tripId)) return reply({ ok: false, error: 'NOT_FOUND' });
    try {
      const member = await Trip.exists({ _id: tripId, 'members.user': user.id });
      if (!member || !socket.connected) return reply({ ok: false, error: 'NOT_FOUND' });
      socket.data.trips.add(tripId);
      socket.join(tripRoom(tripId));
      if (presence.join(tripId, user, socket.id)) broadcastPresence(tripId);
      return reply({ ok: true, users: presence.list(tripId) });
    } catch (error) {
      logger.error('trip:join failed', { error: error.message, tripId, userId: user.id });
      return reply({ ok: false, error: 'SERVER_ERROR' });
    }
  });

  socket.on('trip:leave', function leave(data) {
    if (data && typeof data.tripId === 'string') leaveTrip(socket, data.tripId);
  });

  // Which day this tab is looking at ("Eli is on day 2"). Only for rooms the
  // socket is in; the day id is only echoed to fellow members.
  socket.on('presence:day', function focusDay(data) {
    const tripId = data && data.tripId;
    const dayId = data && typeof data.dayId === 'string' && ID.test(data.dayId) ? data.dayId : null;
    if (typeof tripId !== 'string' || !socket.data.trips.has(tripId)) return;
    if (presence.focus(tripId, user.id, socket.id, dayId)) broadcastPresence(tripId);
  });

  socket.on('disconnect', function disconnected() {
    for (const tripId of [...socket.data.trips]) leaveTrip(socket, tripId);
  });
}

// The local Socket objects of a user that are in a trip's room.
async function userSocketsInTrip(userId, tripId) {
  const remotes = await io.in(userRoom(userId)).fetchSockets();
  return remotes
    .map(function local(remote) { return io.sockets.sockets.get(remote.id); })
    .filter(function inTrip(socket) { return socket && socket.data.trips.has(tripId); });
}

// Listeners on the app's event bus, registered once per process; they use
// whichever io is current (tests create and close several servers).
let listening = false;
function registerSocketListeners() {
  if (listening) return;
  listening = true;

  appEvents.on(EVENTS.TRIP_CHANGE, function relayChange(change) {
    if (!io) return;
    const message = { tripId: change.tripId, type: change.type, payload: change.payload, actor: change.actor, at: change.at };
    const room = tripRoom(change.tripId);
    // except(origin): the tab that made the change already has the answer.
    // (A forged id could at worst hide one update from one socket inside
    // this room; nobody outside the room ever receives anything.)
    const target = change.originSocketId ? io.to(room).except(change.originSocketId) : io.to(room);
    target.emit('trip:event', message);
  });

  appEvents.on(EVENTS.ACTIVITY_CREATED, function relayActivity({ tripId, activity }) {
    // The author gets it too: the row isn't in their HTTP response.
    if (io) io.to(tripRoom(tripId)).emit('activity:created', { tripId, activity });
  });

  appEvents.onAsync(EVENTS.MEMBERS_CHANGED, 'sockets: members changed', async function membersChanged({ tripId, userId, role }) {
    if (!io) return;
    // Everyone in the trip reloads members (and their buttons follow roles).
    io.to(tripRoom(tripId)).emit('trip:members', { tripId, userId, role });
    // The person concerned, in every tab: their trip list changes.
    io.to(userRoom(userId)).emit('trips:changed', { tripId, role });
    if (role === null) {
      // Removed (or left): out of the room now, not at their next reconnect.
      for (const socket of await userSocketsInTrip(userId, tripId)) leaveTrip(socket, tripId);
    }
  });

  appEvents.on(EVENTS.TRIP_DELETED, function tripDeleted({ tripId, memberIds = [] }) {
    if (!io) return;
    const room = tripRoom(tripId);
    io.to(room).emit('trip:deleted', { tripId });
    for (const id of memberIds) io.to(userRoom(id)).emit('trips:changed', { tripId, role: null });
    for (const socket of io.sockets.sockets.values()) if (socket.data.trips && socket.data.trips.has(tripId)) leaveTrip(socket, tripId);
  });
}

export function attachSockets(httpServer) {
  io = new Server(httpServer, {
    // Same allow-list as the REST API. No cookies: the token goes in the
    // handshake's auth payload.
    cors: { origin: config.corsOrigins },
    // Messages are small JSON; anything large is a mistake or an attack.
    maxHttpBufferSize: 100_000
  });
  io.use(authenticateSocket);
  io.on('connection', handleConnection);
  registerSocketListeners();
  return io;
}

export async function detachSockets() {
  if (!io) return;
  const closing = io;
  io = null;
  presence.trips.clear();
  await closing.close();
}

export function socketStats() {
  return { connections: io ? io.engine.clientsCount : 0, tripsWatched: presence.tripCount() };
}
