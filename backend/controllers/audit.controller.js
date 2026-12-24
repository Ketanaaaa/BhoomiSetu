/**
 * Audit log (officers only).
 */
const db = require('../database/connection');
const { send } = require('../utils/http');

// GET /api/audit -> authenticated activity history
async function list(req, res) {
  const auditRows = db.prepare('SELECT * FROM audit_log ORDER BY timestamp DESC LIMIT 200').all();
  return send(res, 200, auditRows.map(r => {
    let params = null;
    try { params = r.params ? JSON.parse(r.params) : null; } catch { params = null; }
    return { ...r, params };
  }));
}

module.exports = { list };
