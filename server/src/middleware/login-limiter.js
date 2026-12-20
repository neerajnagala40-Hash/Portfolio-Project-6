// Login protection (brief: "rate-limit-style protection on login attempts
// implemented with simple middleware"). Two counters:
//  - per IP + email: 5 failures in 15 minutes locks that pair (guessing one account)
//  - per IP: 30 failures in 15 minutes (trying many accounts from one address)
// A correct password clears the IP + email counter.
import AttemptLimiter from '../lib/attempt-limiter.js';

const WINDOW_MS = 15 * 60 * 1000;

export function createLoginLimiter({ maxPerAccount = 5, maxPerIp = 30, now } = {}) {
  const perAccount = new AttemptLimiter({ maxFailures: maxPerAccount, windowMs: WINDOW_MS, now });
  const perIp = new AttemptLimiter({ maxFailures: maxPerIp, windowMs: WINDOW_MS, now });

  function keys(req, email) {
    const ip = req.ip || 'unknown';
    return { account: `${ip}|${String(email || '').toLowerCase()}`, ip };
  }

  return {
    // Returns 0 if allowed, otherwise the seconds to wait.
    retryAfter(req, email) {
      const { account, ip } = keys(req, email);
      const a = perAccount.check(account);
      const b = perIp.check(ip);
      return Math.max(a.blocked ? a.retryAfterSeconds : 0, b.blocked ? b.retryAfterSeconds : 0);
    },
    failed(req, email) {
      const { account, ip } = keys(req, email);
      perAccount.recordFailure(account);
      perIp.recordFailure(ip);
    },
    succeeded(req, email) {
      perAccount.reset(keys(req, email).account);
    }
  };
}

export function minutesText(seconds) {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? 'a minute' : `${minutes} minutes`;
}
