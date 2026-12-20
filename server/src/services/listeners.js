// Registers every event listener once (server start, tests).
import { registerActivityListener } from './activity.js';

export function registerListeners() {
  registerActivityListener();
}
