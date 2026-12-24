/**
 * Rule-based delay-risk scoring (transparent factors, no ML).
 */
const { PURPOSE_DELAY_FACTOR, STAGE_RISK_DAYS } = require('../config/domain');

// Rule-based "predictive analytics" (per the Expected Solution in the
// problem statement): a 0-100 delay-risk score built from the case's
// current stage overrun, its scale (families/area - larger acquisitions
// statutorily require wider consultation and are empirically slower), and
// its project category. Every point added is named in `factors`, so the
// UI can show *why* a case is flagged, not just that it is.
function predictDelayRisk(row, daysInStage, thresholdDays) {
  const factors = [];
  const factorCodes = [];
  if (!Number.isFinite(thresholdDays)) {
    return { score: 0, level: 'Low', factors: ['Workflow complete - possession stage'], factorCodes: [{ code: 'complete', params: {} }] };
  }

  const ratio = daysInStage / thresholdDays;
  let score = Math.round(Math.min(ratio, 2) * 50); // 1.0x threshold -> 50, 2x+ -> 100
  if (ratio >= 1) {
    factors.push(`${daysInStage} days in this stage, past the ${thresholdDays}-day threshold`);
    factorCodes.push({ code: 'overrun', params: { days: daysInStage, threshold: thresholdDays } });
  } else if (ratio >= 0.7) {
    factors.push(`${daysInStage} of ${thresholdDays} expected days in this stage used`);
    factorCodes.push({ code: 'approaching', params: { days: daysInStage, threshold: thresholdDays } });
  }

  if (row.families >= 100) {
    score += 15;
    factors.push(`Large-scale acquisition (${row.families} families) - broader consultation required under LARR`);
    factorCodes.push({ code: 'large_families', params: { families: row.families } });
  } else if (row.families >= 50) {
    score += 8;
    factors.push(`${row.families} families affected - above-average consultation load`);
    factorCodes.push({ code: 'above_avg_families', params: { families: row.families } });
  }

  if (row.area >= 150) {
    score += 10;
    factors.push(`${row.area} ha - large land parcel, typically more survey/title disputes`);
    factorCodes.push({ code: 'large_area', params: { area: row.area } });
  }

  const purposeFactor = PURPOSE_DELAY_FACTOR[row.purpose] || 0;
  if (purposeFactor > 0) {
    score += purposeFactor;
    factors.push(`${row.purpose} projects historically involve more clearances/consultation`);
    factorCodes.push({ code: 'purpose_slow', params: { purpose: row.purpose } });
  } else if (purposeFactor < 0) {
    score += purposeFactor;
    factors.push(`${row.purpose} projects are typically linear and faster-moving`);
    factorCodes.push({ code: 'purpose_fast', params: { purpose: row.purpose } });
  }

  score = Math.max(0, Math.min(100, score));
  const level = score >= 65 ? 'High' : score >= 35 ? 'Medium' : 'Low';
  if (!factors.length) {
    factors.push('On track - no elevated risk factors detected');
    factorCodes.push({ code: 'on_track', params: {} });
  }
  return { score, level, factors, factorCodes };
}

// Attaches rule-based risk info to a proposal row without storing it: how
// many days the case has sat in its current stage, and whether that exceeds
// the threshold for that stage (STAGE_RISK_DAYS). This is what powers the
// "at risk" badges, the dashboard alert banner, and the red map markers.
function withRisk(row) {
  const updated = row.stage_updated_at || row.date;
  const daysInStage = Math.max(0, Math.floor((Date.now() - new Date(updated + 'T00:00:00Z').getTime()) / 86400000));
  const thresholdDays = STAGE_RISK_DAYS[row.stage] ?? Infinity;
  const risk = predictDelayRisk(row, daysInStage, thresholdDays);
  const { client_ref: _internalRef, ...publicRow } = row; // idempotency key is server-internal
  return {
    ...publicRow, days_in_stage: daysInStage, at_risk: daysInStage > thresholdDays,
    risk_threshold_days: Number.isFinite(thresholdDays) ? thresholdDays : null,
    risk_score: risk.score, risk_level: risk.level, risk_factors: risk.factors, risk_factor_codes: risk.factorCodes,
  };
}

module.exports = { predictDelayRisk, withRisk };
