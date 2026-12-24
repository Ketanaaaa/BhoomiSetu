/**
 * Public objections (LARR Act Section 15).
 */
const db = require('../database/connection');
const { OBJECTION_STATUSES } = require('../config/domain');
const { notify } = require('../services/notification.service');
const { getOne } = require('../services/proposal.service');
const { readJsonBody, send } = require('../utils/http');
const { validateObjection } = require('../validators/objection.validator');

// GET /api/proposals/:id/objections -> list objections filed against a
// case, most recent first. Requires login (case-management view).
// POST /api/proposals/:id/objections -> file a new objection. Open to
// anyone, no login required - mirrors LARR Act Section 15, where any
// affected person (not necessarily a platform account holder) can
// object to a preliminary notification.
async function list(req, res) {
  const user = req.user;
  const id = req.params.id;
  if (!getOne(id)) return send(res, 404, { error: 'Proposal not found' });
  const rows = db.prepare('SELECT * FROM objections WHERE proposal_id = ? ORDER BY filed_at DESC').all(id);
  // Objectors' names and contact details are for the handling officers
  // only. Everyone else sees the objection's text and status.
  if (user.role !== 'district' && user.role !== 'ministry') {
    return send(res, 200, rows.map(r => ({ ...r, name: 'Resident (name withheld)', contact: '' })));
  }
  return send(res, 200, rows);
}

/**
 * POST /api/proposals/:id/objections -> file a new objection. Open to
 * anyone, no login required - mirrors LARR Act Section 15, where any
 * affected person (not necessarily a platform account holder) can
 * object to a preliminary notification.
 */
async function fileObjection(req, res) {
  const id = req.params.id;
  const proposal = getOne(id);
  if (!proposal) return send(res, 404, { error: 'Proposal not found' });
  const body = await readJsonBody(req).catch(() => ({}));
  const { errors, values } = validateObjection(body);
  if (errors.length) return send(res, 400, { error: errors.join('; ') });
  const { name, contact, message } = values;

  const filedAt = new Date().toISOString();
  const result = db.prepare('INSERT INTO objections (proposal_id, name, contact, message, filed_at, status) VALUES (?,?,?,?,?,?)')
    .run(id, name, contact || null, message, filedAt, 'Pending');
  notify({
    audienceRole: 'district', proposalId: id, kind: 'objection_filed',
    message: `New objection filed against "${proposal.title}" by ${name}.`,
    params: { title: proposal.title, name },
  });
  return send(res, 201, { id: Number(result.lastInsertRowid), proposal_id: id, name, contact: contact || null, message, filed_at: filedAt, status: 'Pending' });
}

// PATCH /api/objections/:id -> district or ministry marks an
// objection Reviewed/Resolved and optionally adds a response.
async function update(req, res) {
  const user = req.user;
  const objId = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM objections WHERE id = ?').get(objId);
  if (!existing) return send(res, 404, { error: 'Objection not found' });
  const body = await readJsonBody(req).catch(() => ({}));
  const status = OBJECTION_STATUSES.includes(body.status) ? body.status : existing.status;
  const response = typeof body.response === 'string' ? body.response.trim().slice(0, 2000) : existing.officer_response;
  db.prepare('UPDATE objections SET status = ?, officer_response = ?, responded_at = ?, responded_by = ? WHERE id = ?')
    .run(status, response || null, new Date().toISOString(), user.username, objId);
  return send(res, 200, db.prepare('SELECT * FROM objections WHERE id = ?').get(objId));
}

module.exports = { list, fileObjection, update };
