/**
 * Audit log endpoint.
 */
const ctrl = require('../controllers/audit.controller');
const { requireRole } = require('../middleware/auth');

module.exports = function auditRoutes(router) {
  router.get('/api/audit', requireRole(['district', 'ministry', 'admin'], 'The activity log is available to officers only.'), ctrl.list);
};
