/**
 * Notification endpoints.
 */
const ctrl = require('../controllers/notification.controller');
const { requireAuth } = require('../middleware/auth');

module.exports = function notificationRoutes(router) {
  router.get('/api/notifications', requireAuth, ctrl.list);
  router.post('/api/notifications/read-all', requireAuth, ctrl.readAll);
  router.post('/api/notifications/:id(\\d+)/read', requireAuth, ctrl.readOne);
};
