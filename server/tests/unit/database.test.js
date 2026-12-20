import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isReplicaSetMember, hideCredentials, ReplicaSetError } from '../../src/config/database.js';

describe('database helpers', function suite() {
  it('tells a replica-set member from a standalone server by the hello reply', function replica() {
    assert.equal(isReplicaSetMember({ isWritablePrimary: true, setName: 'rs0' }), true);
    assert.equal(isReplicaSetMember({ isWritablePrimary: true }), false);
    assert.equal(isReplicaSetMember(null), false);
  });

  it('explains how to fix a standalone server', function message() {
    const error = new ReplicaSetError();
    assert.match(error.message, /replSetName: rs0/);
    assert.match(error.message, /rs\.initiate\(\)/);
  });

  it('hides credentials in a connection string before it is logged', function hide() {
    assert.equal(hideCredentials('mongodb+srv://app:s3cret@cluster0.x.mongodb.net/tripweave'), 'mongodb+srv://***@cluster0.x.mongodb.net/tripweave');
    assert.equal(hideCredentials('mongodb://127.0.0.1:27017/tripweave-dev'), 'mongodb://127.0.0.1:27017/tripweave-dev');
  });
});
