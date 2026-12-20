// One import that registers every model (tests, seed, server).
import { User } from './user.js';
import { RefreshToken } from './refresh-token.js';
import { Trip } from './trip.js';
import { Day } from './day.js';
import { Place } from './place.js';
import { CatalogPlace } from './catalog-place.js';
import { Invite } from './invite.js';
import { Activity } from './activity.js';
import { Expense } from './expense.js';
import { Settlement } from './settlement.js';
import { Balance } from './balance.js';

const models = { User, RefreshToken, Trip, Day, Place, CatalogPlace, Invite, Activity, Expense, Settlement, Balance };

export function registerModels() {
  return models;
}

export { User, RefreshToken, Trip, Day, Place, CatalogPlace, Invite, Activity, Expense, Settlement, Balance };
