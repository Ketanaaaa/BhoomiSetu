/**
 * Document endpoints.
 */
const ctrl = require('../controllers/document.controller');
const { requireRole } = require('../middleware/auth');

module.exports = function documentRoutes(router) {
  router.get('/api/proposals/:id/documents', requireRole(['district', 'ministry'], 'Only officers can view uploaded documents.'), ctrl.list);
  router.post('/api/proposals/:id/documents', requireRole(['district'], 'Only a District Officer can upload documents.'), ctrl.upload);
  router.get('/api/documents/:id(\\d+)/download', requireRole(['district', 'ministry'], 'Only officers can open uploaded documents.'), ctrl.download);
};
