/**
 * Dependency-free, in-memory rate limiting.
 *
 * NOTE: state is per process. On Vercel each warm instance keeps its own
 * counters, which still slows brute force considerably. For multi-instance
 * production traffic, back this with a shared store (e.g. Redis/Upstash).
 */

const { sendProblem } = require('../problem');
const { logSecurityEvent } = require('../security/audit-logger');

function isDisabled() {
  return process.env.RATE_LIMIT_DISABLED === '1' && process.env.NODE_ENV !== 'production';
}

function tooManyRequests(req, res, retryAfterSeconds, reason) {
  res.set('Retry-After', String(retryAfterSeconds));
  logSecurityEvent({
    event: 'rate_limit.exceeded',
    actorId: (req.principal && req.principal.subject) || 'anonymous',
    method: req.method,
    path: req.originalUrl || req.path,
    result: 'denied',
    reason,
    requestId: req.id
  });
  return sendProblem(res, {
    status: 429,
    type: 'https://api.library.example/problems/too-many-requests',
    title: 'Too many requests',
    detail: `Too many attempts. Please try again in ${Math.ceil(retryAfterSeconds / 60)} minute(s).`
  });
}

/**
 * Fixed-window limiter: at most `max` requests per `windowMs` per key.
 */
function rateLimit({ name, windowMs, max, key = (req) => req.ip }) {
  const buckets = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
  }, windowMs);
  if (sweep.unref) sweep.unref();

  return function rateLimitMiddleware(req, res, next) {
    if (isDisabled()) return next();

    const now = Date.now();
    const k = String(key(req) || 'unknown');
    let bucket = buckets.get(k);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(k, bucket);
    }
    bucket.count += 1;

    const resetSeconds = Math.ceil((bucket.resetAt - now) / 1000);
    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(Math.max(0, max - bucket.count)));
    res.set('RateLimit-Reset', String(resetSeconds));

    if (bucket.count > max) return tooManyRequests(req, res, resetSeconds, name);
    return next();
  };
}

/**
 * Tracks failed logins per account and locks the account temporarily
 * after `maxFailures` within `windowMs`.
 */
function createFailureTracker({ maxFailures = 5, windowMs = 15 * 60 * 1000, lockMs = 15 * 60 * 1000 } = {}) {
  const entries = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, e] of entries) {
      if ((e.lockedUntil || 0) <= now && e.firstAt + windowMs <= now) entries.delete(k);
    }
  }, windowMs);
  if (sweep.unref) sweep.unref();

  return {
    /** seconds remaining on the lock, or 0 if not locked */
    lockedFor(key) {
      if (isDisabled()) return 0;
      const e = entries.get(key);
      const now = Date.now();
      return e && e.lockedUntil && e.lockedUntil > now ? Math.ceil((e.lockedUntil - now) / 1000) : 0;
    },
    recordFailure(key) {
      const now = Date.now();
      let e = entries.get(key);
      if (!e || e.firstAt + windowMs <= now) {
        e = { count: 0, firstAt: now, lockedUntil: 0 };
        entries.set(key, e);
      }
      e.count += 1;
      if (e.count >= maxFailures) e.lockedUntil = now + lockMs;
    },
    reset(key) {
      entries.delete(key);
    }
  };
}

module.exports = { rateLimit, createFailureTracker, tooManyRequests };
