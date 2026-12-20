// Collaboration state: the live connection, who is on the open trip (and
// which day), the trip's activity log, and invitations.
import { createSlice } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { tripClosed } from '../itinerary/itinerarySlice.js';

export const fetchActivity = apiThunk('collab/fetchActivity', async function getActivity({ tripId, before = null }) {
  const { data } = await http.get(`/trips/${tripId}/activity`, { params: { limit: 20, ...(before ? { before } : {}) } });
  return { tripId, before, ...data };
});

export const previewInvite = apiThunk('collab/previewInvite', async function postPreview(token) {
  return (await http.post('/invites/preview', { token })).data;
});

export const acceptInviteToken = apiThunk('collab/acceptToken', async function postAccept(token) {
  return (await http.post('/invites/accept', { token })).data;
});

export const fetchMyInvites = apiThunk('collab/fetchMyInvites', async function getMine() {
  return (await http.get('/me/invites')).data.invites;
});

export const acceptInvite = apiThunk('collab/acceptInvite', async function postAcceptId(inviteId) {
  return { inviteId, ...(await http.post(`/invites/${inviteId}/accept`)).data };
});

export const declineInvite = apiThunk('collab/declineInvite', async function deleteInvite(inviteId) {
  await http.delete(`/invites/${inviteId}`);
  return inviteId;
});

export const fetchTripInvites = apiThunk('collab/fetchTripInvites', async function getTripInvites(tripId) {
  return (await http.get(`/trips/${tripId}/invites`)).data.invites;
});

export const sendInvite = apiThunk('collab/sendInvite', async function postInvite({ tripId, email, role }) {
  return (await http.post(`/trips/${tripId}/invites`, { email, role })).data;
});

export const revokeInvite = apiThunk('collab/revokeInvite', async function deleteTripInvite({ tripId, inviteId }) {
  await http.delete(`/trips/${tripId}/invites/${inviteId}`);
  return inviteId;
});

export const changeRole = apiThunk('collab/changeRole', async function patchRole({ tripId, userId, role }) {
  return (await http.patch(`/trips/${tripId}/members/${userId}`, { role })).data.member;
});

export const removeMember = apiThunk('collab/removeMember', async function deleteMember({ tripId, userId }) {
  await http.delete(`/trips/${tripId}/members/${userId}`);
  return { tripId, userId };
});

const initialState = {
  // 'offline' (signed out) | 'connecting' | 'connected' | 'reconnecting'
  connection: 'offline',
  presence: { tripId: null, users: [] },
  activity: { tripId: null, items: [], nextBefore: null, status: 'idle' },
  myInvites: [],
  tripInvites: []
};

function withoutId(list, id) {
  return list.filter(function keep(item) { return item.id !== id; });
}

const collabSlice = createSlice({
  name: 'collab',
  initialState,
  reducers: {
    connectionChanged: function changed(state, action) { state.connection = action.payload; },
    presenceUpdated: function updated(state, action) {
      state.presence = { tripId: action.payload.tripId, users: action.payload.users };
    },
    // A new row from the socket. Duplicates are ignored: the same row can
    // arrive by socket and in a page fetched at the same moment.
    activityReceived: function received(state, action) {
      const { tripId, activity } = action.payload;
      if (tripId !== state.activity.tripId || state.activity.items.some(function same(a) { return a.id === activity.id; })) return;
      state.activity.items.unshift(activity);
    }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(fetchActivity.pending, function loading(state, action) {
        if (state.activity.tripId !== action.meta.arg.tripId) state.activity = { ...initialState.activity, tripId: action.meta.arg.tripId };
        state.activity.status = 'loading';
      })
      .addCase(fetchActivity.fulfilled, function loaded(state, action) {
        const { tripId, before, activity, nextBefore } = action.payload;
        if (tripId !== state.activity.tripId) return;
        if (before) {
          // An older page goes after what we have.
          const known = new Set(state.activity.items.map(function id(a) { return a.id; }));
          state.activity.items = state.activity.items.concat(activity.filter(function isNew(a) { return !known.has(a.id); }));
        } else {
          // The first page: rows that arrived live meanwhile are newer, so
          // they stay on top; the page replaces the rest.
          const inPage = new Set(activity.map(function id(a) { return a.id; }));
          state.activity.items = state.activity.items.filter(function liveOnly(a) { return !inPage.has(a.id); }).concat(activity);
        }
        state.activity.nextBefore = nextBefore;
        state.activity.status = 'ready';
      })
      .addCase(fetchActivity.rejected, function failed(state) { state.activity.status = 'error'; })
      .addCase(fetchMyInvites.fulfilled, function mine(state, action) { state.myInvites = action.payload; })
      .addCase(acceptInvite.fulfilled, function accepted(state, action) { state.myInvites = withoutId(state.myInvites, action.payload.inviteId); })
      .addCase(declineInvite.fulfilled, function declined(state, action) { state.myInvites = withoutId(state.myInvites, action.payload); })
      .addCase(fetchTripInvites.fulfilled, function invites(state, action) { state.tripInvites = action.payload; })
      .addCase(sendInvite.fulfilled, function sent(state, action) {
        state.tripInvites = [action.payload.invite, ...withoutId(state.tripInvites, action.payload.invite.id).filter(function other(i) { return i.email !== action.payload.invite.email; })];
      })
      .addCase(revokeInvite.fulfilled, function revoked(state, action) { state.tripInvites = withoutId(state.tripInvites, action.payload); })
      .addCase(tripClosed, function closed(state) {
        state.presence = initialState.presence;
        state.activity = initialState.activity;
        state.tripInvites = [];
      });
  }
});

export const { connectionChanged, presenceUpdated, activityReceived } = collabSlice.actions;
export default collabSlice.reducer;

export function selectConnection(state) { return state.collab.connection; }
export function selectActivity(state) { return state.collab.activity; }
export function selectMyInvites(state) { return state.collab.myInvites; }
export function selectTripInvites(state) { return state.collab.tripInvites; }
export function selectPresence(state, tripId) {
  return state.collab.presence.tripId === tripId ? state.collab.presence.users : [];
}
