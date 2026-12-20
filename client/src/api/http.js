// The one Axios instance every request goes through.
//  - adds "Authorization: Bearer <access token>" from the Redux store
//  - adds the CSRF header the cookie routes require, and the socket id so the
//    server's broadcast can skip the tab that made the change
//  - on 401 TOKEN_EXPIRED: refreshes once and retries the request
// The store is injected (connectHttp) instead of imported, to avoid a
// circular import (store → slices → thunks → http → store).
import axios from 'axios';

export const http = axios.create({
  // Same origin: Vite's proxy locally, Render's rewrite live.
  baseURL: '/api',
  timeout: 15_000,
  headers: { 'X-TripWeave-Client': '1' },
  withCredentials: true
});

let getState = function noState() { return {}; };
let onRefreshed = function ignore() {};
let onSessionExpired = function ignore() {};
let getSocketId = function none() { return null; };

export function connectHttp(options) {
  getState = options.getState;
  onRefreshed = options.onRefreshed;
  onSessionExpired = options.onSessionExpired;
  if (options.getSocketId) getSocketId = options.getSocketId;
}

export function setSocketIdSource(source) {
  getSocketId = source;
}

http.interceptors.request.use(function addHeaders(config) {
  const token = getState().auth && getState().auth.accessToken;
  if (token && !config.headers.Authorization) config.headers.Authorization = `Bearer ${token}`;
  const socketId = getSocketId();
  if (socketId) config.headers['X-Socket-Id'] = socketId;
  return config;
});

// One refresh at a time. Inside a tab: a shared promise, so ten requests
// failing together cause one refresh. Across tabs: the Web Locks API, so two
// tabs never send the same cookie at once (the server would otherwise have to
// guess whether that is theft; it allows 10 seconds of grace as a backstop).
let refreshing = null;

async function postRefresh() {
  const response = await axios.post('/api/auth/refresh', null, {
    headers: { 'X-TripWeave-Client': '1' },
    withCredentials: true,
    timeout: 15_000
  });
  return response.data;
}

export function refreshSession() {
  if (!refreshing) {
    const run = typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('tripweave-refresh', postRefresh)
      : postRefresh();
    refreshing = run.finally(function clear() { refreshing = null; });
  }
  return refreshing;
}

http.interceptors.response.use(undefined, async function retryAfterRefresh(error) {
  const { config, response } = error;
  const code = response && response.data && response.data.error && response.data.error.code;
  const expired = response && response.status === 401 && code === 'TOKEN_EXPIRED';
  if (!expired || !config || config.retriedAfterRefresh) throw error;

  let session;
  try {
    session = await refreshSession();
  } catch (refreshError) {
    onSessionExpired();
    throw error;
  }
  onRefreshed(session);
  config.retriedAfterRefresh = true;
  config.headers.Authorization = `Bearer ${session.accessToken}`;
  return http(config);
});

// Turns any Axios error into { status, code, message, details } for the UI.
export function describeError(error) {
  if (error && error.response) {
    const body = error.response.data && error.response.data.error;
    return {
      status: error.response.status,
      code: body ? body.code : 'HTTP_ERROR',
      message: body ? body.message : `The server answered ${error.response.status}`,
      details: body ? body.details : undefined
    };
  }
  if (error && error.code === 'ECONNABORTED') return { status: 0, code: 'TIMEOUT', message: 'The server took too long to answer. Please try again' };
  // Render's free plan sleeps: the first request after a quiet spell can fail
  // or take ~50 seconds while it wakes up.
  return { status: 0, code: 'NETWORK', message: 'Can\'t reach the server. Check your connection; if the site was asleep, try again in a moment' };
}

// { field: message } from a VALIDATION_FAILED error, for forms.
export function fieldErrors(problem) {
  const errors = {};
  if (problem && Array.isArray(problem.details)) {
    for (const detail of problem.details) if (!errors[detail.field]) errors[detail.field] = detail.message;
  }
  return errors;
}
