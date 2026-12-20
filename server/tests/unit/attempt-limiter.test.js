import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import AttemptLimiter from '../../src/lib/attempt-limiter.js';

describe('AttemptLimiter', function suite() {
  let time;
  let limiter;
  function now() { return time; }

  beforeEach(function setup() {
    time = 1_000_000;
    limiter = new AttemptLimiter({ maxFailures: 3, windowMs: 60_000, now });
  });

  it('allows attempts until the limit is reached', function test() {
    assert.equal(limiter.check('a').blocked, false);
    limiter.recordFailure('a');
    limiter.recordFailure('a');
    assert.deepEqual(limiter.check('a'), { blocked: false, retryAfterSeconds: 0, remaining: 1 });
    const third = limiter.recordFailure('a');
    assert.equal(third.blocked, true);
  });

  it('reports how long to wait, counted from the first failure', function test() {
    limiter.recordFailure('a');
    time += 20_000;
    limiter.recordFailure('a');
    limiter.recordFailure('a');
    assert.equal(limiter.check('a').retryAfterSeconds, 40);
  });

  it('unblocks when the window has passed', function test() {
    for (let i = 0; i < 3; i += 1) limiter.recordFailure('a');
    time += 60_000;
    assert.equal(limiter.check('a').blocked, false);
    assert.equal(limiter.check('a').remaining, 3);
  });

  it('keeps keys separate and resets on success', function test() {
    for (let i = 0; i < 3; i += 1) limiter.recordFailure('a');
    assert.equal(limiter.check('b').blocked, false);
    limiter.reset('a');
    assert.equal(limiter.check('a').blocked, false);
  });

  it('never holds more than maxKeys entries', function test() {
    const small = new AttemptLimiter({ maxFailures: 3, windowMs: 60_000, now, maxKeys: 100 });
    for (let i = 0; i < 1000; i += 1) small.recordFailure('key' + i);
    assert.ok(small.entries.size <= 100);
  });
});
