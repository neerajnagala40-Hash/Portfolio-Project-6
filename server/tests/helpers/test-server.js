// Starts the real app on a random free port against the local tripweave-test
// database (a replica set, so transactions work), so integration tests send
// real HTTP requests with Node's fetch (instead of supertest, which isn't a
// course tool).
import appEvents from '../../src/services/events.js';
import http from 'node:http';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { createApp } from '../../src/app.js';
import { registerModels } from '../../src/models/index.js';
import { registerListeners } from '../../src/services/listeners.js';
import { attachSockets, detachSockets } from '../../src/sockets/index.js';

export async function startTestServer(options = {}) {
  registerModels();
  registerListeners();
  if (mongoose.connection.readyState !== 1) await connectDatabase();
  // Unique indexes must exist before tests rely on them, and collections must
  // exist before a transaction writes to them (MongoDB 7 can create them
  // inside a transaction, but an index build there would conflict).
  await Promise.all(Object.values(mongoose.models).map(async function prepare(model) {
    await model.createCollection();
    await model.syncIndexes();
  }));
  const app = createApp(options);
  const server = http.createServer(app);
  if (options.sockets) attachSockets(server);
  if (options.attach) options.attach(server, app);
  await new Promise(function listen(resolve) { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address();
  return {
    app,
    server,
    baseUrl: `http://127.0.0.1:${port}`,
    async close() {
      if (options.sockets) await detachSockets();
      if (options.detach) await options.detach();
      server.closeAllConnections();
      await new Promise(function closeServer(resolve) { server.close(resolve); });
      await appEvents.drain();
      await disconnectDatabase();
    }
  };
}

// Empties every collection (and GridFS) between tests: each test arranges its own data.
export async function clearDatabase() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map(function empty(collection) { return collection.deleteMany({}); }));
}
