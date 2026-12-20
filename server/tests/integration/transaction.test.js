// Proves the foundation every multi-document write relies on (B3): on the
// local replica set, a transaction either commits all of its writes or none.
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, clearDatabase } from '../helpers/test-server.js';
import { runInTransaction } from '../../src/services/transaction.js';
import { User } from '../../src/models/index.js';

describe('runInTransaction', function suite() {
  let server;
  before(async function start() { server = await startTestServer(); });
  after(async function stop() { await server.close(); });
  beforeEach(clearDatabase);

  it('commits every write together and returns the work\'s result', async function commits() {
    const result = await runInTransaction(async function work(session) {
      await User.create([{ name: 'Ana', email: 'ana@example.com', password: 'password123' }], { session });
      await User.create([{ name: 'Ben', email: 'ben@example.com', password: 'password123' }], { session });
      return 'done';
    });
    assert.equal(result, 'done');
    assert.equal(await User.countDocuments(), 2);
  });

  it('writes nothing when the work fails half-way (rollback)', async function rollsBack() {
    await assert.rejects(runInTransaction(async function work(session) {
      await User.create([{ name: 'Ana', email: 'ana@example.com', password: 'password123' }], { session });
      throw new Error('failure after the first write');
    }), /failure after the first write/);
    assert.equal(await User.countDocuments(), 0);
  });

  it('keeps uncommitted writes invisible to readers outside the transaction', async function isolation() {
    await runInTransaction(async function work(session) {
      await User.create([{ name: 'Ana', email: 'ana@example.com', password: 'password123' }], { session });
      assert.equal(await User.countDocuments(), 0, 'outside the session nothing is visible yet');
      assert.equal(await User.countDocuments().session(session), 1);
    });
    assert.equal(await User.countDocuments(), 1);
  });
});
