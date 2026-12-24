/**
 * Report endpoints.
 */
const ctrl = require('../controllers/report.controller');
const { requireAuth } = require('../middleware/auth');

module.exports = function reportRoutes(router) {
  router.get('/api/reports/summary', requireAuth, ctrl.summary);
};
