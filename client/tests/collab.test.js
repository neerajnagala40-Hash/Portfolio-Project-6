import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { configureStore } from '@reduxjs/toolkit';
import itinerary, { fetchTrip, tripEventReceived, tripAccessLost, tripClosed } from '../src/features/itinerary/itinerarySlice.js';
import collab, { activityReceived, fetchActivity, presenceUpdated, selectPresence, connectionChanged } from '../src/features/collab/collabSlice.js';
import auth from '../src/features/auth/authSlice.js';
import trips from '../src/features/trips/tripsSlice.js';
import { createSocketMiddleware, dayFocused } from '../src/app/socketMiddleware.js';
import { timeAgo } from '../src/lib/dates.js';

function place(id, day, position, extra = {}) {
  return { id, trip: 't1', day, position, name: id, version: 0, ...extra };
}

const TRIP = {
  id: 't1', title: 'Rome', version: 3, permissions: ['trip.view', 'itinerary.edit'], myRole: 'editor', members: [],
  days: [{ id: 'd1', date: '2027-04-14', version: 0, places: [place('a', 'd1', 1024)] }, { id: 'd2', date: '2027-04-15', version: 0, places: [] }]
};

function loaded() {
  return itinerary(undefined, { type: fetchTrip.fulfilled.type, payload: TRIP, meta: { arg: 't1' } });
}

function event(type, payload, tripId = 't1') {
  return tripEventReceived({ tripId, type, payload });
}

describe('live events in the itinerary', function suite() {
  it('applies other people\'s changes by type', function apply() {
    let state = loaded();
    state = itinerary(state, event('place.created', { place: place('b', 'd2', 1024), reordered: null }));
    assert.equal(state.places.b.day, 'd2');
    state = itinerary(state, event('place.moved', { place: place('a', 'd2', 2048, { version: 1 }), from: 'd1', reordered: [{ id: 'b', position: 3000 }] }));
    assert.equal(state.places.a.day, 'd2');
    assert.equal(state.places.b.position, 3000);
    state = itinerary(state, event('day.updated', { day: { id: 'd1', date: '2027-04-14', title: 'Ancient Rome', version: 1 } }));
    assert.equal(state.days.d1.title, 'Ancient Rome');
    state = itinerary(state, event('route.applied', { dayId: 'd2', positions: [{ id: 'b', position: 1024 }, { id: 'a', position: 2048 }] }));
    assert.equal(state.places.b.position, 1024);
    state = itinerary(state, event('place.deleted', { placeId: 'b', dayId: 'd2' }));
    assert.equal(state.places.b, undefined);
  });

  it('keeps my permissions when the trip header changes, and ignores stale headers', function header() {
    let state = itinerary(loaded(), event('trip.updated', { trip: { id: 't1', title: 'Rome & Naples', version: 4 }, daysChanged: false }));
    assert.equal(state.trip.title, 'Rome & Naples');
    assert.deepEqual(state.trip.permissions, ['trip.view', 'itinerary.edit']);
    state = itinerary(state, event('trip.updated', { trip: { id: 't1', title: 'Old', version: 2 }, daysChanged: false }));
    assert.equal(state.trip.title, 'Rome & Naples');
  });

  it('ignores events of another trip and older versions of a place', function ignore() {
    let state = itinerary(loaded(), event('place.created', { place: place('z', 'd1', 1) }, 't2'));
    assert.equal(state.places.z, undefined);
    state = itinerary(state, event('place.updated', { place: place('a', 'd1', 1024, { name: 'new', version: 5 }) }));
    state = itinerary(state, event('place.updated', { place: place('a', 'd1', 1024, { name: 'old', version: 4 }) }));
    assert.equal(state.places.a.name, 'new');
  });

  it('records lost access for the open trip only', function lost() {
    let state = itinerary(loaded(), tripAccessLost({ tripId: 't2', reason: 'removed' }));
    assert.equal(state.accessLost, null);
    state = itinerary(state, tripAccessLost({ tripId: 't1', reason: 'deleted' }));
    assert.equal(state.accessLost, 'deleted');
    assert.equal(itinerary(state, tripClosed()).accessLost, null);
  });
});

