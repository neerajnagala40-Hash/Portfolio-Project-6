// One import that registers every model (tests, seed, server).
import { User } from './user.js';
import { RefreshToken } from './refresh-token.js';

const models = { User, RefreshToken };

export function registerModels() {
  return models;
}

export { User, RefreshToken };
