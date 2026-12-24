/**
 * Objection endpoints.
 */
const ctrl = require('../controllers/objection.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

module.exports = function objectionRoutes(router) {
  router.get('/api/proposals/:id/objections', requireAuth, ctrl.list);
  router.post('/api/proposals/:id/objections', ctrl.fileObjection);
  router.patch('/api/objections/:id(\\d+)', requireRole(['district', 'ministry'], 'Only District or Ministry accounts can update an objection.'), ctrl.update);
};
