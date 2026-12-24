/**
 * HTTP server: security headers -> auth -> router -> static frontend; one central error handler.
 */
const http = require('http');
const router = require('./routes');
const { applySecurityHeaders } = require('./middleware/security-headers');
const { authenticate } = require('./middleware/auth');
const { serveStatic } = require('./middleware/static');
const { errorHandler } = require('./middleware/error-handler');
const { send } = require('./utils/http');

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  applySecurityHeaders(req, res, url);
  try {
    if (url.startsWith('/api/')) authenticate(req);          // sets req.user (or null)
    if (await router.handle(req, res, url)) return;           // matched an API route
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res); // frontend
    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    return errorHandler(err, req, res);
  }
});

module.exports = server;
