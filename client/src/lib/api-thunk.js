// Every API thunk has the same shape: call the API and return the data, or
// reject with { status, code, message, details } for the UI to show.
import { createAsyncThunk } from '@reduxjs/toolkit';
import { describeError } from '../api/http.js';

export function apiThunk(type, request) {
  return createAsyncThunk(type, async function run(arg, thunkApi) {
    try {
      return await request(arg, thunkApi);
    } catch (error) {
      return thunkApi.rejectWithValue(describeError(error));
    }
  });
}
