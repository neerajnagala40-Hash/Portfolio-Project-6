// The open trip, normalised: days and places by id. REST responses and (in
// Phase 5) socket events go through the same reducers, and every event
// carries a version: an older version than the one we hold is ignored, so
// events arriving out of order can't undo a newer change (B10).
import { createSlice, createSelector } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { sortByPosition } from '../../lib/positions.js';

export const fetchTrip = apiThunk('itinerary/fetchTrip', async function getTrip(tripId) {
  return (await http.get(`/trips/${tripId}`)).data.trip;
});

export const updateTrip = apiThunk('itinerary/updateTrip', async function patchTrip({ tripId, fields }) {
  return (await http.patch(`/trips/${tripId}`, fields)).data.trip;
});

export const updateDay = apiThunk('itinerary/updateDay', async function patchDay({ dayId, fields }) {
  return (await http.patch(`/days/${dayId}`, fields)).data.day;
});

export const addPlace = apiThunk('itinerary/addPlace', async function postPlace({ dayId, fields }) {
  return (await http.post(`/days/${dayId}/places`, fields)).data;
});

export const updatePlace = apiThunk('itinerary/updatePlace', async function patchPlace({ placeId, fields }) {
  return (await http.patch(`/places/${placeId}`, fields)).data.place;
});

export const movePlace = apiThunk('itinerary/movePlace', async function postMove({ placeId, dayId, index }) {
  return (await http.post(`/places/${placeId}/move`, { dayId, index })).data;
});

export const removePlace = apiThunk('itinerary/removePlace', async function deletePlace(placeId) {
  await http.delete(`/places/${placeId}`);
  return placeId;
});

export const applyRoute = apiThunk('itinerary/applyRoute', async function postRoute({ dayId, startPlaceId, endPlaceId }) {
  const data = (await http.post(`/days/${dayId}/route`, { startPlaceId, endPlaceId })).data;
  return { dayId, ...data };
});

const initialState = {
  tripId: null,
  status: 'idle',
  error: null,
  // 'deleted' | 'removed' when the trip disappears while open.
  accessLost: null,
  trip: null,
  dayIds: [],
  days: {},
  places: {}
};

// Pure helpers (exported for the tests).
export function normaliseTrip(trip) {
  const { days, ...header } = trip;
  const dayMap = {};
  const places = {};
  for (const day of days) {
    const { places: dayPlaces, ...rest } = day;
    dayMap[day.id] = rest;
    for (const place of dayPlaces) places[place.id] = place;
  }
  return { header, dayIds: days.map(function id(d) { return d.id; }), days: dayMap, places };
}

function isNewer(current, incoming) {
  return !current || incoming.version === undefined || incoming.version >= current.version;
}

function upsertPlace(state, place) {
  if (place.trip !== state.tripId) return;
  if (isNewer(state.places[place.id], place)) state.places[place.id] = place;
}

function applyReordered(state, reordered) {
  if (!Array.isArray(reordered)) return;
  for (const { id, position } of reordered) {
    if (state.places[id]) state.places[id] = { ...state.places[id], position };
  }
}

function loadTrip(state, trip) {
  const { header, dayIds, days, places } = normaliseTrip(trip);
  state.tripId = header.id;
  state.trip = header;
  state.dayIds = dayIds;
  state.days = days;
  state.places = places;
}

