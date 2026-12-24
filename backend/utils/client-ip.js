/**
 * Client IP resolution that honours TRUST_PROXY_HOPS.
 */
const { TRUST_PROXY_HOPS } = require('../config');

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (TRUST_PROXY_HOPS > 0 && forwarded) {
    const parts = String(forwarded).split(',').map(x => x.trim()).filter(Boolean);
    const ip = parts[Math.max(0, parts.length - TRUST_PROXY_HOPS)];
    if (ip) return ip;
  }
  return req.socket.remoteAddress || 'unknown';
}

module.exports = { getClientIp };
