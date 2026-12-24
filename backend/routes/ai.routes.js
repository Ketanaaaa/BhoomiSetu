/**
 * AI auditor + assistant endpoints.
 */
const ctrl = require('../controllers/ai.controller');
const { requireRole } = require('../middleware/auth');

module.exports = function aiRoutes(router) {
  router.get('/api/ai/overview', requireRole(['district', 'ministry'], 'Only officers can view AI assessments.'), ctrl.overview);
  router.get('/api/proposals/:id/ai-assessments', requireRole(['district', 'ministry'], 'Only officers can view AI assessments.'), ctrl.list);
  router.post('/api/proposals/:id/ai-assessment', requireRole(['district'], 'Only a District Officer can run an AI assessment.'), ctrl.run);
  router.get('/api/ai-assessments/:id', requireRole(['district', 'ministry'], 'Only officers can view AI assessments.'), ctrl.showAssessment);
  router.patch('/api/ai-findings/:id(\\d+)', requireRole(['district'], 'Only a District Officer can review AI findings.'), ctrl.reviewFinding);
  router.post('/api/proposals/:id/assistant', requireRole(['district', 'ministry'], 'Only officers can use the assistant.'), ctrl.chat);
};
