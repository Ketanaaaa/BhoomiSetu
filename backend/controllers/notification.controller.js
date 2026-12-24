/**
 * Notifications for the signed-in user.
 */
const { getNotificationsForUser, notifReadUpsert } = require('../services/notification.service');
const { query, send } = require('../utils/http');

// GET /api/notifications -> the current user's notifications: anything
// addressed to their user id, or broadcast to their role, or broadcast
// to everyone. Pass ?unread=1 to get only unread ones (used for the
// sidebar bell's badge count).
async function list(req, res) {
  const user = req.user;
  return send(res, 200, getNotificationsForUser(user, { unreadOnly: query(req).unread === '1' }));
}

// POST /api/notifications/read-all -> mark every currently-visible
// notification read for this user. Checked before the single-id route
// below since it doesn't match that route's \d+ pattern anyway, but
// being explicit keeps the ordering obvious.
async function readAll(req, res) {
  const user = req.user;
  const now = new Date().toISOString();
  for (const n of getNotificationsForUser(user, { unreadOnly: true })) {
    notifReadUpsert.run(n.id, user.id, now);
  }
  return send(res, 200, { ok: true });
}

// POST /api/notifications/:id/read -> mark one notification read
async function readOne(req, res) {
  const user = req.user;
  notifReadUpsert.run(Number(req.params.id), user.id, new Date().toISOString());
  return send(res, 200, { ok: true });
}

module.exports = { list, readAll, readOne };
