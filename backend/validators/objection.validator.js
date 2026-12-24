/**
 * Validation for public objections.
 */
function validateObjection(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';

  const errors = [];
  if (!name) errors.push('Name is required');
  else if (name.length > 100) errors.push('Name must be 100 characters or fewer');
  if (!message) errors.push('Objection details are required');
  else if (message.length > 2000) errors.push('Objection details must be 2000 characters or fewer');
  if (contact.length > 100) errors.push('Contact must be 100 characters or fewer');
  return { errors, values: { name, contact, message } };
}

module.exports = { validateObjection };
