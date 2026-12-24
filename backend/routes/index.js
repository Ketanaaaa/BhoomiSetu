/**
 * Route table: wires every *.routes.js into one router.
 */
const { Router } = require('../utils/router');

const router = new Router();

// Order matters only where patterns overlap (see proposal.routes.js).
[
  require('./system.routes'),
  require('./auth.routes'),
  require('./proposal.routes'),
  require('./report.routes'),
  require('./notification.routes'),
  require('./audit.routes'),
  require('./document.routes'),
  require('./objection.routes'),
  require('./precedent.routes'),
  require('./ai.routes'),
  require('./admin.routes'),
].forEach((register) => register(router));

module.exports = router;
