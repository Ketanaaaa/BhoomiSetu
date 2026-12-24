/**
 * Precedent library.
 */
const db = require('../database/connection');
const { logAction } = require('../services/audit.service');
const { findRelatedPrecedents } = require('../services/precedent.service');
const { getOne } = require('../services/proposal.service');
const { query, readJsonBody, send } = require('../utils/http');
const { validatePrecedent } = require('../validators/precedent.validator');

// GET /api/precedents -> search/list the precedent library. ?search=
// matches title/situation/resolution/tags (simple substring, no ML).
// Requires login - this is an officer research tool, same access
// level as the audit log.
async function list(req, res) {
  const q = query(req);
  let rows = db.prepare('SELECT * FROM precedents ORDER BY created_at DESC').all();
  if (q.search) {
    const needle = q.search.toLowerCase();
    rows = rows.filter(p =>
      p.title.toLowerCase().includes(needle) ||
      p.situation.toLowerCase().includes(needle) ||
      p.resolution.toLowerCase().includes(needle) ||
      p.tags.toLowerCase().includes(needle)
    );
  }
  return send(res, 200, rows);
}

// POST /api/precedents -> add a new precedent to the library. District
// or Ministry only (contributing institutional knowledge, not just
// reading it).
async function createPrecedent(req, res) {
  const user = req.user;
  const body = await readJsonBody(req).catch(() => ({}));
  const { errors, values } = validatePrecedent(body);
  if (errors.length) return send(res, 400, { error: errors.join('; ') });
  const { title, tags, situation, resolution } = values;

  const now = new Date().toISOString();
  const result = db.prepare('INSERT INTO precedents (title, tags, situation, resolution, created_by, created_at) VALUES (?,?,?,?,?,?)')
    .run(title, tags, situation, resolution, user.username, now);
  logAction(user, 'precedent_add', '', `Added precedent to library: "${title}"`, { title });
  return send(res, 201, { id: Number(result.lastInsertRowid), title, tags, situation, resolution, created_by: user.username, created_at: now });
}

// GET /api/proposals/:id/precedents -> up to 3 precedents whose tags
// overlap with this case's purpose and open objections (rule-based
// keyword match, see findRelatedPrecedents - not a trained model).
async function related(req, res) {
  const id = req.params.id;
  const proposal = getOne(id);
  if (!proposal) return send(res, 404, { error: 'Proposal not found' });
  const objections = db.prepare('SELECT message FROM objections WHERE proposal_id = ?').all(id);
  return send(res, 200, findRelatedPrecedents(proposal, objections));
}

module.exports = { list, createPrecedent, related };
