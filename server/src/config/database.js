// MongoDB connection through Mongoose.
// Every external call needs a timeout (lesson from Project 3): without
// serverSelectionTimeoutMS a missing database makes start-up hang silently.
import mongoose from 'mongoose';
import config from './index.js';
import logger from './logger.js';

// Strict query filters: unknown fields in a filter are dropped, not passed to MongoDB.
mongoose.set('strictQuery', true);

let listenersAdded = false;

export class ReplicaSetError extends Error {
  constructor() {
    super([
      'MongoDB is not running as a replica set, and TripWeave needs one for transactions',
      '(invites, expenses, settlements and trip deletion are all-or-nothing).',
      'Local fix (once): add to mongod.conf',
      '  replication:',
      '    replSetName: rs0',
      'restart MongoDB, run rs.initiate() in mongosh, and add ?replicaSet=rs0 to the URI.',
      'Atlas clusters (even the free M0) are already replica sets.'
    ].join('\n'));
    this.name = 'ReplicaSetError';
  }
}

export function hideCredentials(uri) {
  return uri.replace(/\/\/([^@/]+)@/, '//***@');
}

// Pure check on the "hello" reply, so it is unit-tested without a database:
// a replica-set member reports setName; a standalone server doesn't.
export function isReplicaSetMember(hello) {
  return Boolean(hello && typeof hello.setName === 'string' && hello.setName.length > 0);
}

export async function connectDatabase(uri = config.mongoUri) {
  if (!listenersAdded) {
    listenersAdded = true;
    mongoose.connection.on('disconnected', function onDisconnected() {
      logger.warn('MongoDB disconnected');
    });
    mongoose.connection.on('reconnected', function onReconnected() {
      logger.info('MongoDB reconnected');
    });
    mongoose.connection.on('error', function onError(error) {
      logger.error('MongoDB connection error', { error: error.message });
    });
  }
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    // Index builds on start-up keep the unique indexes in place on a fresh
    // Atlas database; the collections are small.
    autoIndex: true
  });

  // Checked now, not at the first invite: a standalone server would accept
  // every ordinary write and only fail when a transaction starts, which is
  // much harder to trace back to the setup.
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!isReplicaSetMember(hello)) {
    await mongoose.disconnect();
    throw new ReplicaSetError();
  }
  logger.info('MongoDB connected', { database: hideCredentials(uri), replicaSet: hello.setName });
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

// 0 disconnected, 1 connected, 2 connecting, 3 disconnecting.
export function databaseState() {
  const states = ['down', 'up', 'connecting', 'disconnecting'];
  return states[mongoose.connection.readyState] || 'unknown';
}
