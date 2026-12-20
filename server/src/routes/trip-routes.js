// Trips, days and places. Every route names the permission it needs;
// access() loads the trip behind the URL and checks the caller's role.
import express from 'express';
import { rejectInvalid } from '../validators/common.js';
import * as rules from '../validators/trip-validators.js';
import { access } from '../middleware/access.js';
import * as trips from '../controllers/trips-controller.js';
import * as days from '../controllers/days-controller.js';
import * as places from '../controllers/places-controller.js';
import * as catalog from '../controllers/catalog-controller.js';
import * as planning from '../controllers/planning-controller.js';
import * as expenses from '../controllers/expenses-controller.js';
import * as moneyRules from '../validators/money-validators.js';
import * as share from '../controllers/share-controller.js';
import { tokenRules } from '../validators/collab-validators.js';

export function createTripRouter() {
  const router = express.Router();
  router.get('/trips', trips.list);
  router.post('/trips', rules.createTripRules, rejectInvalid, trips.create);
  router.get('/trips/:tripId', rules.tripIdRules, rejectInvalid, access('trip', 'trip.view'), trips.get);
  router.patch('/trips/:tripId', rules.updateTripRules, rejectInvalid, access('trip', 'trip.update'), trips.update);
  router.delete('/trips/:tripId', rules.tripIdRules, rejectInvalid, access('trip', 'trip.delete'), trips.remove);

  router.patch('/days/:dayId', rules.updateDayRules, rejectInvalid, access('day', 'itinerary.edit'), days.update);
  router.get('/days/:dayId/route', rules.previewRouteRules, rejectInvalid, access('day', 'trip.view'), planning.previewRoute);
  router.post('/days/:dayId/route', rules.applyRouteRules, rejectInvalid, access('day', 'itinerary.edit'), planning.applyOptimisedRoute);
  router.get('/days/:dayId/schedule', rules.dayIdRules, rejectInvalid, access('day', 'trip.view'), planning.schedule);
  router.post('/days/:dayId/places', rules.createPlaceRules, rejectInvalid, access('day', 'itinerary.edit'), places.create);

  router.patch('/places/:placeId', rules.updatePlaceRules, rejectInvalid, access('place', 'itinerary.edit'), places.update);
  router.post('/places/:placeId/move', rules.movePlaceRules, rejectInvalid, access('place', 'itinerary.edit'), places.move);
  router.delete('/places/:placeId', rules.placeIdRules, rejectInvalid, access('place', 'itinerary.edit'), places.remove);

  router.get('/trips/:tripId/expenses', moneyRules.listExpensesRules, rejectInvalid, access('trip', 'expenses.view'), expenses.list);
  router.post('/trips/:tripId/expenses', moneyRules.createExpenseRules, rejectInvalid, access('trip', 'expenses.edit'), expenses.create);
  router.patch('/expenses/:expenseId', moneyRules.updateExpenseRules, rejectInvalid, access('expense', 'expenses.edit'), expenses.update);
  router.delete('/expenses/:expenseId', moneyRules.expenseIdRules, rejectInvalid, access('expense', 'expenses.edit'), expenses.remove);
  router.get('/trips/:tripId/balances', moneyRules.balancesRules, rejectInvalid, access('trip', 'expenses.view'), expenses.balances);
  router.post('/trips/:tripId/settlements', moneyRules.createSettlementRules, rejectInvalid, access('trip', 'expenses.edit'), expenses.createSettlement);
  router.get('/trips/:tripId/share', rules.tripIdRules, rejectInvalid, access('trip', 'share.manage'), share.get);
  router.post('/trips/:tripId/share', rules.tripIdRules, rejectInvalid, access('trip', 'share.manage'), share.create);
  router.delete('/trips/:tripId/share', rules.tripIdRules, rejectInvalid, access('trip', 'share.manage'), share.revoke);
  router.delete('/settlements/:settlementId', moneyRules.settlementIdRules, rejectInvalid, access('settlement', 'expenses.edit'), expenses.removeSettlement);
  return router;
}

// Before authentication: the public itinerary behind a share link.
export function createPublicShareRouter() {
  const router = express.Router();
  router.post('/share/view', tokenRules, rejectInvalid, share.view);
  return router;
}

// The catalogue is the same for everyone signed in (no trip involved).
export function createCatalogRouter() {
  const router = express.Router();
  router.get('/catalog/cities', catalog.cities);
  router.get('/catalog/search', rules.searchRules, rejectInvalid, planning.search);
  router.get('/catalog/places', rules.catalogListRules, rejectInvalid, catalog.list);
  router.get('/catalog/places/:catalogPlaceId', rules.catalogIdRules, rejectInvalid, catalog.get);
  return router;
}
