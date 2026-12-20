// Loads .env (if present) and exports the validated config.
// Every other module imports config from here, never process.env directly,
// so all environment rules live in one place (build-config.js).
import dotenv from 'dotenv';
import { buildConfig } from './build-config.js';

// quiet: dotenv 17+ prints a banner on every load, which would clutter test output.
// In tests .env is skipped on purpose: the developer's secrets and database
// must never leak into the test run.
if (process.env.NODE_ENV !== 'test') dotenv.config({ quiet: true });

let config;
try {
  config = buildConfig(process.env);
} catch (error) {
  // Fail fast with a readable list of what's wrong (lesson from Project 3:
  // the app should say what's wrong rather than start half-configured).
  console.error(error.message);
  process.exit(1);
}

export default config;
