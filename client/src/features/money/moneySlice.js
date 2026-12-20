// The Money tab's state: expenses, balances, settle-up suggestions and
// recorded payments for the open trip, plus the owner's share-link status.
// Every write returns the new balances from the server (computed inside the
// same transaction), so the client never adds money up itself; socket
// events from other members carry the same balances.
import { createSlice, createSelector } from '@reduxjs/toolkit';
import { http } from '../../api/http.js';
import { apiThunk } from '../../lib/api-thunk.js';
import { tripClosed, tripEventReceived } from '../itinerary/itinerarySlice.js';
import { upsertExpense, sortExpenses, summarise } from './money-logic.js';

export const fetchMoney = apiThunk('money/fetch', async function getMoney(tripId) {
  const [expenses, balances] = await Promise.all([
    http.get(`/trips/${tripId}/expenses`),
    http.get(`/trips/${tripId}/balances`)
  ]);
  return { tripId, expenses: expenses.data.expenses, ...balances.data };
});

export const addExpense = apiThunk('money/addExpense', async function postExpense({ tripId, fields }) {
  return (await http.post(`/trips/${tripId}/expenses`, fields)).data;
});

export const editExpense = apiThunk('money/editExpense', async function patchExpense({ expenseId, fields }) {
  return (await http.patch(`/expenses/${expenseId}`, fields)).data;
});

export const deleteExpense = apiThunk('money/deleteExpense', async function removeExpense(expenseId) {
  return { expenseId, ...(await http.delete(`/expenses/${expenseId}`)).data };
});

export const recordSettlement = apiThunk('money/recordSettlement', async function postSettlement({ tripId, fields }) {
  return (await http.post(`/trips/${tripId}/settlements`, fields)).data;
});

export const removeSettlement = apiThunk('money/removeSettlement', async function deleteSettlement(settlementId) {
  return { settlementId, ...(await http.delete(`/settlements/${settlementId}`)).data };
});

export const fetchShare = apiThunk('money/fetchShare', async function getShare(tripId) {
  return (await http.get(`/trips/${tripId}/share`)).data.share;
});

export const createShare = apiThunk('money/createShare', async function postShare(tripId) {
  return (await http.post(`/trips/${tripId}/share`)).data.share;
});

export const revokeShare = apiThunk('money/revokeShare', async function deleteShare(tripId) {
  await http.delete(`/trips/${tripId}/share`);
  return tripId;
});

const initialState = {
  tripId: null,
  status: 'idle',
  error: null,
  expenses: [],
  balances: [],
  suggestions: [],
  settlements: [],
  // The link itself is only known right after creating it (stored hashed).
  share: { enabled: false, createdAt: null, url: null, status: 'idle' }
};

function setBalances(state, payload) {
  if (payload.balances) state.balances = payload.balances;
  if (payload.suggestions) state.suggestions = payload.suggestions;
}

const moneySlice = createSlice({
  name: 'money',
  initialState,
  reducers: {},
  extraReducers: function build(builder) {
    builder
      .addCase(fetchMoney.pending, function loading(state, action) {
        if (state.tripId !== action.meta.arg) Object.assign(state, initialState, { tripId: action.meta.arg });
        state.status = 'loading';
      })
      .addCase(fetchMoney.fulfilled, function loaded(state, action) {
        if (action.payload.tripId !== state.tripId) return;
        state.status = 'ready';
        state.error = null;
        state.expenses = sortExpenses(action.payload.expenses);
        state.settlements = action.payload.settlements;
        setBalances(state, action.payload);
      })
      .addCase(fetchMoney.rejected, function failed(state, action) {
        state.status = 'error';
        state.error = action.payload;
      })
      .addCase(addExpense.fulfilled, function added(state, action) {
        state.expenses = upsertExpense(state.expenses, action.payload.expense);
        setBalances(state, action.payload);
      })
      .addCase(editExpense.fulfilled, function edited(state, action) {
        state.expenses = upsertExpense(state.expenses, action.payload.expense);
        setBalances(state, action.payload);
      })
      .addCase(deleteExpense.fulfilled, function deleted(state, action) {
        state.expenses = state.expenses.filter(function others(e) { return e.id !== action.payload.expenseId; });
        setBalances(state, action.payload);
      })
      .addCase(recordSettlement.fulfilled, function settled(state, action) {
        state.settlements = [action.payload.settlement, ...state.settlements.filter(function others(s) { return s.id !== action.payload.settlement.id; })];
        setBalances(state, action.payload);
      })
      .addCase(removeSettlement.fulfilled, function undone(state, action) {
        state.settlements = state.settlements.filter(function others(s) { return s.id !== action.payload.settlementId; });
        setBalances(state, action.payload);
      })
      .addCase(fetchShare.fulfilled, function shareLoaded(state, action) {
        state.share = { ...action.payload, url: state.share.url, status: 'ready' };
      })
      .addCase(createShare.fulfilled, function shareCreated(state, action) {
        state.share = { ...action.payload, status: 'ready' };
      })
      .addCase(revokeShare.fulfilled, function shareRevoked(state) {
        state.share = { enabled: false, createdAt: null, url: null, status: 'ready' };
      })
      // Another member changed money: the event carries the new balances.
      .addCase(tripEventReceived, function live(state, action) {
        const { tripId, type, payload } = action.payload;
        if (tripId !== state.tripId) return;
        switch (type) {
          case 'expense.created':
          case 'expense.updated':
            state.expenses = upsertExpense(state.expenses, payload.expense);
            setBalances(state, payload);
            break;
          case 'expense.deleted':
            state.expenses = state.expenses.filter(function others(e) { return e.id !== payload.expenseId; });
            setBalances(state, payload);
            break;
          case 'settlement.created':
            state.settlements = [payload.settlement, ...state.settlements.filter(function others(s) { return s.id !== payload.settlement.id; })];
            setBalances(state, payload);
            break;
          case 'settlement.deleted':
            state.settlements = state.settlements.filter(function others(s) { return s.id !== payload.settlementId; });
            setBalances(state, payload);
            break;
          case 'share.changed':
            // Another owner made a new link: ours stopped working.
            state.share = { enabled: payload.enabled, createdAt: payload.enabled ? new Date().toISOString() : null, url: null, status: 'ready' };
            break;
          default:
        }
      })
      .addCase(tripClosed, function closed() { return initialState; });
  }
});

export default moneySlice.reducer;

export function selectMoney(state) { return state.money; }

export const selectMoneySummary = createSelector(
  [function expenses(state) { return state.money.expenses; }],
  summarise
);