const itinerarySlice = createSlice({
  name: 'itinerary',
  initialState,
  reducers: {
    // Used by REST results here and by socket events in Phase 5.
    tripReplaced: function replaced(state, action) {
      if (action.payload.id === state.tripId && state.trip && action.payload.version < state.trip.version) return;
      loadTrip(state, action.payload);
    },
    tripHeaderChanged: function header(state, action) {
      if (action.payload.id !== state.tripId || !state.trip) return;
      if (action.payload.version < state.trip.version) return;
      state.trip = { ...state.trip, ...action.payload };
    },
    dayChanged: function day(state, action) {
      const { places, ...rest } = action.payload;
      if (!state.days[rest.id] || !isNewer(state.days[rest.id], rest)) return;
      state.days[rest.id] = rest;
    },
    placeChanged: function place(state, action) {
      upsertPlace(state, action.payload.place);
      applyReordered(state, action.payload.reordered);
    },
    placeDeleted: function deleted(state, action) {
      delete state.places[action.payload];
    },
    placesReordered: function reordered(state, action) {
      applyReordered(state, action.payload);
    },
    // Optimistic move (useOptimistic would cover one component; the list
    // lives in Redux, so the move is applied here and confirmed or rolled
    // back by the server's answer).
    placeMovedLocally: function moved(state, action) {
      const { placeId, dayId, position } = action.payload;
      const current = state.places[placeId];
      if (current) state.places[placeId] = { ...current, day: dayId, position };
    },
    tripClosed: function closed() {
      return initialState;
    },
    // A change made by someone else, from the socket (B10). The payload
    // always carries full objects with versions, so this replaces, never
    // merges, and the version checks above drop anything stale.
    tripEventReceived: function received(state, action) {
      const { tripId, type, payload } = action.payload;
      if (tripId !== state.tripId) return;
      switch (type) {
        case 'place.created':
        case 'place.updated':
        case 'place.moved':
          upsertPlace(state, payload.place);
          applyReordered(state, payload.reordered);
          break;
        case 'place.deleted':
          delete state.places[payload.placeId];
          break;
        case 'day.updated':
          if (state.days[payload.day.id] && isNewer(state.days[payload.day.id], payload.day)) state.days[payload.day.id] = payload.day;
          break;
        case 'route.applied':
          applyReordered(state, payload.positions);
          break;
        case 'trip.updated':
          // Without permissions in the payload: ours are kept by the spread.
          if (state.trip && payload.trip.version >= state.trip.version) state.trip = { ...state.trip, ...payload.trip };
          break;
        default:
          break; // member.* events reload the trip (socket middleware)
      }
    },
    tripAccessLost: function lost(state, action) {
      if (action.payload.tripId === state.tripId) state.accessLost = action.payload.reason;
    }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(fetchTrip.pending, function loading(state, action) {
        state.status = 'loading';
        state.error = null;
        if (state.tripId !== action.meta.arg) Object.assign(state, { ...initialState, status: 'loading' });
      })
      .addCase(fetchTrip.fulfilled, function loaded(state, action) {
        state.status = 'ready';
        loadTrip(state, action.payload);
      })
      .addCase(fetchTrip.rejected, function failed(state, action) { state.status = 'error'; state.error = action.payload; })
      .addCase(updateTrip.fulfilled, function saved(state, action) { loadTrip(state, action.payload); })
      .addCase(updateDay.fulfilled, function saved(state, action) {
        const { places, ...rest } = action.payload;
        state.days[rest.id] = rest;
      })
      .addCase(addPlace.fulfilled, function added(state, action) {
        upsertPlace(state, action.payload.place);
        applyReordered(state, action.payload.reordered);
      })
      .addCase(updatePlace.fulfilled, function saved(state, action) { upsertPlace(state, action.payload); })
      .addCase(movePlace.fulfilled, function moved(state, action) {
        upsertPlace(state, action.payload.place);
        applyReordered(state, action.payload.reordered);
      })
      .addCase(removePlace.fulfilled, function removed(state, action) { delete state.places[action.payload]; })
      .addCase(applyRoute.fulfilled, function routed(state, action) { applyReordered(state, action.payload.positions); });
  }
});

export const { tripReplaced, tripHeaderChanged, dayChanged, placeChanged, placeDeleted, placesReordered, placeMovedLocally, tripClosed, tripEventReceived, tripAccessLost } = itinerarySlice.actions;
export default itinerarySlice.reducer;

export function selectItinerary(state) { return state.itinerary; }
export function selectTripHeader(state) { return state.itinerary.trip; }

// Memoised: recomputed only when the days change, so typing in one place's
// notes doesn't re-sort every day.
export const selectDays = createSelector(
  [function dayIds(state) { return state.itinerary.dayIds; }, function days(state) { return state.itinerary.days; }],
  function ordered(dayIds, days) { return dayIds.map(function day(id) { return days[id]; }).filter(Boolean); }
);

// Every day's places, sorted, in one pass: Map(dayId → places).
export const selectPlacesByDay = createSelector(
  [function places(state) { return state.itinerary.places; }],
  function group(places) {
    const byDay = new Map();
    for (const place of Object.values(places)) {
      if (!byDay.has(place.day)) byDay.set(place.day, []);
      byDay.get(place.day).push(place);
    }
    for (const [day, list] of byDay) byDay.set(day, sortByPosition(list));
    return byDay;
  }
);

export function selectCan(state, action) {
  const trip = state.itinerary.trip;
  return Boolean(trip && trip.permissions && trip.permissions.includes(action));
}
