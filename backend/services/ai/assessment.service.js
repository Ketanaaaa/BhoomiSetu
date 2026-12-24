/**
 * Stored AI assessments: history, detail, dashboard roll-up.
 */
const db = require('../../database/connection');
const { SEVERITY_ORDER } = require('../../config/domain');
const { getOne } = require('../proposal.service');
const { parseJsonSafe } = require('../../utils/json');

const aiRunsInFlight = new Set();

function listAssessments(proposalId) {
  const rows = db.prepare('SELECT id, requested_by, provider, model, status, overall_status, summary, confidence, error_reason, created_at FROM ai_assessments WHERE proposal_id = ? ORDER BY created_at DESC').all(proposalId);
  const counts = db.prepare(`SELECT assessment_id, COUNT(*) AS total, SUM(status = 'OPEN') AS open FROM ai_findings WHERE proposal_id = ? GROUP BY assessment_id`).all(proposalId);
  const byId = new Map(counts.map(c => [c.assessment_id, c]));
  return rows.map(r => ({ ...r, findings_total: byId.get(r.id)?.total ?? 0, findings_open: byId.get(r.id)?.open ?? 0 }));
}

function getAssessment(id) {
  const a = db.prepare('SELECT * FROM ai_assessments WHERE id = ?').get(id);
  if (!a) return null;
  const findings = db.prepare('SELECT * FROM ai_findings WHERE assessment_id = ?').all(id)
    .sort((x, y) => (SEVERITY_ORDER[x.severity] ?? 9) - (SEVERITY_ORDER[y.severity] ?? 9) || x.id - y.id);
  const raw = parseJsonSafe(a.raw_result, null);
  const { raw_result, documents_used, ...rest } = a;
  return {
    ...rest,
    documents_used: parseJsonSafe(documents_used, []),
    completeness: raw?.completeness ?? [],
    financial_analysis: raw?.financial_analysis ?? null,
    compliance_analysis: raw?.compliance_analysis ?? null,
    gis_analysis: raw?.gis_analysis ?? null,
    findings,
  };
}

// Dashboard roll-up of AI findings. A proposal counts as "AI-flagged" when
// its LATEST completed assessment still has at least one CRITICAL/HIGH
// finding that is OPEN or ACCEPTED (not yet resolved or dismissed by an
// officer). Older assessments and failed runs never count.
function aiOverview() {
  const latest = db.prepare(`
    SELECT a.id, a.proposal_id, a.created_at FROM ai_assessments a
    WHERE a.status = 'completed'
      AND a.created_at = (SELECT MAX(b.created_at) FROM ai_assessments b WHERE b.proposal_id = a.proposal_id AND b.status = 'completed')
  `).all();
  const seriousStmt = db.prepare(`SELECT COUNT(*) AS n FROM ai_findings WHERE assessment_id = ? AND severity IN ('CRITICAL','HIGH') AND status IN ('OPEN','ACCEPTED')`);
  const flagged = [];
  for (const a of latest) {
    const n = seriousStmt.get(a.id).n;
    if (n > 0) {
      const p = getOne(a.proposal_id);
      if (p) flagged.push({ id: p.id, title: p.title, serious_open: n, assessed_at: a.created_at });
    }
  }
  flagged.sort((x, y) => y.serious_open - x.serious_open);
  // The count is exact; the list is capped so the payload stays small however many cases are flagged.
  return { assessed_count: latest.length, flagged_count: flagged.length, flagged: flagged.slice(0, 25) };
}

module.exports = { aiRunsInFlight, listAssessments, getAssessment, aiOverview };
