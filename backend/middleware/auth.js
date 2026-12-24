/**
 * Authentication / authorisation middleware.
 */
const { getCurrentUser } = require('../auth/session');
const { DEMO_RESET_ENABLED } = require('../config');
const { HttpError } = require('../utils/errors');

/** Attaches req.user (or null) from the session cookie. Never rejects. */
function authenticate(req) {
  req.user = getCurrentUser(req);
}

/** 401 unless a valid session exists. */
function requireAuth(req) {
  if (!req.user) throw new HttpError(401, 'Please log in to continue.');
}

/** 401 if logged out, 403 (with `message`) unless the user's role is in `roles`. */
function requireRole(roles, message) {
  return (req) => {
    requireAuth(req);
    if (!roles.includes(req.user.role)) throw new HttpError(403, message);
  };
}

/** 403 when demo reset has been switched off (production default). */
function requireDemoReset() {
  if (!DEMO_RESET_ENABLED) throw new HttpError(403, 'Demo reset is disabled on this server.');
}

const ROLES = { DISTRICT: 'district', MINISTRY: 'ministry', CITIZEN: 'citizen', ADMIN: 'admin' };

module.exports = { authenticate, requireAuth, requireRole, requireDemoReset, ROLES };
