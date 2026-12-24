/**
 * Rule-based duplicate / nearby proposal detection.
 */
const { getAll } = require('./proposal.service');
const { haversineKm } = require('../utils/geo');

// WORK 9 — duplicate/similar proposal detection. Rule-based (not AI) on
// purpose: this only needs to compare a handful of structured fields, so
// a trained model would be overkill and less explainable than "these two
// are 1.2km apart with overlapping titles." Flags for human review -
// never auto-rejects. The AI assessment (ai-service.js) also receives
// this same list, so the model's "duplicate" findings cite the same
// candidates rather than inventing its own.
const STOPWORDS = new Set(['the', 'a', 'an', 'of', 'for', 'and', 'to', 'in', 'on', 'at', 'phase', 'project', 'proposal']);

function titleWords(title) {
  return new Set(
    title.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOPWORDS.has(w))
  );
}

function titleSimilarity(a, b) {
  const wordsA = titleWords(a), wordsB = titleWords(b);
  if (!wordsA.size || !wordsB.size) return 0;
  let shared = 0;
  for (const w of wordsA) if (wordsB.has(w)) shared++;
  return shared / Math.min(wordsA.size, wordsB.size); // overlap coefficient, not Jaccard - a short title fully contained in a long one still counts as a strong match
}

// Returns candidates sorted by how similar they are, each tagged with
// *why* (distance and/or title overlap) - this is what both the GIS
// panel and the AI prompt's duplicate-detection context use.
function findSimilarProposals(target, { excludeId = null, limit = 5 } = {}) {
  const all = getAll().filter(p => p.id !== (excludeId ?? target.id));
  const candidates = [];
  for (const p of all) {
    const distanceKm = Number.isFinite(target.lat) && Number.isFinite(target.lng) && Number.isFinite(p.lat) && Number.isFinite(p.lng)
      ? haversineKm(target.lat, target.lng, p.lat, p.lng) : null;
    const titleScore = titleSimilarity(target.title, p.title);
    const sameDistrict = p.district && target.district && p.district.toLowerCase() === target.district.toLowerCase();
    const closeBy = distanceKm !== null && distanceKm <= 5;
    const similarTitle = titleScore >= 0.4;
    if (!(closeBy || (sameDistrict && similarTitle))) continue;
    candidates.push({
      id: p.id, title: p.title, district: p.district, state: p.state, purpose: p.purpose,
      distance_km: distanceKm !== null ? Math.round(distanceKm * 10) / 10 : null,
      title_similarity: Math.round(titleScore * 100) / 100,
      same_district: !!sameDistrict,
    });
  }
  candidates.sort((a, b) => (b.title_similarity - a.title_similarity) || ((a.distance_km ?? 999) - (b.distance_km ?? 999)));
  return candidates.slice(0, limit);
}

module.exports = { findSimilarProposals };
