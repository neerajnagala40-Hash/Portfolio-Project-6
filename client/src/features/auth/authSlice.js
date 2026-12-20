// Who is logged in. The access token lives here, in memory only: never in
// localStorage, where any script injected into the page could read it.
// A page reload loses it on purpose; restoreSession() gets a new one with
// the httpOnly refresh cookie.
import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { http, refreshSession, describeError } from '../../api/http.js';
import { mayHaveSession, rememberSession } from '../../lib/session-hint.js';

export const restoreSession = createAsyncThunk('auth/restoreSession', async function restore(_, { rejectWithValue }) {
  // Never logged in on this browser: no request, no 401 in the console.
  if (!mayHaveSession()) return rejectWithValue({ status: 401, code: 'NO_SESSION', message: 'Not logged in' });
  try {
    const session = await refreshSession();
    rememberSession(true);
    return session;
  } catch (error) {
    rememberSession(false);
    return rejectWithValue(describeError(error));
  }
});

export const login = createAsyncThunk('auth/login', async function postLogin(credentials, { rejectWithValue }) {
  try {
    const response = await http.post('/auth/login', credentials);
    rememberSession(true);
    return response.data;
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

export const register = createAsyncThunk('auth/register', async function postRegister(fields, { rejectWithValue }) {
  try {
    const response = await http.post('/auth/register', fields);
    rememberSession(true);
    return response.data;
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

// Profile changes: the server answers with the updated user.
export const updateProfile = createAsyncThunk('auth/updateProfile', async function patchMe(fields, { rejectWithValue }) {
  try {
    return (await http.patch('/me', fields)).data.user;
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

export const uploadAvatar = createAsyncThunk('auth/uploadAvatar', async function putAvatar(blob, { rejectWithValue }) {
  try {
    const form = new FormData();
    form.append('avatar', blob, 'avatar.jpg');
    return (await http.put('/me/avatar', form)).data.user;
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

export const removeAvatar = createAsyncThunk('auth/removeAvatar', async function deleteAvatar(_, { rejectWithValue }) {
  try {
    return (await http.delete('/me/avatar')).data.user;
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

// Changing the password ends every other session; this browser gets a new one.
export const changePassword = createAsyncThunk('auth/changePassword', async function postPassword(fields, { rejectWithValue }) {
  try {
    return (await http.post('/me/password', fields)).data;
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

// Logging out always clears the local session, even if the request fails
// (offline): the user asked to be logged out of this browser.
export const logout = createAsyncThunk('auth/logout', async function postLogout() {
  rememberSession(false);
  try {
    await http.post('/auth/logout');
  } catch {
    // Ignored on purpose (see above).
  }
});

export const logoutEverywhere = createAsyncThunk('auth/logoutEverywhere', async function postLogoutAll(_, { rejectWithValue }) {
  try {
    await http.post('/auth/logout-all');
    rememberSession(false);
  } catch (error) {
    return rejectWithValue(describeError(error));
  }
});

// 'unknown' until the first restore attempt finishes, so protected pages
// show a spinner instead of flashing the login page on every reload.
const initialState = { status: 'unknown', user: null, accessToken: null, expiresAt: null, expired: false };

function signedIn(state, action) {
  state.status = 'authenticated';
  state.user = action.payload.user;
  state.accessToken = action.payload.accessToken;
  state.expiresAt = Date.now() + action.payload.expiresIn * 1000;
  state.expired = false;
}

function signedOut(state) {
  state.status = 'anonymous';
  state.user = null;
  state.accessToken = null;
  state.expiresAt = null;
}

function setUser(state, action) {
  state.user = action.payload;
}

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    // The Axios layer refreshed the token by itself.
    sessionRefreshed: signedIn,
    // The refresh cookie stopped working (expired, revoked, logged out elsewhere).
    sessionExpired: function expire(state) {
      const wasSignedIn = state.status === 'authenticated';
      signedOut(state);
      state.expired = wasSignedIn;
    }
  },
  extraReducers: function build(builder) {
    builder
      .addCase(restoreSession.pending, function checking(state) { if (state.status === 'unknown') state.status = 'checking'; })
      .addCase(restoreSession.fulfilled, signedIn)
      .addCase(restoreSession.rejected, signedOut)
      .addCase(login.fulfilled, signedIn)
      .addCase(register.fulfilled, signedIn)
      .addCase(logout.fulfilled, signedOut)
      .addCase(logoutEverywhere.fulfilled, signedOut)
      .addCase(changePassword.fulfilled, signedIn)
      .addCase(updateProfile.fulfilled, setUser)
      .addCase(uploadAvatar.fulfilled, setUser)
      .addCase(removeAvatar.fulfilled, setUser);
  }
});

export const { sessionRefreshed, sessionExpired } = authSlice.actions;
export default authSlice.reducer;

export function selectAuth(state) { return state.auth; }
export function selectCurrentUser(state) { return state.auth.user; }
export function selectIsAuthenticated(state) { return state.auth.status === 'authenticated'; }
