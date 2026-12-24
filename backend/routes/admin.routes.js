/**
 * Admin / demo endpoints.
 */
const ctrl = require('../controllers/admin.controller');
const { requireAuth, requireDemoReset, requireRole } = require('../middleware/auth');

module.exports = function adminRoutes(router) {
  router.post('/api/admin/import', requireRole(['admin'], 'Only an administrator can import government data.'), ctrl.importData);
  router.post('/api/reset', requireAuth, requireDemoReset, requireRole(['district', 'admin'], 'Only a District Officer or administrator can reset demo data.'), ctrl.resetDemo);
};
