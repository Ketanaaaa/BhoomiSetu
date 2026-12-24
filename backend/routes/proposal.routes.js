/**
 * Proposal endpoints. NOTE: /export is registered before /:id so it is not captured as an id.
 */
const ctrl = require('../controllers/proposal.controller');
const { requireRole } = require('../middleware/auth');

module.exports = function proposalRoutes(router) {
  router.get('/api/proposals', ctrl.list);
  router.get('/api/alerts', ctrl.alerts);
  router.get('/api/proposals/export', ctrl.exportCsv);
  router.post('/api/proposals', requireRole(['district'], 'Only a District Officer can submit a new proposal.'), ctrl.create);
  router.get('/api/proposals/:id', ctrl.show);
  router.post('/api/proposals/:id/advance', requireRole(['district'], 'Only a District Officer can advance a case to its next stage.'), ctrl.advance);
  router.patch('/api/proposals/:id/compliance', requireRole(['district'], 'Only a District Officer can update compliance details.'), ctrl.updateCompliance);
  router.get('/api/proposals/:id/similar', requireRole(['district', 'ministry'], 'Only officers can view proposal similarity analysis.'), ctrl.similar);
};
