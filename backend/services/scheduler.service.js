/**
 * Background jobs.
 */
const { pruneSessions } = require('../auth/session');
const { scanForRiskNotifications } = require('./notification.service');

const HOUR_MS = 60 * 60 * 1000;
const RISK_SCAN_MS = 15 * 60 * 1000;

// Hourly expired-session cleanup; re-scan every 15 minutes (and once at
// startup) for cases that newly crossed their stage's risk threshold.
// scanForRiskNotifications() is idempotent (risk_notified table).
function startScheduler() {
  setInterval(pruneSessions, HOUR_MS);
  pruneSessions();
  setInterval(scanForRiskNotifications, RISK_SCAN_MS);
  scanForRiskNotifications();
}

module.exports = { startScheduler };
