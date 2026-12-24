/**
 * Environment-driven configuration (ports, paths, OAuth, SMTP, cookies). No secrets are hard-coded.
 */
const fs = require('fs');
const path = require('path');

// backend/ folder (config/ lives one level below it)
const BACKEND_DIR = path.resolve(__dirname, '..');

const PORT = process.env.PORT || 3000;
// DATA_DIR lets a host point the database and uploads at a persistent disk
// (on Render, a mounted Disk). Without it everything lives next to the code,
// which on most PaaS filesystems is wiped on every deploy/restart.
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : BACKEND_DIR;
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'bhoomisetu.db');
const PUBLIC_DIR = path.resolve(BACKEND_DIR, '..', 'frontend');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_UPLOAD_BODY = 12 * 1024 * 1024;

// Render (and most PaaS) terminate TLS at their edge and forward plain
// HTTP internally - the app itself never needs to speak HTTPS. We only
// need to know whether *this deployment* is public/production, so
// cookies can be marked Secure (browsers then refuse to send them over
// plain HTTP, which matters once there's a real internet-facing URL).
// Locally (NODE_ENV unset), Secure is left off so http://localhost still
// works in a browser that won't treat localhost as a secure context.
const IS_PRODUCTION = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
// "Reset demo data" deletes everything. It stays available for local demos
// (NODE_ENV unset) but is OFF in production unless explicitly enabled.
const DEMO_RESET_ENABLED = process.env.ALLOW_DEMO_RESET ? process.env.ALLOW_DEMO_RESET === 'true' : !IS_PRODUCTION;
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* =====================================================================
   GOOGLE OAUTH + EMAIL CONFIG
   All optional, all read from environment variables so no secrets are
   hardcoded. See README.md for how to get real values for each. Every
   feature that depends on one of these degrades gracefully (a clear
   error/demo-mode fallback) rather than crashing when it's unset.
===================================================================== */
const APP_BASE_URL = process.env.APP_BASE_URL || `http://localhost:${PORT}`;

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || `${APP_BASE_URL}/api/auth/google/callback`;
const GOOGLE_OAUTH_CONFIGURED = !!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);

const SMTP_HOST = process.env.SMTP_HOST || '';
const SMTP_PORT = Number(process.env.SMTP_PORT) || 465;
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;

// X-Forwarded-For is client-controlled except for the entries our own proxy
// appended, so taking its FIRST value lets anyone dodge the login limiter by
// sending a made-up header. TRUST_PROXY_HOPS = how many proxies sit in front
// of this server (Render's edge = 1; locally 0). We count that many entries
// from the RIGHT, which is the part a client cannot forge.
const TRUST_PROXY_HOPS = process.env.TRUST_PROXY_HOPS !== undefined && process.env.TRUST_PROXY_HOPS !== ''
  ? Math.max(0, parseInt(process.env.TRUST_PROXY_HOPS, 10) || 0)
  : (IS_PRODUCTION ? 1 : 0);

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

module.exports = { PORT, BACKEND_DIR, DATA_DIR, DB_PATH, PUBLIC_DIR, UPLOAD_DIR, MAX_FILE_SIZE, MAX_UPLOAD_BODY, IS_PRODUCTION, DEMO_RESET_ENABLED, APP_BASE_URL, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI, GOOGLE_OAUTH_CONFIGURED, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM, TRUST_PROXY_HOPS, SESSION_TTL_MS };
