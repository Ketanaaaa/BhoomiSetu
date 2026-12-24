/**
 * AI proposal auditor + assistant. Advisory only: nothing here changes a proposal's stage, approval state or compliance data; AI failure never blocks the workflow.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const aiService = require('../services/ai/ai.service');
const db = require('../database/connection');
const { UPLOAD_DIR } = require('../config');
const { AI_MAX_DOCS, AI_MAX_TOTAL_BYTES, AI_REVIEW_ACTIONS, ALLOWED_UPLOADS, STAGES_SERVER } = require('../config/domain');
const { checkAssistantRateLimit } = require('../middleware/rate-limit');
const { aiOverview, aiRunsInFlight, getAssessment, listAssessments } = require('../services/ai/assessment.service');
const { logAction } = require('../services/audit.service');
const { notify } = require('../services/notification.service');
const { getOne } = require('../services/proposal.service');
const { findSimilarProposals } = require('../services/similarity.service');
const { readJsonBody, send } = require('../utils/http');

// GET /api/ai/overview -> dashboard roll-up (officers + ministry only;
// AI output is never exposed on the public endpoints).
async function overview(req, res) {
  return send(res, 200, aiOverview());
}

// GET /api/proposals/:id/ai-assessments -> history (newest first),
// summary rows only (no raw model output).
// POST /api/proposals/:id/ai-assessment -> run a new assessment.
async function list(req, res) {
  if (!getOne(req.params.id)) return send(res, 404, { error: 'Proposal not found' });
  return send(res, 200, {
    configured: aiService.isAIConfigured(),
    assessments: listAssessments(req.params.id),
  });
}

async function run(req, res) {
  const user = req.user;
  const proposalId = req.params.id;
  const proposal = getOne(proposalId);
  if (!proposal) return send(res, 404, { error: 'Proposal not found' });

  // One run per proposal at a time: stops double-clicks / parallel
  // tabs from burning API quota and creating duplicate rows.
  if (aiRunsInFlight.has(proposalId)) {
    return send(res, 409, { error: 'An AI assessment for this proposal is already running. Please wait for it to finish.' });
  }
  const body = await readJsonBody(req).catch(()=>({}));
  aiRunsInFlight.add(proposalId);
  try {
    // Current document versions only, read from disk. A missing file
    // is skipped (and noted) rather than failing the whole run.
    const docRows = db.prepare('SELECT original_name, stored_name, mime_type, size, version FROM documents WHERE proposal_id = ? AND is_current = 1 ORDER BY uploaded_at DESC').all(proposalId);
    const documents = [];
    const documentsUsed = [];
    let totalBytes = 0;
    for (const d of docRows) {
      if (documents.length >= AI_MAX_DOCS) { documentsUsed.push({ name: d.original_name, version: d.version, included: false, note: 'over document limit' }); continue; }
      if (!ALLOWED_UPLOADS.has(d.mime_type)) continue;
      const filePath = path.join(UPLOAD_DIR, d.stored_name);
      // stored_name is server-generated, but never join a path we haven't confined.
      if (path.dirname(filePath) !== UPLOAD_DIR) continue;
      let data;
      try { data = fs.readFileSync(filePath); } catch { documentsUsed.push({ name: d.original_name, version: d.version, included: false, note: 'file missing on server' }); continue; }
      if (totalBytes + data.length > AI_MAX_TOTAL_BYTES) { documentsUsed.push({ name: d.original_name, version: d.version, included: false, note: 'over total size limit' }); continue; }
      totalBytes += data.length;
      documents.push({ original_name: d.original_name, mime_type: d.mime_type, data });
      documentsUsed.push({ name: d.original_name, version: d.version, included: true });
    }

    const objections = db.prepare('SELECT message FROM objections WHERE proposal_id = ?').all(proposalId);
    const similar = findSimilarProposals(proposal, { limit: 5 });

    const outcome = await aiService.runProposalAssessment({ proposal: { ...proposal, stage_name: STAGES_SERVER[proposal.stage] }, documents, objections, similarProposals: similar, lang: body?.lang });
    const assessmentId = crypto.randomUUID();
    const now = new Date().toISOString();

    if (!outcome.ok) {
      db.prepare(`INSERT INTO ai_assessments (id, proposal_id, requested_by, provider, model, status, error_reason, documents_used, created_at)
                  VALUES (?,?,?,?,?,'failed',?,?,?)`)
        .run(assessmentId, proposalId, user.username, aiService.AI_PROVIDER, aiService.GEMINI_MODEL, `${outcome.reason}: ${outcome.message}`, JSON.stringify(documentsUsed), now);
      logAction(user, 'ai_assessment_failed', proposalId, `AI assessment failed for "${proposal.title}" (${outcome.reason})`, { title: proposal.title, reason: outcome.reason });
      const friendly = outcome.reason === 'not_configured'
        ? 'AI assessment is not configured on this server. Manual review can continue as normal.'
        : 'The AI assessment is temporarily unavailable. Manual review can continue as normal; you can try again shortly.';
      return send(res, outcome.reason === 'not_configured' ? 503 : 502, { error: friendly, reason: outcome.reason, assessment_id: assessmentId });
    }

    const r = outcome.result;
    db.exec('BEGIN');
    try {
      db.prepare(`INSERT INTO ai_assessments (id, proposal_id, requested_by, provider, model, status, overall_status, summary, confidence, raw_result, documents_used, created_at)
                  VALUES (?,?,?,?,?,'completed',?,?,?,?,?,?)`)
        .run(assessmentId, proposalId, user.username, outcome.provider, outcome.model, r.overall_status, r.summary, r.confidence, JSON.stringify(r), JSON.stringify(documentsUsed), now);
      const insFinding = db.prepare(`INSERT INTO ai_findings (assessment_id, proposal_id, category, severity, title, explanation, evidence, recommendation, status, created_at)
                                     VALUES (?,?,?,?,?,?,?,?, 'OPEN', ?)`);
      for (const f of r.findings) insFinding.run(assessmentId, proposalId, f.category, f.severity, f.title, f.explanation, f.evidence, f.recommendation, now);
      db.exec('COMMIT');
    } catch (dbErr) {
      try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      throw dbErr;
    }
    logAction(user, 'ai_assessment', proposalId, `Ran AI assessment for "${proposal.title}": ${r.overall_status}, ${r.findings.length} finding(s)`, {
      title: proposal.title, assessmentId, overall: r.overall_status, findings: r.findings.length,
    });
    const serious = r.findings.filter(f => f.severity === 'CRITICAL' || f.severity === 'HIGH').length;
    if (serious > 0) {
      notify({ audienceRole: 'district', proposalId, kind: 'ai_critical', message: `AI assessment flagged ${serious} high-severity finding(s) on "${proposal.title}" - officer review needed.`, params: { title: proposal.title, count: serious } });
    }
    // "Assessment completed" goes to the requesting officer only, so a
    // slow run they navigated away from still reaches them.
    notify({ userId: user.id, proposalId, kind: 'ai_completed', message: `AI assessment for "${proposal.title}" is complete: ${r.overall_status}, ${r.findings.length} finding(s).`, params: { title: proposal.title, count: r.findings.length, overall: r.overall_status } });
    return send(res, 201, getAssessment(assessmentId));
  } finally {
    aiRunsInFlight.delete(proposalId);
  }
}

// GET /api/ai-assessments/:id -> one assessment with its findings.
async function showAssessment(req, res) {
  const a = getAssessment(req.params.id);
  if (!a) return send(res, 404, { error: 'Assessment not found' });
  return send(res, 200, a);
}

// PATCH /api/ai-findings/:id -> officer review of one finding.
// body: { action: 'accept'|'dismiss'|'resolve'|'reopen', comment }
// Dismissing requires a comment (a documented reason), and every
// action lands in the audit trail.
async function reviewFinding(req, res) {
  const user = req.user;
  const finding = db.prepare('SELECT * FROM ai_findings WHERE id = ?').get(Number(req.params.id));
  if (!finding) return send(res, 404, { error: 'Finding not found' });
  const body = await readJsonBody(req).catch(() => ({}));
  const newStatus = AI_REVIEW_ACTIONS[body.action];
  if (!newStatus) return send(res, 400, { error: 'Action must be one of: accept, dismiss, resolve, reopen.' });
  const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 1000) : '';
  if (body.action === 'dismiss' && !comment) return send(res, 400, { error: 'Please add a comment explaining why this finding is being dismissed.' });

  const now = new Date().toISOString();
  if (newStatus === 'OPEN') {
    db.prepare('UPDATE ai_findings SET status = ?, officer_comment = ?, reviewed_by = NULL, reviewed_at = NULL WHERE id = ?').run('OPEN', comment || finding.officer_comment, finding.id);
  } else {
    db.prepare('UPDATE ai_findings SET status = ?, officer_comment = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?').run(newStatus, comment || null, user.username, now, finding.id);
  }
  const proposal = getOne(finding.proposal_id);
  logAction(user, 'ai_finding_review', finding.proposal_id, `${body.action} AI finding "${finding.title}" on "${proposal ? proposal.title : finding.proposal_id}"${comment ? `: ${comment}` : ''}`, {
    findingId: finding.id, assessmentId: finding.assessment_id, action: body.action, status: newStatus, title: finding.title,
  });
  return send(res, 200, db.prepare('SELECT * FROM ai_findings WHERE id = ?').get(finding.id));
}

// POST /api/proposals/:id/assistant -> BhoomiSetu Assistant chat.
// body: { question, history: [{ role: 'user'|'assistant', text }] }
// Officers + ministry (read-only roles are fine: it only answers
// questions, never changes data). Answers come only from this
// proposal's own stored data; see ai-service.js runAssistant.
async function chat(req, res) {
  const user = req.user;
  const proposalId = req.params.id;
  const proposal = getOne(proposalId);
  if (!proposal) return send(res, 404, { error: 'Proposal not found' });
  const body = await readJsonBody(req).catch(() => ({}));
  const question = typeof body.question === 'string' ? body.question.trim() : '';
  if (!question) return send(res, 400, { error: 'Please type a question.' });
  if (question.length > 800) return send(res, 400, { error: 'Question is too long (max 800 characters).' });
  const wait = checkAssistantRateLimit(user.id);
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    return send(res, 429, { error: 'You are asking too quickly. Please wait a moment and try again.' });
  }
  const objections = db.prepare('SELECT status, message, filed_at FROM objections WHERE proposal_id = ?').all(proposalId);
  const latestRow = db.prepare("SELECT id FROM ai_assessments WHERE proposal_id = ? AND status = 'completed' ORDER BY created_at DESC LIMIT 1").get(proposalId);
  const latest = latestRow ? getAssessment(latestRow.id) : null;
  const documentNames = db.prepare('SELECT original_name FROM documents WHERE proposal_id = ? AND is_current = 1').all(proposalId).map(d => d.original_name);
  const outcome = await aiService.runAssistant({
    proposal: { ...proposal, stage_name: STAGES_SERVER[proposal.stage] },
    objections, similarProposals: findSimilarProposals(proposal, { limit: 5 }),
    latestAssessment: latest, documentNames, question, history: body.history, lang:body.lang,
  });
  logAction(user, outcome.ok ? 'ai_assistant' : 'ai_assistant_failed', proposalId,
    `Assistant question on "${proposal.title}": ${question.slice(0, 200)}${outcome.ok ? '' : ` (failed: ${outcome.reason})`}`,
    { title: proposal.title, ok: outcome.ok });
  if (!outcome.ok) {
    const friendly = outcome.reason === 'not_configured'
      ? 'The assistant is not configured on this server.'
      : 'The assistant is temporarily unavailable. Please try again shortly.';
    return send(res, outcome.reason === 'not_configured' ? 503 : 502, { error: friendly, reason: outcome.reason });
  }
  return send(res, 200, { answer: outcome.answer });
}

module.exports = { overview, list, run, showAssessment, reviewFinding, chat };
