/**
 * National MIS summary aggregation.
 */
const { STAGES_SERVER } = require('../config/domain');
const { getAll } = require('./proposal.service');

// Aggregates the full proposal set into the executive-summary shape used by
// GET /api/reports/summary and the printable MIS report screen: national
// totals plus state-wise, purpose-wise, and stage-wise breakdowns.
function buildSummary() {
  const all = getAll();
  const byState = {};
  const byPurpose = {};
  const byStage = STAGES_SERVER.map(() => 0);
  let totalArea = 0, totalFamilies = 0, totalComp = 0, atRiskCount = 0;
  for (const p of all) {
    byState[p.state] = (byState[p.state] || 0) + 1;
    byPurpose[p.purpose] = (byPurpose[p.purpose] || 0) + 1;
    byStage[p.stage]++;
    totalArea += p.area;
    totalFamilies += p.families;
    totalComp += p.comp;
    if (p.at_risk) atRiskCount++;
  }
  return {
    generated_at: new Date().toISOString(),
    total_proposals: all.length,
    total_area_hectares: Math.round(totalArea * 100) / 100,
    total_families_affected: totalFamilies,
    total_compensation_cr: Math.round(totalComp * 100) / 100,
    at_risk_count: atRiskCount,
    by_state: Object.entries(byState).map(([state, count]) => ({ state, count })).sort((a, b) => b.count - a.count),
    by_purpose: Object.entries(byPurpose).map(([purpose, count]) => ({ purpose, count })).sort((a, b) => b.count - a.count),
    by_stage: STAGES_SERVER.map((name, i) => ({ stage: name, count: byStage[i] })),
  };
}

module.exports = { buildSummary };
