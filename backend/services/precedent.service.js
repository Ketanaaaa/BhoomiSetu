/**
 * Precedent library matching (keyword/tag overlap).
 */
const db = require('../database/connection');

// Rule-based (keyword/tag overlap, not ML) match between a case's purpose
// + its objection text and the precedent library, so an officer sees
// "cases like this" without anyone training or maintaining a model.
function findRelatedPrecedents(proposal, objections) {
  const all = db.prepare('SELECT * FROM precedents').all();
  const haystack = (proposal.purpose + ' ' + objections.map(o => o.message).join(' ')).toLowerCase();
  return all
    .map(prec => {
      const tags = prec.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
      const matches = tags.filter(tag => haystack.includes(tag));
      return { prec, score: matches.length };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(x => x.prec);
}

module.exports = { findRelatedPrecedents };
