// One import that registers every model (tests, seed, server).
import { User } from './user.js';
import { RefreshToken } from './refresh-token.js';
import { Trip } from './trip.js';
import { Day } from './day.js';
import { Place } from './place.js';
import { CatalogPlace } from './catalog-place.js';

const models = { User, RefreshToken, Trip, Day, Place, CatalogPlace };

export function registerModels() {
  return models;
}

export { User, RefreshToken, Trip, Day, Place, CatalogPlace };
