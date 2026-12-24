/**
 * Cookie helpers (HttpOnly / SameSite / Secure flags in one place).
 */
const { IS_PRODUCTION } = require('../config');

// Centralizes cookie flags so every Set-Cookie header (session, OAuth
// state) gets the same HttpOnly/SameSite/Secure treatment instead of six
// hand-typed copies drifting out of sync.
function cookieString(name, value, maxAgeSeconds) {
  const secure = IS_PRODUCTION ? '; Secure' : '';
  return `${name}=${value}; HttpOnly; Path=/; SameSite=Lax${secure}; Max-Age=${maxAgeSeconds}`;
}

function parseCookies(req) {
  const cookies = {};
  const header = req.headers.cookie;
  if (!header) return cookies;
  for (const pair of header.split(';')) {
    const index = pair.indexOf('=');
    if (index === -1) continue;
    try { cookies[pair.slice(0, index).trim()] = decodeURIComponent(pair.slice(index + 1).trim()); } catch { /* ignore malformed cookie */ }
  }
  return cookies;
}

module.exports = { cookieString, parseCookies };
