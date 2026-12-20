// The Redux store, plus the wiring between it and the Axios layer.
import { configureStore } from '@reduxjs/toolkit';
import { createRootReducer } from './rootReducer.js';
import { connectHttp } from '../api/http.js';
import { sessionRefreshed, sessionExpired } from '../features/auth/authSlice.js';
import { rememberSession } from '../lib/session-hint.js';

export function createStore({ middleware = [], preloadedState } = {}) {
  const store = configureStore({
    reducer: createRootReducer(),
    preloadedState,
    middleware: function withExtras(getDefault) { return getDefault().concat(middleware); }
  });
  connectHttp({
    getState: store.getState,
    onRefreshed: function refreshed(session) { store.dispatch(sessionRefreshed(session)); },
    onSessionExpired: function expired() { rememberSession(false); store.dispatch(sessionExpired()); }
  });
  return store;
}
