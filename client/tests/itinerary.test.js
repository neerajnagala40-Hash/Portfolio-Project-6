import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import reducer, {
  fetchTrip, movePlace, applyRoute, placeChanged, placeMovedLocally, tripHeaderChanged, placeDeleted, tripClosed,
  selectDays, selectPlacesByDay, normaliseTrip
} from '../src/features/itinerary/itinerarySlice.js';
import tripsReducer, { createTrip, deleteTrip, tripSummaryChanged } from '../src/features/trips/tripsSlice.js';
import { placeFormReducer, emptyPlaceForm, formFromPlace, placePayload } from '../src/features/itinerary/place-form.js';
import { dropIndex, isNoOp } from '../src/features/itinerary/drag.js';
import { positionAt, sortByPosition } from '../src/lib/positions.js';

function place(id, day, position, extra = {}) {
  return { id, trip: 't1', day, position, name: id.toUpperCase(), category: 'sight', durationMinutes: 60, costMinor: 0, priority: 2, openingHours: null, fixedStart: null, location: null, notes: '', version: 0, ...extra };
}

const TRIP = {
  id: 't1', title: 'Paris', version: 2, currency: 'EUR', permissions: ['trip.view', 'itinerary.edit'],
  days: [
    { id: 'd1', date: '2027-04-14', version: 0, places: [place('a', 'd1', 1024), place('b', 'd1', 2048)] },
    { id: 'd2', date: '2027-04-15', version: 0, places: [place('c', 'd2', 1024)] }
  ]
};

function loaded() {
  return reducer(undefined, { type: fetchTrip.fulfilled.type, payload: TRIP, meta: { arg: 't1' } });
}

function root(itinerary) {
  return { itinerary };
}

describe('itinerary slice', function suite() {
  it('normalises the trip into days and places by id', function normalise() {
    const { header, dayIds, days, places } = normaliseTrip(TRIP);
    assert.equal(header.days, undefined);
    assert.deepEqual(dayIds, ['d1', 'd2']);
    assert.equal(days.d1.places, undefined);
    assert.deepEqual(Object.keys(places).sort(), ['a', 'b', 'c']);
  });

  it('groups places by day in position order (memoised)', function group() {
    const state = root(loaded());
    const byDay = selectPlacesByDay(state);
    assert.deepEqual(byDay.get('d1').map(function id(p) { return p.id; }), ['a', 'b']);
    assert.equal(selectPlacesByDay(state), byDay, 'same input, same object');
    assert.deepEqual(selectDays(state).map(function id(d) { return d.id; }), ['d1', 'd2']);
  });

  it('moves a place optimistically, then takes the server\'s answer', function move() {
    let state = loaded();
    state = reducer(state, placeMovedLocally({ placeId: 'c', dayId: 'd1', position: 0 }));
    assert.deepEqual(selectPlacesByDay(root(state)).get('d1').map(function id(p) { return p.id; }), ['c', 'a', 'b']);
    state = reducer(state, { type: movePlace.fulfilled.type, payload: { place: place('c', 'd1', 512, { version: 1 }), reordered: [] } });
    assert.equal(state.places.c.position, 512);
    assert.equal(state.places.c.version, 1);
  });

  it('ignores an event older than what it holds (out-of-order delivery)', function stale() {
    let state = reducer(loaded(), placeChanged({ place: place('a', 'd1', 1024, { name: 'New', version: 3 }) }));
    state = reducer(state, placeChanged({ place: place('a', 'd1', 1024, { name: 'Old', version: 2 }) }));
    assert.equal(state.places.a.name, 'New');
    state = reducer(state, tripHeaderChanged({ id: 't1', title: 'Older', version: 1 }));
    assert.equal(state.trip.title, 'Paris');
  });

  it('ignores places of another trip', function otherTrip() {
    const state = reducer(loaded(), placeChanged({ place: { ...place('z', 'd9', 1), trip: 't2' } }));
    assert.equal(state.places.z, undefined);
  });

  it('applies renumbered positions from an optimised route and deletes', function route() {
    let state = reducer(loaded(), { type: applyRoute.fulfilled.type, payload: { dayId: 'd1', route: {}, positions: [{ id: 'b', position: 1024 }, { id: 'a', position: 2048 }] } });
    assert.deepEqual(selectPlacesByDay(root(state)).get('d1').map(function id(p) { return p.id; }), ['b', 'a']);
    state = reducer(state, placeDeleted('a'));
    assert.equal(state.places.a, undefined);
    assert.equal(reducer(state, tripClosed()).tripId, null);
  });
});

