/**
 * Precedent library endpoints.
 */
const ctrl = require('../controllers/precedent.controller');
const { requireAuth, requireRole } = require('../middleware/auth');

module.exports = function precedentRoutes(router) {
  router.get('/api/precedents', requireAuth, ctrl.list);
  router.post('/api/precedents', requireRole(['district', 'ministry'], 'Only District or Ministry accounts can add to the precedent library.'), ctrl.createPrecedent);
  router.get('/api/proposals/:id/precedents', requireAuth, ctrl.related);
};
