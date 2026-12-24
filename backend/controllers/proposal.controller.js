/**
 * Proposals: list, alerts, CSV export, create (offline-safe), detail, stage advance, LARR compliance, similarity.
 */
const db = require('../database/connection');
const { ACQUISITION_TYPES, CONSENT_THRESHOLD, SIA_STATUSES, STAGES_SERVER, STAGE_COUNT } = require('../config/domain');
const { logAction } = require('../services/audit.service');
const { CSV_I18N, csvT } = require('../services/export.service');
const { notify } = require('../services/notification.service');
const { advanceOne, forViewer, getAll, getOne, insertStmt } = require('../services/proposal.service');
const { findSimilarProposals } = require('../services/similarity.service');
const { toCsv } = require('../utils/csv');
const { query, readJsonBody, send, sendCsv } = require('../utils/http');
const { validateProposal } = require('../validators/proposal.validator');

// GET /api/proposals  -> list all
async function list(req, res) {
  return send(res, 200, forViewer(getAll(), req.user));
}

// GET /api/alerts -> at-risk cases only, for the dashboard alert banner.
// Rule-based "predictive" signal: cases that have sat in their current
// stage longer than STAGE_RISK_DAYS for that stage. No login required,
// same as /api/proposals, since this is aggregate/public-safe info.
async function alerts(req, res) {
  const atRisk = getAll().filter(p => p.at_risk);
  return send(res, 200, { count: atRisk.length, proposals: forViewer(atRisk, req.user) });
}

// GET /api/proposals/export -> MIS export as CSV, honoring the same
// state/purpose/stage filters as the Proposals table, so "Download CSV"
// exports exactly the filtered view the user is looking at. Same public
// exposure level as GET /api/proposals (no new fields, no new access).
// Optional ?lang=en|hi|pa translates headers, stage names, purpose
// names, and the At-Risk Yes/No column to match the UI's current
// language; row data (title, district, state, numbers) is never
// translated, same as any localized export.
async function exportCsv(req, res) {
  const q = query(req);
  const lang = CSV_I18N[q.lang] ? q.lang : 'en';
  let rows = getAll();
  if (q.state) rows = rows.filter(p => p.state === q.state);
  if (q.purpose) rows = rows.filter(p => p.purpose === q.purpose);
  if (q.stage !== undefined && q.stage !== '') rows = rows.filter(p => p.stage === Number(q.stage));
  const withStageLabel = rows.map(p => ({
    ...p,
    stage_label: csvT(lang, 'stage.' + p.stage),
    purpose_label: csvT(lang, 'purpose.' + p.purpose) !== ('purpose.' + p.purpose) ? csvT(lang, 'purpose.' + p.purpose) : p.purpose,
    at_risk_label: p.at_risk ? csvT(lang, 'csv.yes') : csvT(lang, 'csv.no'),
  }));
  const csv = toCsv(withStageLabel, [
    { key: 'id', label: csvT(lang, 'csv.id') }, { key: 'title', label: csvT(lang, 'csv.title') }, { key: 'purpose_label', label: csvT(lang, 'csv.purpose') },
    { key: 'state', label: csvT(lang, 'csv.state') }, { key: 'district', label: csvT(lang, 'csv.district') }, { key: 'area', label: csvT(lang, 'csv.area') },
    { key: 'families', label: csvT(lang, 'csv.families') }, { key: 'comp', label: csvT(lang, 'csv.comp') },
    { key: 'stage_label', label: csvT(lang, 'csv.stage') }, { key: 'date', label: csvT(lang, 'csv.submitted') },
    { key: 'days_in_stage', label: csvT(lang, 'csv.daysInStage') }, { key: 'at_risk_label', label: csvT(lang, 'csv.atRisk') },
  ]);
  return sendCsv(res, `bhoomisetu-proposals-${new Date().toISOString().slice(0, 10)}.csv`, lang === "en" ? csv : "\uFEFF" + csv);
}

