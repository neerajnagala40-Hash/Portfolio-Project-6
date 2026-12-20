// Counts failed attempts per key inside a fixed time window (pure: the clock
// is passed in, so tests can move time without waiting).
// Used for login protection instead of express-rate-limit (not a course tool).
// Limitation: counters live in this process's memory, so they reset on restart
// and aren't shared between instances. One PM2 process is fine (B14); several
// would need a shared store such as Redis (documented in the guide).
export default class AttemptLimiter {
  constructor({ maxFailures, windowMs, now = Date.now, maxKeys = 10_000 }) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.now = now;
    this.maxKeys = maxKeys;
    this.entries = new Map();
  }

  // Returns { blocked, retryAfterSeconds, remaining }.
  check(key) {
    const entry = this.liveEntry(key);
    if (!entry || entry.failures < this.maxFailures) {
      return { blocked: false, retryAfterSeconds: 0, remaining: this.maxFailures - (entry ? entry.failures : 0) };
    }
    const retryAfterMs = entry.windowStart + this.windowMs - this.now();
    return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)), remaining: 0 };
  }

  recordFailure(key) {
    let entry = this.liveEntry(key);
    if (!entry) {
      if (this.entries.size >= this.maxKeys) this.prune();
      entry = { failures: 0, windowStart: this.now() };
      this.entries.set(key, entry);
    }
    entry.failures += 1;
    return this.check(key);
  }

  reset(key) {
    this.entries.delete(key);
  }

  // Drops expired windows; if memory is still full (an attack with many keys),
  // the oldest entries go first (a Map keeps insertion order).
  prune() {
    for (const [key, entry] of this.entries) {
      if (this.isExpired(entry)) this.entries.delete(key);
    }
    while (this.entries.size >= this.maxKeys) {
      this.entries.delete(this.entries.keys().next().value);
    }
  }

  liveEntry(key) {
    const entry = this.entries.get(key);
    if (entry && this.isExpired(entry)) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  isExpired(entry) {
    return this.now() - entry.windowStart >= this.windowMs;
  }
}
