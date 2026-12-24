/**
 * Health + UI config.
 */
const ctrl = require('../controllers/system.controller');

module.exports = function systemRoutes(router) {
  router.get('/api/health', ctrl.health);
  router.get('/api/config', ctrl.config);
};
