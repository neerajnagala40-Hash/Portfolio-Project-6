// A yes/no note in localStorage: "this browser has logged in and not logged
// out". It holds no token and no user data (the refresh token stays in its
// httpOnly cookie, which JavaScript can't read). Without it, every first-time
// visitor's page load would call /api/auth/refresh just to get a 401, which
// browsers log as a red console error (Lighthouse flagged it).
const KEY = 'tripweave.session';

function storage() {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Storage can be blocked (privacy settings): behave as before.
    return null;
  }
}

export function mayHaveSession() {
  const store = storage();
  // No storage available: try the refresh, as before.
  return store ? store.getItem(KEY) === '1' : true;
}

export function rememberSession(active) {
  const store = storage();
  if (!store) return;
  try {
    if (active) store.setItem(KEY, '1');
    else store.removeItem(KEY);
  } catch {
    // Quota or privacy errors: the hint is only an optimisation.
  }
}
