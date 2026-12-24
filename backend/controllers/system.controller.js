/**
 * Liveness probe and public UI config.
 */
const aiService = require('../services/ai/ai.service');
const db = require('../database/connection');
const { DEMO_RESET_ENABLED, IS_PRODUCTION, GOOGLE_OAUTH_CONFIGURED } = require('../config');
const { send } = require('../utils/http');

// GET /api/health -> liveness probe for the host (Render health check).
// Touches the DB so "up but database broken" is reported as unhealthy.
async function health(req, res) {
  try { db.prepare('SELECT 1').get(); return send(res, 200, { status: 'ok' }); }
  catch { return send(res, 503, { status: 'database unavailable' }); }
}

// GET /api/config -> non-sensitive flags the UI needs before login.
async function config(req, res) {
  return send(res, 200, { demoResetEnabled: DEMO_RESET_ENABLED, aiConfigured: aiService.isAIConfigured(), production: IS_PRODUCTION, googleConfigured: GOOGLE_OAUTH_CONFIGURED, emailConfigured: require("../services/email.service").emailConfigured });
}

module.exports = { health, config };
