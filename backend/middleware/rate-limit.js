/**
 * In-memory sliding-window rate limiters (auth endpoints, assistant questions).
 */
const { getClientIp } = require('../utils/client-ip');
const { HttpError } = require('../utils/errors');

// Simple in-memory sliding-window rate limiter for the login/register
// endpoints, keyed by client IP + action. No external store needed for a
// single-process deployment; the bucket map is pruned opportunistically
// once it grows past 1000 entries so a long-running server doesn't leak
// memory from one-off/abandoned IPs.
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

const AUTH_RATE_LIMITS = { login: 10, register: 5, verify: 20, resend: 5 };

const authRateLimitBuckets = new Map();

// Returns 0 if the request is within its limit (and records this attempt),
// or the number of seconds to wait before retrying if it isn't.
function checkAuthRateLimit(req, action) {
  const now = Date.now();
  const key = `${action}:${getClientIp(req)}`;
  const existing = authRateLimitBuckets.get(key) || [];
  const recent = existing.filter(timestamp => now - timestamp < AUTH_RATE_LIMIT_WINDOW_MS);
  if (recent.length >= AUTH_RATE_LIMITS[action]) {
    authRateLimitBuckets.set(key, recent);
    return Math.max(1, Math.ceil((AUTH_RATE_LIMIT_WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  authRateLimitBuckets.set(key, recent);
  if (authRateLimitBuckets.size > 1000) {
    for (const [bucketKey, timestamps] of authRateLimitBuckets) {
      if (!timestamps.some(timestamp => now - timestamp < AUTH_RATE_LIMIT_WINDOW_MS)) {
        authRateLimitBuckets.delete(bucketKey);
      }
    }
  }
  return 0;
}

// Per-user cap on assistant questions (each one is a paid model call).
const ASSISTANT_RATE_LIMIT = 20;                 // questions

const ASSISTANT_RATE_WINDOW_MS = 10 * 60 * 1000; // per 10 minutes

const assistantBuckets = new Map();

function checkAssistantRateLimit(userId) {
  const now = Date.now();
  const recent = (assistantBuckets.get(userId) || []).filter(t => now - t < ASSISTANT_RATE_WINDOW_MS);
  if (recent.length >= ASSISTANT_RATE_LIMIT) {
    assistantBuckets.set(userId, recent);
    return Math.max(1, Math.ceil((ASSISTANT_RATE_WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  assistantBuckets.set(userId, recent);
  return 0;
}

/** Route middleware: rejects with 429 + Retry-After once the limit for `action` is hit. */
function rateLimit(action, message) {
  return (req) => {
    const retryAfter = checkAuthRateLimit(req, action);
    if (retryAfter) throw new HttpError(429, message, {}, { 'Retry-After': String(retryAfter) });
  };
}

module.exports = { rateLimit, checkAuthRateLimit, checkAssistantRateLimit };