describe('collab slice', function suite() {
  it('merges activity pages and live rows without duplicates', function activity() {
    let state = collab(undefined, { type: fetchActivity.pending.type, meta: { arg: { tripId: 't1' } } });
    state = collab(state, activityReceived({ tripId: 't1', activity: { id: 'a3', summary: 'live' } }));
    state = collab(state, { type: fetchActivity.fulfilled.type, payload: { tripId: 't1', before: null, activity: [{ id: 'a3' }, { id: 'a2' }], nextBefore: 'a2' } });
    assert.deepEqual(state.activity.items.map(function id(a) { return a.id; }), ['a3', 'a2']);
    state = collab(state, { type: fetchActivity.fulfilled.type, payload: { tripId: 't1', before: 'a2', activity: [{ id: 'a1' }], nextBefore: null } });
    assert.deepEqual(state.activity.items.map(function id(a) { return a.id; }), ['a3', 'a2', 'a1']);
    state = collab(state, activityReceived({ tripId: 't1', activity: { id: 'a3' } }));
    assert.equal(state.activity.items.length, 3);
    state = collab(state, activityReceived({ tripId: 't9', activity: { id: 'x' } }));
    assert.equal(state.activity.items.length, 3);
  });

  it('shows presence only for the trip it belongs to', function presence() {
    const state = { collab: collab(undefined, presenceUpdated({ tripId: 't1', users: [{ id: 'u1', name: 'A', days: [] }] })) };
    assert.equal(selectPresence(state, 't1').length, 1);
    assert.deepEqual(selectPresence(state, 't2'), []);
  });

  it('formats relative times', function ago() {
    const now = Date.UTC(2027, 3, 14, 12);
    assert.equal(timeAgo(new Date(now - 10_000).toISOString(), now), 'just now');
    assert.equal(timeAgo(new Date(now - 5 * 60_000).toISOString(), now), '5 minutes ago');
    assert.equal(timeAgo(new Date(now - 3 * 3_600_000).toISOString(), now), '3 hours ago');
    assert.equal(timeAgo(new Date(now - 86_400_000).toISOString(), now), 'yesterday');
  });
});

// A fake Socket.io client: records what is emitted, lets the test fire events.
function fakeSocket() {
  const handlers = new Map();
  const socket = {
    id: 'sock-1',
    connected: false,
    emitted: [],
    on: function on(name, handler) { handlers.set(name, handler); },
    emit: function emit(name, data, ack) {
      socket.emitted.push([name, data]);
      if (name === 'trip:join' && ack) ack({ ok: true, users: [{ id: 'u1', name: 'Me', days: [] }] });
    },
    connect: function connect() { socket.connected = true; handlers.get('connect')(); },
    disconnect: function disconnect() { socket.connected = false; },
    fire: function fire(name, data) { handlers.get(name)(data); }
  };
  return socket;
}

describe('socket middleware', function suite() {
  function setUp() {
    const socket = fakeSocket();
    const store = configureStore({
      reducer: { auth, trips, itinerary, collab },
      middleware: function extras(getDefault) { return getDefault().concat(createSocketMiddleware(function create() { return socket; })); }
    });
    return { socket, store };
  }

  function signIn(store) {
    store.dispatch({ type: 'auth/login/fulfilled', payload: { user: { id: 'u1', name: 'Me', email: 'me@x.y' }, accessToken: 't', expiresIn: 900 } });
  }

  it('connects on sign-in, joins the open trip and reports the day in view', function lifecycle() {
    const { socket, store } = setUp();
    signIn(store);
    assert.equal(store.getState().collab.connection, 'connected');
    store.dispatch({ type: fetchTrip.pending.type, meta: { arg: 't1' } });
    assert.deepEqual(socket.emitted[0], ['trip:join', { tripId: 't1' }]);
    assert.equal(selectPresence(store.getState(), 't1').length, 1);
    store.dispatch(dayFocused('d2'));
    store.dispatch(dayFocused('d2'));
    const days = socket.emitted.filter(function isDay(e) { return e[0] === 'presence:day'; });
    assert.deepEqual(days[days.length - 1], ['presence:day', { tripId: 't1', dayId: 'd2' }]);
    assert.equal(days.filter(function d2(e) { return e[1].dayId === 'd2'; }).length, 1, 'no repeat for the same day');
    store.dispatch(tripClosed());
    assert.deepEqual(socket.emitted[socket.emitted.length - 1], ['trip:leave', { tripId: 't1' }]);
  });

  it('turns server messages into actions', function messages() {
    const { socket, store } = setUp();
    signIn(store);
    store.dispatch({ type: fetchTrip.fulfilled.type, payload: TRIP, meta: { arg: 't1' } });
    store.dispatch({ type: fetchTrip.pending.type, meta: { arg: 't1' } });
    socket.fire('trip:event', { tripId: 't1', type: 'place.created', payload: { place: place('n', 'd1', 5) } });
    assert.equal(store.getState().itinerary.places.n.name, 'n');
    socket.fire('trip:deleted', { tripId: 't1' });
    assert.equal(store.getState().itinerary.accessLost, 'deleted');
  });

  it('marks the connection as reconnecting when it drops, and offline on sign-out', function connection() {
    const { socket, store } = setUp();
    signIn(store);
    socket.fire('disconnect', 'transport close');
    assert.equal(store.getState().collab.connection, 'reconnecting');
    store.dispatch(connectionChanged('connected'));
    store.dispatch({ type: 'auth/sessionExpired' });
    assert.equal(store.getState().collab.connection, 'offline');
    assert.equal(socket.connected, false);
  });
});