// POST /api/proposals -> create
async function create(req, res) {
  const user = req.user;
  const body = await readJsonBody(req);
  const errors = validateProposal(body);
  if (errors.length) return send(res, 400, { error: errors.join('; ') });
  let clientRef = null;
  if (body.clientRef !== undefined && body.clientRef !== null && body.clientRef !== '') {
    if (typeof body.clientRef !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(body.clientRef)) {
      return send(res, 400, { error: 'clientRef must be 8-80 letters, digits, - or _.' });
    }
    clientRef = body.clientRef;
    // Replay of an already-saved submission: return it, don't create another.
    const prior = db.prepare('SELECT id FROM proposals WHERE client_ref = ?').get(clientRef);
    if (prior) return send(res, 200, getOne(prior.id));
  }

  const p = {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: body.title.trim(),
    purpose: body.purpose.trim(),
    state: body.state.trim(),
    district: body.district.trim(),
    area: Number(body.area) || 0,
    families: Number(body.families) || 0,
    comp: Number(body.comp) || 0,
    lat: Number(body.lat),
    lng: Number(body.lng),
    stage: 0,
    date: new Date().toISOString().slice(0, 10),
    acquisition_type: ACQUISITION_TYPES.includes(body.acquisitionType) ? body.acquisitionType : 'Government',
  };
  insertStmt.run(p.id, p.title, p.purpose, p.state, p.district, p.area, p.families, p.comp, p.lat, p.lng, p.stage, p.date, p.date, p.acquisition_type, 0, 'Not Started');
  p.parcel_id = (body.parcelId || '').trim();
  p.survey_number = (body.surveyNumber || '').trim();
  p.tehsil = (body.tehsil || '').trim();
  p.data_source = 'officer';
  try {
    db.prepare("UPDATE proposals SET parcel_id = ?, survey_number = ?, tehsil = ?, data_source = 'officer', client_ref = ? WHERE id = ?").run(p.parcel_id, p.survey_number, p.tehsil, clientRef, p.id);
  } catch (err) {
    // Two simultaneous retries with the same clientRef: the unique index
    // lets exactly one win. Remove the loser's row and return the winner.
    db.prepare('DELETE FROM proposals WHERE id = ?').run(p.id);
    const winner = clientRef && db.prepare('SELECT id FROM proposals WHERE client_ref = ?').get(clientRef);
    if (winner) return send(res, 200, getOne(winner.id));
    throw err;
  }
  logAction(user, 'create', p.id, `Submitted proposal "${p.title}"`, { title: p.title });
  notify({ audienceRole: 'ministry', proposalId: p.id, kind: 'proposal_created', message: `New proposal submitted: "${p.title}" (${p.district}, ${p.state}).`, params: { title: p.title, district: p.district, state: p.state } });
  return send(res, 201, getOne(p.id));
}

// GET /api/proposals/:id -> single
async function show(req, res) {
  const p = getOne(req.params.id);
  if (!p) return send(res, 404, { error: 'Proposal not found' });
  return send(res, 200, forViewer(p, req.user));
}

// POST /api/proposals/:id/advance -> move to next workflow stage
async function advance(req, res) {
  const user = req.user;
  const id = req.params.id;
  const existing = getOne(id);
  if (!existing) return send(res, 404, { error: 'Proposal not found' });
  if (existing.stage >= STAGE_COUNT - 1) {
    return send(res, 400, { error: 'This case has already reached Possession.' });
  }
  // LARR Act Section 2(2): a PPP or private-company acquisition cannot
  // proceed past District/State Review without the statutory minimum
  // consent of affected families. Government acquisitions have no
  // consent requirement and are never blocked here.
  const threshold = CONSENT_THRESHOLD[existing.acquisition_type];
  if (existing.stage === 1 && threshold && existing.consent_percentage < threshold) {
    return send(res, 400, {
      error: `Cannot advance: ${existing.acquisition_type} acquisitions require ${threshold}% landowner consent under Section 2(2) of the LARR Act. Currently at ${existing.consent_percentage}%. Update the consent percentage once more landowners have consented.`,
    });
  }
  const updated = advanceOne(id);
  logAction(user, 'advance', id, `Advanced "${existing.title}" to ${STAGES_SERVER[updated.stage]}`, { title: existing.title, stageIndex: updated.stage });
  notify({ audienceRole: 'ministry', proposalId: id, kind: 'stage_advanced', message: `"${existing.title}" moved to ${STAGES_SERVER[updated.stage]}.`, params: { title: existing.title, stageIndex: updated.stage } });
  return send(res, 200, updated);
}

// PATCH /api/proposals/:id/compliance -> update LARR compliance fields
// (acquisition type, consent %, SIA status). District Officer only -
// this is case-management data, same permission level as advancing a
// stage.
async function updateCompliance(req, res) {
  const user = req.user;
  const id = req.params.id;
  const existing = getOne(id);
  if (!existing) return send(res, 404, { error: 'Proposal not found' });
  const body = await readJsonBody(req).catch(() => ({}));

  const acquisitionType = ACQUISITION_TYPES.includes(body.acquisitionType) ? body.acquisitionType : existing.acquisition_type;
  let consentPercentage = existing.consent_percentage;
  if (body.consentPercentage !== undefined) {
    const n = Number(body.consentPercentage);
    if (!Number.isFinite(n) || n < 0 || n > 100) return send(res, 400, { error: 'Consent percentage must be a number between 0 and 100.' });
    consentPercentage = n;
  }
  const siaStatus = SIA_STATUSES.includes(body.siaStatus) ? body.siaStatus : existing.sia_status;

  db.prepare('UPDATE proposals SET acquisition_type = ?, consent_percentage = ?, sia_status = ? WHERE id = ?')
    .run(acquisitionType, consentPercentage, siaStatus, id);
  logAction(user, 'compliance', id, `Updated LARR compliance for "${existing.title}" (${acquisitionType}, ${consentPercentage}% consent, SIA: ${siaStatus})`, {
    title: existing.title, acquisitionType, consentPercentage, siaStatus,
  });
  return send(res, 200, getOne(id));
}

// GET /api/proposals/:id/similar -> rule-based duplicate / nearby
// proposal detection on its own (fast, no AI call).
async function similar(req, res) {
  const proposal = getOne(req.params.id);
  if (!proposal) return send(res, 404, { error: 'Proposal not found' });
  return send(res, 200, findSimilarProposals(proposal, { limit: 5 }));
}

module.exports = { list, alerts, exportCsv, create, show, advance, updateCompliance, similar };