describe('trips list slice', function suite() {
  it('adds created trips in date order and removes deleted ones', function list() {
    let state = tripsReducer(undefined, { type: createTrip.fulfilled.type, payload: { id: 'b', startDate: '2027-05-01', members: [1, 2] } });
    state = tripsReducer(state, { type: createTrip.fulfilled.type, payload: { id: 'a', startDate: '2027-04-01', members: [1] } });
    assert.deepEqual(state.items.map(function id(t) { return t.id; }), ['a', 'b']);
    assert.equal(state.items[1].memberCount, 2);
    state = tripsReducer(state, tripSummaryChanged({ id: 'a', title: 'Renamed', startDate: '2027-04-01' }));
    assert.equal(state.items[0].title, 'Renamed');
    state = tripsReducer(state, { type: deleteTrip.fulfilled.type, payload: 'a' });
    assert.deepEqual(state.items.map(function id(t) { return t.id; }), ['b']);
  });
});

describe('place form', function suite() {
  it('builds the API payload with minor units and HH:MM times', function payload() {
    let form = emptyPlaceForm();
    for (const [field, value] of [['name', ' Louvre '], ['cost', '22.50'], ['open', '09:00'], ['close', '18:00'], ['lat', '48.86'], ['lng', '2.33']]) {
      form = placeFormReducer(form, { type: 'set', field, value });
    }
    const { payload } = placePayload(form, 'EUR');
    assert.equal(payload.name, 'Louvre');
    assert.equal(payload.costMinor, 2250);
    assert.deepEqual(payload.openingHours, { open: '09:00', close: '18:00' });
    assert.deepEqual(payload.location, { lat: 48.86, lng: 2.33 });
    assert.equal(payload.fixedStart, null);
    assert.equal(payload.version, undefined);
  });

  it('reports every invalid field at once', function errors() {
    const form = { ...emptyPlaceForm(), durationMinutes: '2', cost: '1.234', open: '09:00', lat: '200', lng: '1' };
    const { errors } = placePayload(form, 'EUR');
    assert.deepEqual(Object.keys(errors).sort(), ['costMinor', 'durationMinutes', 'location', 'name', 'openingHours']);
  });

  it('loads a place for editing and sends its version back', function edit() {
    const form = formFromPlace(place('a', 'd1', 1, { costMinor: 1500, version: 4, openingHours: { open: '18:00', close: '24:00' } }), 'EUR');
    assert.equal(form.cost, '15.00');
    assert.equal(form.close, '23:59');
    assert.equal(placePayload(placeFormReducer(form, { type: 'set', field: 'name', value: 'X' }), 'EUR').payload.version, 4);
  });
});

describe('drag and drop decisions', function suite() {
  const places = sortByPosition([place('a', 'd1', 1024), place('b', 'd1', 2048), place('c', 'd1', 3072)]);

  it('accounts for the dragged row leaving its old slot', function index() {
    assert.equal(dropIndex({ places, draggedId: 'a', targetIndex: 2, sameDay: true }), 1);
    assert.equal(dropIndex({ places, draggedId: 'c', targetIndex: 0, sameDay: true }), 0);
    assert.equal(dropIndex({ places, draggedId: 'x', targetIndex: 2, sameDay: false }), 2);
  });

  it('skips drops that change nothing', function noop() {
    assert.ok(isNoOp({ places, draggedId: 'b', index: 1, sameDay: true }));
    assert.ok(isNoOp({ places, draggedId: 'c', index: 3, sameDay: true }));
    assert.equal(isNoOp({ places, draggedId: 'b', index: 0, sameDay: true }), false);
  });

  it('computes the optimistic position between neighbours', function position() {
    assert.equal(positionAt([], 0), 1024);
    assert.equal(positionAt(places, 0), 0);
    assert.equal(positionAt(places, 1), 1536);
    assert.equal(positionAt(places, 9), 4096);
  });
});
