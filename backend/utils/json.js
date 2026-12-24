/**
 * JSON helpers.
 */
function parseJsonSafe(text, fallback = null) {
  try { return text ? JSON.parse(text) : fallback; } catch { return fallback; }
}

module.exports = { parseJsonSafe };
