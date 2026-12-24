/**
 * Reports: national MIS summary.
 */
const { buildSummary } = require('../services/report.service');
const { send } = require('../utils/http');

// GET /api/reports/summary -> national MIS/executive summary (JSON),
// powering the printable Reports screen. Requires login, same as the
// audit log, since it's a decision-maker view rather than public data.
async function summary(req, res) {
  return send(res, 200, buildSummary());
}

module.exports = { summary };
