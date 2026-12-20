import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mayHaveSession, rememberSession } from '../src/lib/session-hint.js';
import { createStore } from '../src/app/store.js';
import { restoreSession } from '../src/features/auth/authSlice.js';

// A minimal in-memory localStorage for Node.
function fakeStorage() {
  const data = new Map();
  return {
    getItem: function getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem: function setItem(key, value) { data.set(key, String(value)); },
    removeItem: function removeItem(key) { data.delete(key); },
    data
  };
}

describe('session hint', function suite() {
  let original;
  beforeEach(function install() { original = globalThis.localStorage; globalThis.localStorage = fakeStorage(); });
  afterEach(function restore() { globalThis.localStorage = original; });

  it('starts empty, is set on sign-in and cleared on sign-out, and stores only a flag', function flag() {
    assert.equal(mayHaveSession(), false);
    rememberSession(true);
    assert.equal(mayHaveSession(), true);
    assert.deepEqual([...globalThis.localStorage.data.values()], ['1']);
    rememberSession(false);
    assert.equal(mayHaveSession(), false);
  });

  it('skips the refresh request for a first-time visitor', async function noRequest() {
    const store = createStore();
    const result = await store.dispatch(restoreSession());
    assert.equal(result.payload.code, 'NO_SESSION');
    assert.equal(store.getState().auth.status, 'anonymous');
  });

  it('tries the refresh when storage is unavailable (old behaviour)', function noStorage() {
    globalThis.localStorage = undefined;
    assert.equal(mayHaveSession(), true);
  });
});
