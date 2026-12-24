/**
 * Validation for proposal create / import rows.
 */
const { PURPOSE_DELAY_FACTOR } = require('../config/domain');

function validateProposal(body) {
  const errors = [];
  if(!body || typeof body !== "object" || Array.isArray(body)) return ["Invalid proposal data"];
  const requiredStrings = ['title', 'purpose', 'state', 'district'];
  for (const f of requiredStrings) {
    if (!body[f] || typeof body[f] !== 'string' || !body[f].trim()) {
      errors.push(`${f} is required`);
    }
  }
  if (typeof body.purpose === 'string' && body.purpose.trim() && !Object.prototype.hasOwnProperty.call(PURPOSE_DELAY_FACTOR, body.purpose.trim())) {
    errors.push(`purpose must be one of: ${Object.keys(PURPOSE_DELAY_FACTOR).join(', ')}`);
  }
  for (const [f, max] of [['title', 200], ['state', 80], ['district', 80]]) {
    if (typeof body[f] === 'string' && body[f].trim().length > max) errors.push(`${f} is too long (max ${max} characters)`);
  }
  if (body.area === undefined || body.area === null || body.area === '' || !Number.isFinite(Number(body.area)) || Number(body.area) <= 0) {
    errors.push('area must be a positive number');
  }
  if (body.lat === undefined || body.lng === undefined || body.lat === null || body.lng === null || body.lat === "" || body.lng === "" || !Number.isFinite(Number(body.lat)) || !Number.isFinite(Number(body.lng))) {
    errors.push('a map location (lat/lng) is required');
  }
  if (body.families !== undefined && body.families !== '' && (!Number.isInteger(Number(body.families)) || Number(body.families) < 0)) {
    errors.push('families must be a number');
  }
  if (body.comp !== undefined && body.comp !== '' && (!Number.isFinite(Number(body.comp)) || Number(body.comp) < 0)) {
    errors.push('compensation must be a number');
  }
  const lat = Number(body.lat), lng = Number(body.lng);
  if (!isNaN(lat) && (lat < -90 || lat > 90)) errors.push('latitude must be between -90 and 90');
  if (!isNaN(lng) && (lng < -180 || lng > 180)) errors.push('longitude must be between -180 and 180');
  for (const [f, max] of [['parcelId', 60], ['surveyNumber', 60], ['tehsil', 80]]) {
    if (body[f] !== undefined && body[f] !== null && (typeof body[f] !== 'string' || body[f].trim().length > max)) {
      errors.push(`${f} must be text up to ${max} characters`);
    }
  }
  return errors;
}

module.exports = { validateProposal };
