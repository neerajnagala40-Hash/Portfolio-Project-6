// Production entry point: connect to MongoDB, then start listening.
// The database comes first so the app never accepts requests it can't serve.
import appEvents from './services/events.js';
import http from 'node:http';
import config from './config/index.js';
import logger from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { createApp } from './app.js';
import { verifyEmailTransport } from './services/email.js';
import { syncCatalog } from './services/catalog.js';
import { rebuildSearchIndex } from './services/search-index.js';
import { registerListeners } from './services/listeners.js';
import { attachSockets, detachSockets } from './sockets/index.js';
import { startReminderJob, stopReminderJob } from './services/reminder-job.js';

async function start() {
  try {
    await connectDatabase();
  } catch (error) {
    logger.error(error.name === 'ReplicaSetError' ? error.message : 'Could not connect to MongoDB. Is it running, and is MONGODB_URI right?', { error: error.message });
    process.exit(1);
  }

  try {
    const catalog = await syncCatalog();
    const indexed = await rebuildSearchIndex();
    logger.info('Places catalogue ready', { ...catalog, indexed });
  } catch (error) {
    // The app still works without a fresh catalogue (trips, expenses), so
    // this is logged loudly but doesn't stop start-up.
    logger.error('Could not sync the places catalogue', { error: error.message });
  }

  registerListeners();
  const app = createApp();
  const server = http.createServer(app);
  attachSockets(server);
  // Not awaited: a slow SMTP server must not delay start-up; the result is logged.
  if (config.isProduction) verifyEmailTransport();

  // host undefined = every interface (development); 127.0.0.1 on EC2.
  server.listen(config.port, config.host || undefined, function onListening() {
    logger.info(`TripWeave API listening on ${config.appUrl} (${config.env})`);
    startReminderJob();
  });

  // PM2 (reload/stop) and Render both send SIGINT/SIGTERM before stopping the
  // process; finishing open requests and closing the database cleanly avoids
  // cut-off responses.
  function shutdown(signal) {
    logger.info(`${signal} received, shutting down`);
    // Closing Socket.io first ends the long-lived connections, which would
    // otherwise keep server.close() waiting.
    stopReminderJob();
    detachSockets();
    server.close(async function onClosed() {
      // Activity rows and emails started by the last requests finish first.
      await appEvents.drain();
      await disconnectDatabase();
      process.exit(0);
    });
    // Don't wait forever for keep-alive connections.
    setTimeout(function forceExit() { process.exit(1); }, 10_000).unref();
  }
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

process.on('unhandledRejection', function onUnhandledRejection(reason) {
  logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason.stack : String(reason) });
});

start();
