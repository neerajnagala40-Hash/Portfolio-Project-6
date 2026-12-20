// The "My trips" list.
import { createSlice } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';

export const fetchTrips = apiThunk('trips/fetch', async function getTrips() {
  return (await http.get('/trips')).data.trips;
});

export const createTrip = apiThunk('trips/create', async function postTrip(fields) {
  return (await http.post('/trips', fields)).data.trip;
});

export const deleteTrip = apiThunk('trips/delete', async function removeTrip(tripId) {
  await http.delete(`/trips/${tripId}`);
  return tripId;
});

const initialState = { items: [], status: 'idle', error: null };

function summary(trip) {
  const { days, members, ...rest } = trip;
  return { ...rest, memberCount: members ? members.length : rest.memberCount };
}

const tripsSlice = createSlice({
  name: 'trips',
  initialState,
  reducers: {
    // A trip changed elsewhere (its page, or a socket event): keep the list in step.
    tripSummaryChanged: function changed(state, action) {
      const index = state.items.findIndex(function same(t) { return t.id === action.payload.id; });
      if (index >= 0) state.items[index] = { ...state.items[index], ...summary(action.payload) };
    },
    tripRemovedFromList: function removed(state, action) {
      state.items = state.items.filter(function keep(t) { return t.id !== action.payload; });
    }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(fetchTrips.pending, function loading(state) { state.status = 'loading'; state.error = null; })
      .addCase(fetchTrips.fulfilled, function loaded(state, action) { state.status = 'ready'; state.items = action.payload; })
      .addCase(fetchTrips.rejected, function failed(state, action) { state.status = 'error'; state.error = action.payload; })
      .addCase(createTrip.fulfilled, function created(state, action) {
        state.items.push(summary(action.payload));
        state.items.sort(function byStart(a, b) { return a.startDate < b.startDate ? -1 : 1; });
      })
      .addCase(deleteTrip.fulfilled, function deleted(state, action) {
        state.items = state.items.filter(function keep(t) { return t.id !== action.payload; });
      });
  }
});

export const { tripSummaryChanged, tripRemovedFromList } = tripsSlice.actions;
export default tripsSlice.reducer;

export function selectTrips(state) { return state.trips; }
