/**
 * Central error handler: HttpError -> JSON, anything else -> logged 500 with an error id.
 */
const crypto = require('crypto');
const { HttpError } = require('../utils/errors');
const { send } = require('../utils/http');

function errorHandler(err, req, res) {
  // Deliberate HTTP errors thrown by middleware/controllers.
  if (err instanceof HttpError) {
    for (const [name, value] of Object.entries(err.headers)) res.setHeader(name, value);
    return send(res, err.status, { error: err.message, ...err.extra });
  }
  // Client mistakes surfaced by readJsonBody are 4xx, not server faults.
  if (err && err.message === 'Invalid JSON body') return send(res, 400, { error: 'Request body is not valid JSON.' });
  if (err && err.message === 'Payload too large') return send(res, 413, { error: 'Request is too large.' });
  // Anything else is ours: log the detail server-side under a short id the
  // user can quote, and return nothing internal to the client.
  const errorId = crypto.randomUUID().slice(0, 8);
  console.error(`[${errorId}] ${req.method} ${req.url}`, err);
  if (res.headersSent) { try { res.end(); } catch { /* socket already closed */ } return; }
  return send(res, 500, { error: 'Something went wrong on the server. Please try again.', errorId });
}

module.exports = { errorHandler };
