/**
 * Audit trail writer.
 */
const db = require('../database/connection');

const logStmt = db.prepare(`
  INSERT INTO audit_log (timestamp, user_id, username, role, action, proposal_id, detail, params)
  VALUES (?,?,?,?,?,?,?,?)
`);

function logAction(user, action, proposalId, detail, params = null) {
  logStmt.run(new Date().toISOString(), user.id, user.username, user.role, action, proposalId, detail, params ? JSON.stringify(params) : null);
}

module.exports = { logStmt, logAction };
