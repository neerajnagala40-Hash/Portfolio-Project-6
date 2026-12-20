// All slices together. Logging out (or the session expiring) resets every
// slice to its initial state, so the next person on this browser never sees
// the previous user's trips for a moment.
import { combineReducers } from '@reduxjs/toolkit';
import authReducer, { logout, logoutEverywhere, sessionExpired } from '../features/auth/authSlice.js';
import tripsReducer from '../features/trips/tripsSlice.js';
import itineraryReducer from '../features/itinerary/itinerarySlice.js';
import collabReducer from '../features/collab/collabSlice.js';
import moneyReducer from '../features/money/moneySlice.js';

const reducers = {
  auth: authReducer,
  trips: tripsReducer,
  itinerary: itineraryReducer,
  collab: collabReducer,
  money: moneyReducer
};

const RESET_ON = new Set([logout.fulfilled.type, logoutEverywhere.fulfilled.type, sessionExpired.type]);

export function createRootReducer() {
  const appReducer = combineReducers(reducers);
  return function rootReducer(state, action) {
    if (RESET_ON.has(action.type)) {
      // Keep only what the auth reducer decides (e.g. "your session expired").
      const auth = authReducer(state && state.auth, action);
      return { ...appReducer(undefined, action), auth };
    }
    return appReducer(state, action);
  };
}
