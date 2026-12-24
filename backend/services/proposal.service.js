/**
 * Proposal persistence helpers: list, fetch, seed insert, reset, stage advance.
 */
const db = require('../database/connection');
const { buildSeed } = require('../database/seeds/proposals.seed');
const { withRisk } = require('./risk.service');

const insertStmt = db.prepare(`
  INSERT OR REPLACE INTO proposals
    (id,title,purpose,state,district,area,families,comp,lat,lng,stage,date,stage_updated_at,acquisition_type,consent_percentage,sia_status)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
`);

function insertAll(list) {
  for (const p of list) {
    insertStmt.run(
      p.id, p.title, p.purpose, p.state, p.district, p.area, p.families, p.comp, p.lat, p.lng, p.stage, p.date,
      p.stageUpdatedAt || p.date, p.acquisitionType || 'Government', p.consentPercentage || 0, p.siaStatus || 'Not Started'
    );
  }
}

function getAll() {
  return db.prepare('SELECT * FROM proposals ORDER BY date DESC').all().map(withRisk);
}

// Anonymous visitors (the public transparency view) don't get land-record
// identifiers: parcel / survey numbers combined with a location can point to
// a specific landowner. Logged-in users see them in full.
function forViewer(rowOrRows, user) {
  if (user) return rowOrRows;
  const strip = (r) => ({ ...r, parcel_id: '', survey_number: '', tehsil: '' });
  return Array.isArray(rowOrRows) ? rowOrRows.map(strip) : strip(rowOrRows);
}

function getOne(id) {
  const row = db.prepare('SELECT * FROM proposals WHERE id = ?').get(id);
  return row ? withRisk(row) : row;
}

function resetData() {
  db.exec('BEGIN');
  try {
    for (const table of ['ai_findings','ai_assessments','documents','objections','risk_notified','notification_reads','notifications','proposals']) db.exec('DELETE FROM '+table);
    insertAll(buildSeed());
    db.exec('COMMIT');
  } catch(err) {db.exec('ROLLBACK');throw err;}

}

function advanceOne(id) {
  const now = new Date().toISOString().slice(0, 10);
  db.prepare('UPDATE proposals SET stage = stage + 1, stage_updated_at = ? WHERE id = ?').run(now, id);
  return getOne(id);
}

module.exports = { insertStmt, insertAll, getAll, getOne, forViewer, resetData, advanceOne };
