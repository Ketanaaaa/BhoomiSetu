/**
 * Validation for precedent library entries.
 */
function validatePrecedent(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const tags = typeof body.tags === 'string' ? body.tags.trim() : '';
  const situation = typeof body.situation === 'string' ? body.situation.trim() : '';
  const resolution = typeof body.resolution === 'string' ? body.resolution.trim() : '';

  const errors = [];
  if (!title) errors.push('Title is required');
  if (!tags) errors.push('At least one tag is required');
  if (!situation) errors.push('Situation is required');
  if (!resolution) errors.push('Resolution is required');
  return { errors, values: { title, tags, situation, resolution } };
}

module.exports = { validatePrecedent };
