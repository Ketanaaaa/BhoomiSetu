/**
 * In-app notifications (role broadcast or per-user) with per-user read state, plus the at-risk scan.
 */
const db = require('../database/connection');
const { STAGES_SERVER } = require('../config/domain');
const { getAll } = require('./proposal.service');

const notifyInsert = db.prepare(`
  INSERT INTO notifications (created_at, audience_role, user_id, proposal_id, kind, message, params)
  VALUES (?,?,?,?,?,?,?)
`);

function notify({ audienceRole = null, userId = null, proposalId = null, kind, message, params = null }) {
  notifyInsert.run(new Date().toISOString(), audienceRole, userId, proposalId, kind, message, params ? JSON.stringify(params) : null);
}

function getNotificationsForUser(user, { unreadOnly = false } = {}) {
  const rows = db.prepare(`
    SELECT n.*, r.read_at
    FROM notifications n
    LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?
    WHERE n.user_id = ? OR n.audience_role = ? OR (n.audience_role IS NULL AND n.user_id IS NULL)
    ORDER BY n.created_at DESC
    LIMIT 100
  `).all(user.id, user.id, user.role);
  const mapped = rows.map(r => {
    let params = null;
    try { params = r.params ? JSON.parse(r.params) : null; } catch { params = null; }
    return {
      id: r.id, created_at: r.created_at, proposal_id: r.proposal_id,
      kind: r.kind, message: r.message, params, read: !!r.read_at,
    };
  });
  return unreadOnly ? mapped.filter(n => !n.read) : mapped;
}

const notifReadUpsert = db.prepare(`
  INSERT INTO notification_reads (notification_id, user_id, read_at) VALUES (?,?,?)
  ON CONFLICT(notification_id, user_id) DO UPDATE SET read_at = excluded.read_at
`);

// Scans for proposals that have just crossed their at-risk threshold and
// raises one notification per newly-at-risk case, to the "district" role
// (they're the ones who can act - advance the case). risk_notified keeps
// this idempotent across repeated scans: once notified for a given
// proposal+stage, it won't fire again until the case moves to a new stage.
function scanForRiskNotifications() {
  const atRisk = getAll().filter(p => p.at_risk);
  const already = new Set(db.prepare('SELECT proposal_id, stage FROM risk_notified').all().map(r => `${r.proposal_id}:${r.stage}`));
  const markSeen = db.prepare('INSERT OR IGNORE INTO risk_notified (proposal_id, stage) VALUES (?,?)');
  for (const p of atRisk) {
    const key = `${p.id}:${p.stage}`;
    if (already.has(key)) continue;
    notify({
      audienceRole: 'district',
      proposalId: p.id,
      kind: 'at_risk',
      message: `"${p.title}" has been in ${STAGES_SERVER[p.stage]} for ${p.days_in_stage} days - past the ${p.risk_threshold_days}-day threshold.`,
      params: { title: p.title, days: p.days_in_stage, threshold: p.risk_threshold_days, stageIndex: p.stage },
    });
    markSeen.run(p.id, p.stage);
  }
}

module.exports = { notify, getNotificationsForUser, notifReadUpsert, scanForRiskNotifications };
