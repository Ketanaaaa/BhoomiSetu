/**
 * Admin / demo operations: government data import, demo reset.
 */
const { logAction } = require('../services/audit.service');
const { runImport } = require('../services/import.service');
const { getAll, resetData } = require('../services/proposal.service');
const { readJsonBody, send } = require('../utils/http');

// POST /api/admin/import -> admin-only government data import.
// body: { format: 'csv'|'geojson', content: string, sourceNote?: string, dryRun?: boolean }
// dryRun defaults to TRUE (preview only); a write needs an explicit dryRun:false. A real import
// is all-or-nothing for the valid rows (one transaction); invalid rows
// are reported and skipped, never silently fixed.
async function importData(req, res) {
  const user = req.user;
  const body = await readJsonBody(req).catch(() => null);
  if (!body) return send(res, 400, { error: 'Request body must be valid JSON (max 1 MB).' });
  if (body.format !== 'csv' && body.format !== 'geojson') return send(res, 400, { error: "format must be 'csv' or 'geojson'." });
  try {
    return send(res, 200, runImport({ format: body.format, content: body.content, sourceNote: body.sourceNote, dryRun: body.dryRun !== false, user }));
  } catch (err) {
    return send(res, 400, { error: err.message });
  }
}

// POST /api/reset -> restore seed data (destructive, so it requires login
// like every other write endpoint - previously this was callable by
// anyone, logged in or not, which meant any visitor could wipe the
// database).
async function resetDemo(req, res) {
  const user = req.user;
  // Destructive: wipes every proposal, document record and AI result.
  // Only a district officer or admin, and only where demo reset is on.
  resetData();
  logAction(user, 'reset', '', 'Reset demo data to seed defaults');
  return send(res, 200, getAll());
}

module.exports = { importData, resetDemo };
