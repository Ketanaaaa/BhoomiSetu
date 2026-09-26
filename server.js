/**
 * BhoomiSetu backend
 * ---------------------------------------------------------------
 * A tiny, dependency-free Node.js server that gives the BhoomiSetu
 * prototype a real backend: a SQLite-backed REST API for proposals,
 * plus static hosting for the frontend.
 *
 * Why no Express / npm packages?
 * This runs entirely on Node's built-ins (http, fs, path) and the
 * new built-in `node:sqlite` module (Node 22+), so it works with
 * zero `npm install` and zero internet access.
 *
 * The one exception is `nodemailer`, used only for sending real
 * verification emails (see EMAIL SENDING below). If it isn't
 * installed, or no SMTP_* env vars are set, email sending falls back
 * to "demo mode" automatically - nothing crashes, verification links
 * are just returned directly instead of emailed. Run `npm install`
 * once if you want real emails to go out.
 *
 * Run:
 *   node server.js
 * Then open:
 *   http://localhost:3000
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'bhoomisetu.db');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOAD_DIR = path.join(__dirname, 'uploads');
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_UPLOAD_BODY = 12 * 1024 * 1024;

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

let nodemailer = null;
try { nodemailer = require('nodemailer'); } catch { /* not installed - email sending falls back to demo mode */ }

const SMTP_HOST = process.env.SMTP_HOST || '';
const SMTP_PORT = Number(process.env.SMTP_PORT) || 465;
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;
const EMAIL_SENDING_CONFIGURED = !!(nodemailer && SMTP_HOST && SMTP_USER && SMTP_PASS);

let mailTransporter = null;
if (EMAIL_SENDING_CONFIGURED) {
  mailTransporter = nodemailer.createTransport({
    host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
}

// Sends the verification email if SMTP is configured; otherwise returns
// the link directly so the caller (the register endpoint) can hand it
// back in the API response - the frontend then just displays it, so the
// whole signup -> verify flow still works end to end with zero email
// infrastructure set up.
async function sendVerificationEmail(user, token) {
  const link = `${APP_BASE_URL}/api/auth/verify?token=${token}`;
  if (!mailTransporter) return { sent: false, link };
  try {
    await mailTransporter.sendMail({
      from: SMTP_FROM,
      to: user.email,
      subject: 'Verify your BhoomiSetu account',
      html: `<p>Hi ${user.name},</p><p>Confirm your email to activate your BhoomiSetu account:</p><p><a href="${link}">${link}</a></p><p>This link expires in 24 hours.</p>`,
    });
    return { sent: true, link: null };
  } catch (err) {
    console.error('Verification email failed to send:', err.message);
    return { sent: false, link };
  }
}

const ALLOWED_UPLOADS = new Map([
  ['application/pdf', '.pdf'],
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
]);

// Simple in-memory sliding-window rate limiter for the login/register
// endpoints, keyed by client IP + action. No external store needed for a
// single-process deployment; the bucket map is pruned opportunistically
// once it grows past 1000 entries so a long-running server doesn't leak
// memory from one-off/abandoned IPs.
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_LIMITS = { login: 10, register: 5 };
const authRateLimitBuckets = new Map();

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  return (forwarded ? forwarded.split(',')[0].trim() : req.socket.remoteAddress) || 'unknown';
}

// Returns 0 if the request is within its limit (and records this attempt),
// or the number of seconds to wait before retrying if it isn't.
function checkAuthRateLimit(req, action) {
  const now = Date.now();
  const key = `${action}:${getClientIp(req)}`;
  const existing = authRateLimitBuckets.get(key) || [];
  const recent = existing.filter(timestamp => now - timestamp < AUTH_RATE_LIMIT_WINDOW_MS);
  if (recent.length >= AUTH_RATE_LIMITS[action]) {
    authRateLimitBuckets.set(key, recent);
    return Math.max(1, Math.ceil((AUTH_RATE_LIMIT_WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  authRateLimitBuckets.set(key, recent);
  if (authRateLimitBuckets.size > 1000) {
    for (const [bucketKey, timestamps] of authRateLimitBuckets) {
      if (!timestamps.some(timestamp => now - timestamp < AUTH_RATE_LIMIT_WINDOW_MS)) {
        authRateLimitBuckets.delete(bucketKey);
      }
    }
  }
  return 0;
}

const STAGE_COUNT = 6; // Proposal Submitted -> ... -> Possession
const STAGES_SERVER = ['Proposal Submitted', 'District/State Review', 'Central Approval', 'GIS Geo-Tagging', 'Compensation & R&R', 'Possession'];

// How many days a case can sit in a given stage before it's flagged "at risk".
// This is a rule-based first pass at the "predictive analytics" the pitch deck
// promises: it doesn't require any training data, just the timestamp of the
// last stage change, so it works from day one and can be swapped for a real
// trained model later once historical case-duration data exists.
const STAGE_RISK_DAYS = [30, 45, 60, 30, 60, Infinity]; // last stage (Possession) is never "at risk"

/* ---------------------------------------------------------------
   DATABASE
--------------------------------------------------------------- */
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS proposals (
    id        TEXT PRIMARY KEY,
    title     TEXT NOT NULL,
    purpose   TEXT NOT NULL,
    state     TEXT NOT NULL,
    district  TEXT NOT NULL,
    area      REAL NOT NULL DEFAULT 0,
    families  INTEGER NOT NULL DEFAULT 0,
    comp      REAL NOT NULL DEFAULT 0,
    lat       REAL NOT NULL,
    lng       REAL NOT NULL,
    stage     INTEGER NOT NULL DEFAULT 0,
    date      TEXT NOT NULL,
    stage_updated_at TEXT NOT NULL DEFAULT '',
    acquisition_type TEXT NOT NULL DEFAULT 'Government',
    consent_percentage REAL NOT NULL DEFAULT 0,
    sia_status TEXT NOT NULL DEFAULT 'Not Started'
  );
`);

// Migration guard: older databases created before stage_updated_at existed
// won't have the column yet. ALTER TABLE ADD COLUMN has no "IF NOT EXISTS"
// in SQLite, so we probe for the column and add it only if missing.
{
  const existingColumns = db.prepare("PRAGMA table_info(proposals)").all().map(c => c.name);
  if (!existingColumns.includes('stage_updated_at')) {
    db.exec("ALTER TABLE proposals ADD COLUMN stage_updated_at TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE proposals SET stage_updated_at = date WHERE stage_updated_at = ''");
  }
  // LARR Act compliance fields: acquisition_type drives the Section 2(2)
  // consent threshold (70% PPP / 80% private company; none for government
  // acquisitions), consent_percentage is the officer-reported consent
  // obtained so far, sia_status tracks the Section 4 Social Impact
  // Assessment. Existing/seeded rows default to 'Government' so they are
  // never blocked by the consent check added to the advance endpoint below.
  if (!existingColumns.includes('acquisition_type')) {
    db.exec("ALTER TABLE proposals ADD COLUMN acquisition_type TEXT NOT NULL DEFAULT 'Government'");
  }
  if (!existingColumns.includes('consent_percentage')) {
    db.exec("ALTER TABLE proposals ADD COLUMN consent_percentage REAL NOT NULL DEFAULT 0");
  }
  if (!existingColumns.includes('sia_status')) {
    db.exec("ALTER TABLE proposals ADD COLUMN sia_status TEXT NOT NULL DEFAULT 'Not Started'");
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            TEXT PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt          TEXT NOT NULL,
    role          TEXT NOT NULL,
    name          TEXT NOT NULL,
    email             TEXT UNIQUE,
    phone             TEXT,
    email_verified    INTEGER NOT NULL DEFAULT 0,
    verification_token TEXT,
    verification_expires INTEGER,
    google_id         TEXT UNIQUE,
    auth_provider     TEXT NOT NULL DEFAULT 'local'
  );
`);

// Migration guard: accounts created before Google login / email
// verification existed won't have these columns yet.
{
  const userColumns = db.prepare("PRAGMA table_info(users)").all().map(c => c.name);
  const addUserColumn = (name, def) => { if (!userColumns.includes(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`); };
  addUserColumn('email', 'TEXT');
  addUserColumn('phone', 'TEXT');
  addUserColumn('email_verified', 'INTEGER NOT NULL DEFAULT 0');
  addUserColumn('verification_token', 'TEXT');
  addUserColumn('verification_expires', 'INTEGER');
  addUserColumn('google_id', 'TEXT');
  addUserColumn('auth_provider', "TEXT NOT NULL DEFAULT 'local'");
  // Pre-existing demo/seeded accounts (district_officer, ministry_viewer,
  // anyone who signed up before this migration) shouldn't suddenly be
  // locked out by an email-verification gate they never had.
  db.exec("UPDATE users SET email_verified = 1 WHERE email_verified = 0 AND verification_token IS NULL");
}

// SQLite's ALTER TABLE ADD COLUMN can't attach a UNIQUE constraint, so for
// databases migrated from an older schema (no email/google_id columns),
// uniqueness is enforced here instead via a partial index - NULLs (rows
// with no email or no Google link) are allowed to repeat, only actual
// values must be unique.
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL");
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL");

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id        TEXT PRIMARY KEY,
    user_id   TEXT NOT NULL,
    expires   INTEGER NOT NULL
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS audit_log (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp    TEXT NOT NULL,
    user_id      TEXT NOT NULL,
    username     TEXT NOT NULL,
    role         TEXT NOT NULL,
    action       TEXT NOT NULL,
    proposal_id  TEXT NOT NULL,
    detail       TEXT NOT NULL,
    params       TEXT
  );
`);

// Migration guard for the `params` column, added so the frontend can
// re-render audit entries in whichever language is selected (same pattern
// as notifications.params) instead of the English `detail` text baked in
// at write time.
{
  const auditColumns = db.prepare("PRAGMA table_info(audit_log)").all().map(c => c.name);
  if (!auditColumns.includes('params')) {
    db.exec("ALTER TABLE audit_log ADD COLUMN params TEXT");
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS documents (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    proposal_id   TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_name   TEXT NOT NULL UNIQUE,
    mime_type     TEXT NOT NULL,
    size          INTEGER NOT NULL,
    uploaded_by   TEXT NOT NULL,
    uploaded_at   TEXT NOT NULL,
    version       INTEGER NOT NULL DEFAULT 1,
    is_current    INTEGER NOT NULL DEFAULT 1
  );
`);

// Migration guard: older databases won't have version/is_current yet.
{
  const docColumns = db.prepare("PRAGMA table_info(documents)").all().map(c => c.name);
  if (!docColumns.includes('version')) {
    db.exec("ALTER TABLE documents ADD COLUMN version INTEGER NOT NULL DEFAULT 1");
  }
  if (!docColumns.includes('is_current')) {
    db.exec("ALTER TABLE documents ADD COLUMN is_current INTEGER NOT NULL DEFAULT 1");
  }
}

// Notifications: role-broadcast or user-targeted alerts, with per-user read
// tracking in a separate table (since a broadcast to "every district
// officer" is one row, but each officer reads it independently).
db.exec(`
  CREATE TABLE IF NOT EXISTS notifications (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at    TEXT NOT NULL,
    audience_role TEXT,
    user_id       TEXT,
    proposal_id   TEXT,
    kind          TEXT NOT NULL,
    message       TEXT NOT NULL,
    params        TEXT
  );
`);

// Migration guard for the `params` column (structured data behind each
// notification's `message`, e.g. {title, stageIndex}) added so the
// frontend can re-render notifications in whichever language the user has
// selected, instead of being stuck with the English sentence baked in at
// write time.
{
  const notifColumns = db.prepare("PRAGMA table_info(notifications)").all().map(c => c.name);
  if (!notifColumns.includes('params')) {
    db.exec("ALTER TABLE notifications ADD COLUMN params TEXT");
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS notification_reads (
    notification_id INTEGER NOT NULL,
    user_id          TEXT NOT NULL,
    read_at          TEXT NOT NULL,
    PRIMARY KEY (notification_id, user_id)
  );
`);

// Tracks which proposals we've already raised an at-risk notification for,
// so the periodic scan (below) doesn't re-notify every hour for the same
// case sitting in the same stage.
db.exec(`
  CREATE TABLE IF NOT EXISTS risk_notified (
    proposal_id TEXT NOT NULL,
    stage       INTEGER NOT NULL,
    PRIMARY KEY (proposal_id, stage)
  );
`);

// Public objections (LARR Act Section 15: any affected person may object
// to a preliminary notification within 60 days, heard by the Collector).
// Filing is open to anyone - no login required - since the people most
// likely to object are landowners, not necessarily platform account
// holders; the district officer reviews and responds.
db.exec(`
  CREATE TABLE IF NOT EXISTS objections (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    proposal_id      TEXT NOT NULL,
    name             TEXT NOT NULL,
    contact          TEXT,
    message          TEXT NOT NULL,
    filed_at         TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'Pending',
    officer_response TEXT,
    responded_at     TEXT,
    responded_by     TEXT
  );
`);

// A lightweight, rule-based precedent library: past dispute
// situations/resolutions that officers can search and that get
// surfaced (by simple tag overlap, not ML) against a case's purpose and
// open objections - institutional memory without a training pipeline.
db.exec(`
  CREATE TABLE IF NOT EXISTS precedents (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT NOT NULL,
    tags       TEXT NOT NULL,
    situation  TEXT NOT NULL,
    resolution TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// stage_updated_at is when the case last moved stage (or was submitted, if it
// hasn't moved yet). Seeds are defined as "days ago" rather than fixed
// calendar dates, and resolved to real dates at insert time - so the demo
// always shows a realistic, believable mix of on-track and at-risk cases
// no matter what day it's actually run on.
function daysAgo(n) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

// Real Uttar Pradesh land-acquisition projects (SIH26016 pilot-state data),
// sourced from public UPEIDA/Railway Ministry/news reporting as of the
// project's build date. Project names, districts, total hectares, and key
// dates/percentages are as publicly reported; per-project compensation
// (Cr) and family counts are reasonable estimates derived from those
// public figures where an exact number wasn't published (Jewar Airport's
// family counts and Phase 2/3 compensation ARE the exact reported
// figures). One entry (p12) is explicitly a fictional illustrative case,
// kept only to demonstrate the PPP consent-gating feature live, since no
// currently-public UP acquisition in this dataset is PPP/private-company
// led. See README.md for the source list.
const SEED_RAW = [
  {id:'p1', title:'Ganga Expressway \u2014 Meerut Package', purpose:'Highway', state:'Uttar Pradesh', district:'Meerut', lat:28.985,lng:77.706, area:1043, families:890, comp:1512, stage:5, submittedDaysAgo:2090, stageDaysAgo:143},
  {id:'p2', title:'Ganga Expressway \u2014 Prayagraj Package', purpose:'Highway', state:'Uttar Pradesh', district:'Prayagraj', lat:25.436,lng:81.846, area:600, families:510, comp:870, stage:4, submittedDaysAgo:1600, stageDaysAgo:200},
  {id:'p3', title:'Gorakhpur Link Expressway', purpose:'Highway', state:'Uttar Pradesh', district:'Gorakhpur', lat:26.761,lng:83.373, area:1009, families:860, comp:1463, stage:5, submittedDaysAgo:1800, stageDaysAgo:456},
  {id:'p4', title:'Aligarh\u2013Palwal Link Expressway', purpose:'Highway', state:'Uttar Pradesh', district:'Aligarh', lat:27.897,lng:78.088, area:228, families:195, comp:456, stage:1, submittedDaysAgo:600, stageDaysAgo:570},
  {id:'p5', title:'Khalilabad\u2013Bahraich Rail Line Doubling', purpose:'Railway', state:'Uttar Pradesh', district:'Gonda', lat:27.133,lng:81.967, area:130, families:110, comp:160, stage:3, submittedDaysAgo:1600, stageDaysAgo:300},
  {id:'p6', title:'Noida International Airport \u2014 Phase 1', purpose:'Urban Development', state:'Uttar Pradesh', district:'Gautam Buddha Nagar', lat:28.120,lng:77.566, area:1239, families:3003, comp:384, stage:5, submittedDaysAgo:2000, stageDaysAgo:600},
  {id:'p7', title:'Noida International Airport \u2014 Phase 2 & 3 Expansion', purpose:'Urban Development', state:'Uttar Pradesh', district:'Gautam Buddha Nagar', lat:28.132,lng:77.548, area:1858, families:15000, comp:869, stage:1, submittedDaysAgo:700, stageDaysAgo:326},
  {id:'p8', title:'UP Defence Industrial Corridor \u2014 Jhansi Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Jhansi', lat:25.448,lng:78.569, area:617, families:525, comp:185, stage:5, submittedDaysAgo:1900, stageDaysAgo:400},
  {id:'p9', title:'UP Defence Industrial Corridor \u2014 Aligarh Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Aligarh', lat:27.881,lng:78.055, area:263, families:225, comp:130, stage:5, submittedDaysAgo:2000, stageDaysAgo:500},
  {id:'p10', title:'UP Defence Industrial Corridor \u2014 Agra Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Agra', lat:27.177,lng:78.008, area:120, families:100, comp:48, stage:1, submittedDaysAgo:1000, stageDaysAgo:550},
  {id:'p11', title:'Saryu Nahar Pariyojana \u2014 Gorakhpur Section', purpose:'Irrigation', state:'Uttar Pradesh', district:'Gorakhpur', lat:26.700,lng:83.400, area:800, families:680, comp:294, stage:5, submittedDaysAgo:2500, stageDaysAgo:1700, siaStatus:'Completed'},
  {id:'p12', title:'[Illustrative] PPP Logistics Park \u2014 Lucknow IMLC Node', purpose:'Industrial Corridor', state:'Uttar Pradesh', district:'Lucknow', lat:26.847,lng:80.946, area:45, families:60, comp:95, stage:1, submittedDaysAgo:90, stageDaysAgo:60, acquisitionType:'PPP', consentPercentage:55},
  {id:'p13', title:'Samruddhi Mahamarg \u2014 Nagpur Section', purpose:'Highway', state:'Maharashtra', district:'Nagpur', lat:21.146,lng:79.088, area:187, families:160, comp:100, stage:5, submittedDaysAgo:2900, stageDaysAgo:1200},
  {id:'p14', title:'Samruddhi Mahamarg \u2014 Thane Section', purpose:'Highway', state:'Maharashtra', district:'Thane', lat:19.218,lng:72.978, area:1119, families:950, comp:598, stage:5, submittedDaysAgo:2900, stageDaysAgo:1200},
  {id:'p15', title:'Samruddhi Mahamarg \u2014 Jalna Section', purpose:'Highway', state:'Maharashtra', district:'Jalna', lat:19.841,lng:75.886, area:350, families:300, comp:187, stage:1, submittedDaysAgo:2900, stageDaysAgo:2600},
  {id:'p16', title:'Chennai\u2013Salem Expressway \u2014 Tiruvannamalai Package', purpose:'Highway', state:'Tamil Nadu', district:'Tiruvannamalai', lat:12.225,lng:79.075, area:837, families:853, comp:2729, stage:1, submittedDaysAgo:2800, stageDaysAgo:2700},
  {id:'p17', title:'Pavagada Solar Park', purpose:'Renewable Energy', state:'Karnataka', district:'Tumkur', lat:14.106,lng:77.280, area:5140, families:1650, comp:410, stage:5, submittedDaysAgo:3800, stageDaysAgo:2500},
  {id:'p18', title:'Bhadla Solar Park', purpose:'Renewable Energy', state:'Rajasthan', district:'Jodhpur', lat:27.543,lng:71.928, area:5600, families:280, comp:340, stage:5, submittedDaysAgo:3300, stageDaysAgo:1800},
  {id:'p19', title:'Khavda Renewable Energy Park', purpose:'Renewable Energy', state:'Gujarat', district:'Kutch', lat:24.117,lng:69.350, area:72600, families:1200, comp:2100, stage:3, submittedDaysAgo:2100, stageDaysAgo:500},
  {id:'p20', title:'Charanka Solar Park', purpose:'Renewable Energy', state:'Gujarat', district:'Patan', lat:23.907,lng:71.197, area:2000, families:340, comp:145, stage:5, submittedDaysAgo:5500, stageDaysAgo:4800},
];

// Resolved fresh every time the server starts / data is reset, so "at risk"
// always reflects a sensible spread relative to the current date.
function buildSeed() {
  return SEED_RAW.map(p => ({
    ...p,
    date: daysAgo(p.submittedDaysAgo),
    stageUpdatedAt: daysAgo(p.stageDaysAgo),
  }));
}

const insertStmt = db.prepare(`
  INSERT OR REPLACE INTO proposals
    (id,title,purpose,state,district,area,families,comp,lat,lng,stage,date,stage_updated_at,acquisition_type,consent_percentage,sia_status)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
`);

function insertAll(list) {
  for (const p of list) {
    insertStmt.run(
      p.id, p.title, p.purpose, p.state, p.district, p.area, p.families, p.comp, p.lat, p.lng, p.stage, p.date,
      p.stageUpdatedAt || p.date, p.acquisitionType || 'Government', p.consentPercentage || 0, p.siaStatus || 'Not Started'
    );
  }
}

function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM proposals').get();
  if (row.c === 0) insertAll(buildSeed());
}
seedIfEmpty();

// A small rule-based precedent library (not ML): past dispute situations
// and how they were resolved, tagged so a new case's purpose or objection
// text can be matched against them by simple keyword overlap. Institutional
// memory an officer can search and cite, without a training pipeline.
const PRECEDENT_SEED = [
  { title: 'Market value dispute settled via updated circle rate', tags: 'compensation, market value, valuation, highway',
    situation: 'Landowners along a highway-widening corridor rejected the assessed compensation, arguing the circle rate used predated a nearby commercial rezoning.',
    resolution: 'District SDM commissioned a fresh valuation citing the rezoning; revised award increased compensation by 22%, and objectors withdrew their claims.' },
  { title: 'Boundary/survey discrepancy resolved with joint re-survey', tags: 'survey, boundary, title, gis, geo-tagging',
    situation: 'Two adjacent khasra numbers were geo-tagged with overlapping boundaries, causing two families to both claim the same compensation award.',
    resolution: 'A joint physical re-survey with both parties and the revenue inspector present corrected the GIS record; awards were split per the corrected boundary.' },
  { title: 'PPP project stalled by consent withdrawal', tags: 'consent, ppp, withdrawal, industrial corridor',
    situation: 'A PPP industrial-corridor project had crossed the 70% consent threshold, but several landowners later withdrew consent citing inadequate consultation.',
    resolution: 'A fresh round of gram sabha consultations was held; the project proceeded once re-affirmed consent again cleared the statutory threshold.' },
  { title: 'Possession delayed by pending civil litigation', tags: 'possession, litigation, delay, court, railway',
    situation: 'A railway line case was ready for possession, but a civil suit over inheritance rights to one parcel froze the entire award.',
    resolution: 'Compensation for the disputed parcel was deposited with the court (Section 31(2), LARR Act) and possession proceeded for all undisputed parcels.' },
  { title: 'SIA objection over livelihood impact upheld', tags: 'sia, livelihood, social impact, irrigation',
    situation: 'An irrigation-canal SIA was challenged by landless agricultural laborers who were not counted as "affected families" despite losing their livelihood.',
    resolution: 'The Expert Group revised the SIA to include livelihood-dependent (not just land-owning) families, adding them to the R&R package.' },
  { title: 'Forest-rights conflict required FRA clearance first', tags: 'tribal, forest rights, fra, industrial corridor, consent',
    situation: 'An industrial-corridor project overlapped a Scheduled Area; work began before Forest Rights Act (FRA) claims in the area were settled.',
    resolution: 'Work was paused pending Gram Sabha consent under FRA Section 4(5); the project resumed only after FRA titles were settled or excluded from the footprint.' },
  { title: 'Competing ownership claims resolved via succession certificate', tags: 'title, ownership, succession, inheritance, compensation',
    situation: 'Multiple heirs of a deceased landowner each claimed the full compensation award for an urban-development parcel, with no updated revenue record.',
    resolution: 'Compensation was held in a revenue deposit until a succession certificate was produced; the award was then apportioned per the certificate.' },
];

function seedPrecedentsIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM precedents').get();
  if (row.c > 0) return;
  const insert = db.prepare('INSERT INTO precedents (title, tags, situation, resolution, created_by, created_at) VALUES (?,?,?,?,?,?)');
  const now = new Date().toISOString();
  for (const p of PRECEDENT_SEED) insert.run(p.title, p.tags, p.situation, p.resolution, 'system', now);
}
seedPrecedentsIfEmpty();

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

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function makeUser({ id, username, password, role, name }) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { id, username, passwordHash: hashPassword(password, salt), salt, role, name };
}

// Google account linking (this is the "if the email matches, both logins
// point to the same account" behaviour): matched by google_id first
// (fastest path once linked), then by email - which links a Google login
// to an existing locally-registered account with the same address,
// marking it verified and provider 'both'. Returns null if neither
// matches (the caller decides what that means - see the two functions
// below, which is why linking is factored out here rather than baked
// into "create if missing").
function linkGoogleToExistingUser({ googleId, email }) {
  let user = db.prepare('SELECT * FROM users WHERE google_id = ?').get(googleId);
  if (user) return user;

  user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (user) {
    const provider = user.auth_provider === 'local' ? 'both' : 'google';
    db.prepare('UPDATE users SET google_id = ?, auth_provider = ?, email_verified = 1 WHERE id = ?').run(googleId, provider, user.id);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  }
  return null;
}

// Used by the register-screen "Continue with Google": links to an
// existing account with the same email if one exists, otherwise creates
// a brand-new citizen account. This is the only Google flow allowed to
// create an account.
function findOrCreateGoogleUser({ googleId, email, name }) {
  const linked = linkGoogleToExistingUser({ googleId, email });
  if (linked) return linked;

  const id = 'u_' + crypto.randomBytes(12).toString('hex');
  const usernameBase = (email.split('@')[0] || 'user').replace(/[^A-Za-z0-9_]/g, '').slice(0, 20) || 'user';
  const username = `${usernameBase}_${crypto.randomBytes(3).toString('hex')}`;
  const randomPassword = crypto.randomBytes(32).toString('hex'); // never shown - this account only ever logs in via Google
  const newUser = makeUser({ id, username, password: randomPassword, role: 'citizen', name: name || usernameBase });
  db.prepare(`
    INSERT INTO users (id, username, password_hash, salt, role, name, email, email_verified, google_id, auth_provider)
    VALUES (?,?,?,?,?,?,?,1,?,'google')
  `).run(newUser.id, newUser.username, newUser.passwordHash, newUser.salt, newUser.role, newUser.name, email, googleId);
  logStmt.run(new Date().toISOString(), newUser.id, newUser.username, newUser.role, 'register', '', 'Account created via Google sign-in', JSON.stringify({ username: newUser.username }));
  return db.prepare('SELECT * FROM users WHERE id = ?').get(newUser.id);
}

// Used by the login-screen "Continue with Google": only ever links to an
// existing account (by google_id, or by email if that account was
// created locally and this is its first Google sign-in) - never creates
// one. Returns null if no account exists yet, so the caller can send the
// person to sign up instead.
function findGoogleUserForLogin({ googleId, email }) {
  return linkGoogleToExistingUser({ googleId, email });
}

function seedUsersIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM users').get();
  if (row.c > 0) {
    console.log(`Users table already has ${row.c} account(s) from a previous run — not reseeding.`);
    console.log('If login fails with the credentials in the README, this existing bhoomisetu.db');
    console.log('likely predates them. Stop the server, delete bhoomisetu.db, and restart to reseed.');
    return;
  }
  const seedUsers = [
    makeUser({ id: 'u1', username: 'district_officer', password: 'ChangeMe123!', role: 'district', name: 'District Officer, Jalandhar' }),
    makeUser({ id: 'u2', username: 'ministry_viewer', password: 'ChangeMe123!', role: 'ministry', name: 'Central Ministry Desk' }),
  ];
  const stmt = db.prepare(`INSERT INTO users (id, username, password_hash, salt, role, name, email_verified, auth_provider) VALUES (?,?,?,?,?,?,1,'local')`);
  for (const user of seedUsers) stmt.run(user.id, user.username, user.passwordHash, user.salt, user.role, user.name);
  console.log(`Seeded ${seedUsers.length} demo accounts: ${seedUsers.map(u => u.username).join(', ')}`);
}
seedUsersIfEmpty();

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessionInsert = db.prepare('INSERT INTO sessions (id, user_id, expires) VALUES (?,?,?)');
const sessionSelect = db.prepare('SELECT * FROM sessions WHERE id = ?');
const sessionDelete = db.prepare('DELETE FROM sessions WHERE id = ?');
const sessionPrune = db.prepare('DELETE FROM sessions WHERE expires < ?');

function createSession(userId) {
  const sessionId = crypto.randomBytes(24).toString('hex');
  sessionInsert.run(sessionId, userId, Date.now() + SESSION_TTL_MS);
  return sessionId;
}

function getSession(sessionId) {
  if (typeof sessionId !== 'string' || !sessionId) return null;
  const session = sessionSelect.get(sessionId);
  if (!session) return null;
  if (Date.now() > session.expires) {
    sessionDelete.run(sessionId);
    return null;
  }
  return session;
}

function parseCookies(req) {
  const cookies = {};
  const header = req.headers.cookie;
  if (!header) return cookies;
  for (const pair of header.split(';')) {
    const index = pair.indexOf('=');
    if (index === -1) continue;
    cookies[pair.slice(0, index).trim()] = decodeURIComponent(pair.slice(index + 1).trim());
  }
  return cookies;
}

function getCurrentUser(req) {
  const session = getSession(parseCookies(req).bhoomisetu_session);
  if (!session) return null;
  return db.prepare('SELECT id, username, role, name FROM users WHERE id = ?').get(session.user_id) || null;
}

const logStmt = db.prepare(`
  INSERT INTO audit_log (timestamp, user_id, username, role, action, proposal_id, detail, params)
  VALUES (?,?,?,?,?,?,?,?)
`);

function logAction(user, action, proposalId, detail, params = null) {
  logStmt.run(new Date().toISOString(), user.id, user.username, user.role, action, proposalId, detail, params ? JSON.stringify(params) : null);
}

/* ---------------------------------------------------------------
   NOTIFICATIONS
   notify() broadcasts to every user with a given role (audienceRole)
   or, if userId is given instead, to just that one user. Read state
   is tracked per-user in notification_reads so a broadcast notification
   can be "read" by one officer and still unread for another.
--------------------------------------------------------------- */
const notifyInsert = db.prepare(`
  INSERT INTO notifications (created_at, audience_role, user_id, proposal_id, kind, message, params)
  VALUES (?,?,?,?,?,?,?)
`);

function notify({ audienceRole = null, userId = null, proposalId = null, kind, message, params = null }) {
  notifyInsert.run(new Date().toISOString(), audienceRole, userId, proposalId, kind, message, params ? JSON.stringify(params) : null);
}

function getNotificationsForUser(user, { unreadOnly = false } = {}) {
  const rows = db.prepare(`
    SELECT n.*, r.read_at
    FROM notifications n
    LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?
    WHERE n.user_id = ? OR n.audience_role = ? OR (n.audience_role IS NULL AND n.user_id IS NULL)
    ORDER BY n.created_at DESC
    LIMIT 100
  `).all(user.id, user.id, user.role);
  const mapped = rows.map(r => {
    let params = null;
    try { params = r.params ? JSON.parse(r.params) : null; } catch { params = null; }
    return {
      id: r.id, created_at: r.created_at, proposal_id: r.proposal_id,
      kind: r.kind, message: r.message, params, read: !!r.read_at,
    };
  });
  return unreadOnly ? mapped.filter(n => !n.read) : mapped;
}

const notifReadUpsert = db.prepare(`
  INSERT INTO notification_reads (notification_id, user_id, read_at) VALUES (?,?,?)
  ON CONFLICT(notification_id, user_id) DO UPDATE SET read_at = excluded.read_at
`);

// Scans for proposals that have just crossed their at-risk threshold and
// raises one notification per newly-at-risk case, to the "district" role
// (they're the ones who can act - advance the case). risk_notified keeps
// this idempotent across repeated scans: once notified for a given
// proposal+stage, it won't fire again until the case moves to a new stage.
function scanForRiskNotifications() {
  const atRisk = getAll().filter(p => p.at_risk);
  const already = new Set(db.prepare('SELECT proposal_id, stage FROM risk_notified').all().map(r => `${r.proposal_id}:${r.stage}`));
  const markSeen = db.prepare('INSERT OR IGNORE INTO risk_notified (proposal_id, stage) VALUES (?,?)');
  for (const p of atRisk) {
    const key = `${p.id}:${p.stage}`;
    if (already.has(key)) continue;
    notify({
      audienceRole: 'district',
      proposalId: p.id,
      kind: 'at_risk',
      message: `"${p.title}" has been in ${STAGES_SERVER[p.stage]} for ${p.days_in_stage} days - past the ${p.risk_threshold_days}-day threshold.`,
      params: { title: p.title, days: p.days_in_stage, threshold: p.risk_threshold_days, stageIndex: p.stage },
    });
    markSeen.run(p.id, p.stage);
  }
}

function readRawBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Upload is too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipart(body, contentType) {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!boundaryMatch) throw new Error('Missing multipart boundary');
  const boundary = Buffer.from(`--${boundaryMatch[1] || boundaryMatch[2]}`);
  const parts = [];
  let start = 0;
  while (start < body.length) {
    const boundaryStart = body.indexOf(boundary, start);
    if (boundaryStart === -1) break;
    const partStart = boundaryStart + boundary.length;
    if (body.slice(partStart, partStart + 2).toString() === '--') break;
    const contentStart = partStart + 2;
    const nextBoundary = body.indexOf(boundary, contentStart);
    if (nextBoundary === -1) break;
    const part = body.slice(contentStart, nextBoundary - 2);
    const separator = Buffer.from('\r\n\r\n');
    const headerEnd = part.indexOf(separator);
    if (headerEnd !== -1) {
      const headers = part.slice(0, headerEnd).toString('utf8');
      const dispositionHeader = headers.match(/content-disposition:\s*([^\r\n]+)/i);
      const type = headers.match(/content-type:\s*([^\r\n]+)/i);
      const name = dispositionHeader && dispositionHeader[1].match(/(?:^|;)\s*name="([^"]*)"/i);
      const filename = dispositionHeader && dispositionHeader[1].match(/(?:^|;)\s*filename="([^"]*)"/i);
      if (name) {
        parts.push({ name: name[1], filename: filename ? filename[1] : '', mimeType: type ? type[1].trim().toLowerCase() : '', data: part.slice(headerEnd + separator.length) });
      }
    }
    start = nextBoundary;
  }
  return parts;
}

function getAll() {
  return db.prepare('SELECT * FROM proposals ORDER BY date DESC').all().map(withRisk);
}
function getOne(id) {
  const row = db.prepare('SELECT * FROM proposals WHERE id = ?').get(id);
  return row ? withRisk(row) : row;
}
function resetData() {
  db.exec('DELETE FROM proposals');
  insertAll(buildSeed());
}
function advanceOne(id) {
  const now = new Date().toISOString().slice(0, 10);
  db.prepare('UPDATE proposals SET stage = stage + 1, stage_updated_at = ? WHERE id = ?').run(now, id);
  return getOne(id);
}

// Attaches rule-based risk info to a proposal row without storing it: how
// many days the case has sat in its current stage, and whether that exceeds
// the threshold for that stage (STAGE_RISK_DAYS). This is what powers the
// "at risk" badges, the dashboard alert banner, and the red map markers.
function withRisk(row) {
  const updated = row.stage_updated_at || row.date;
  const daysInStage = Math.max(0, Math.floor((Date.now() - new Date(updated + 'T00:00:00Z').getTime()) / 86400000));
  const thresholdDays = STAGE_RISK_DAYS[row.stage] ?? Infinity;
  const risk = predictDelayRisk(row, daysInStage, thresholdDays);
  return {
    ...row, days_in_stage: daysInStage, at_risk: daysInStage > thresholdDays,
    risk_threshold_days: Number.isFinite(thresholdDays) ? thresholdDays : null,
    risk_score: risk.score, risk_level: risk.level, risk_factors: risk.factors, risk_factor_codes: risk.factorCodes,
  };
}

// Purpose-type delay factors: a rule-based estimate of which project
// categories tend to run into more friction under the LARR Act (broader
// Social Impact Assessment consultation, environmental clearances,
// multi-village consent) versus more linear, faster-moving categories.
// This is domain-informed, not trained on data - the demo dataset has too
// few historical stage transitions to fit a real model, and a transparent
// rule set is more appropriate for a public-sector tool anyway (an officer
// can see exactly why a case is flagged, not just trust a black box).
// LARR Act Section 2(2): prior consent of affected families is required
// only for PPP and private-company acquisitions, not for a government
// acquiring land directly for its own public purpose. Thresholds are the
// statutory minimums.
const ACQUISITION_TYPES = ['Government', 'PPP', 'Private Company'];
const CONSENT_THRESHOLD = { 'PPP': 70, 'Private Company': 80 };
const SIA_STATUSES = ['Not Started', 'In Progress', 'Completed', 'Exempted'];
const OBJECTION_STATUSES = ['Pending', 'Reviewed', 'Resolved'];

const PURPOSE_DELAY_FACTOR = {
  'Irrigation': 12,
  'Industrial Corridor': 10,
  'Urban Development': 8,
  'Renewable Energy': 4,
  'Railway': -3,
  'Highway': -5,
};

// Rule-based "predictive analytics" (per the Expected Solution in the
// problem statement): a 0-100 delay-risk score built from the case's
// current stage overrun, its scale (families/area - larger acquisitions
// statutorily require wider consultation and are empirically slower), and
// its project category. Every point added is named in `factors`, so the
// UI can show *why* a case is flagged, not just that it is.
function predictDelayRisk(row, daysInStage, thresholdDays) {
  const factors = [];
  const factorCodes = [];
  if (!Number.isFinite(thresholdDays)) {
    return { score: 0, level: 'Low', factors: ['Workflow complete - possession stage'], factorCodes: [{ code: 'complete', params: {} }] };
  }

  const ratio = daysInStage / thresholdDays;
  let score = Math.round(Math.min(ratio, 2) * 50); // 1.0x threshold -> 50, 2x+ -> 100
  if (ratio >= 1) {
    factors.push(`${daysInStage} days in this stage, past the ${thresholdDays}-day threshold`);
    factorCodes.push({ code: 'overrun', params: { days: daysInStage, threshold: thresholdDays } });
  } else if (ratio >= 0.7) {
    factors.push(`${daysInStage} of ${thresholdDays} expected days in this stage used`);
    factorCodes.push({ code: 'approaching', params: { days: daysInStage, threshold: thresholdDays } });
  }

  if (row.families >= 100) {
    score += 15;
    factors.push(`Large-scale acquisition (${row.families} families) - broader consultation required under LARR`);
    factorCodes.push({ code: 'large_families', params: { families: row.families } });
  } else if (row.families >= 50) {
    score += 8;
    factors.push(`${row.families} families affected - above-average consultation load`);
    factorCodes.push({ code: 'above_avg_families', params: { families: row.families } });
  }

  if (row.area >= 150) {
    score += 10;
    factors.push(`${row.area} ha - large land parcel, typically more survey/title disputes`);
    factorCodes.push({ code: 'large_area', params: { area: row.area } });
  }

  const purposeFactor = PURPOSE_DELAY_FACTOR[row.purpose] || 0;
  if (purposeFactor > 0) {
    score += purposeFactor;
    factors.push(`${row.purpose} projects historically involve more clearances/consultation`);
    factorCodes.push({ code: 'purpose_slow', params: { purpose: row.purpose } });
  } else if (purposeFactor < 0) {
    score += purposeFactor;
    factors.push(`${row.purpose} projects are typically linear and faster-moving`);
    factorCodes.push({ code: 'purpose_fast', params: { purpose: row.purpose } });
  }

  score = Math.max(0, Math.min(100, score));
  const level = score >= 65 ? 'High' : score >= 35 ? 'Medium' : 'Low';
  if (!factors.length) {
    factors.push('On track - no elevated risk factors detected');
    factorCodes.push({ code: 'on_track', params: {} });
  }
  return { score, level, factors, factorCodes };
}

// Aggregates the full proposal set into the executive-summary shape used by
// GET /api/reports/summary and the printable MIS report screen: national
// totals plus state-wise, purpose-wise, and stage-wise breakdowns.
function buildSummary() {
  const all = getAll();
  const byState = {};
  const byPurpose = {};
  const byStage = STAGES_SERVER.map(() => 0);
  let totalArea = 0, totalFamilies = 0, totalComp = 0, atRiskCount = 0;
  for (const p of all) {
    byState[p.state] = (byState[p.state] || 0) + 1;
    byPurpose[p.purpose] = (byPurpose[p.purpose] || 0) + 1;
    byStage[p.stage]++;
    totalArea += p.area;
    totalFamilies += p.families;
    totalComp += p.comp;
    if (p.at_risk) atRiskCount++;
  }
  return {
    generated_at: new Date().toISOString(),
    total_proposals: all.length,
    total_area_hectares: Math.round(totalArea * 100) / 100,
    total_families_affected: totalFamilies,
    total_compensation_cr: Math.round(totalComp * 100) / 100,
    at_risk_count: atRiskCount,
    by_state: Object.entries(byState).map(([state, count]) => ({ state, count })).sort((a, b) => b.count - a.count),
    by_purpose: Object.entries(byPurpose).map(([purpose, count]) => ({ purpose, count })).sort((a, b) => b.count - a.count),
    by_stage: STAGES_SERVER.map((name, i) => ({ stage: name, count: byStage[i] })),
  };
}

/* ---------------------------------------------------------------
   VALIDATION
--------------------------------------------------------------- */
function validateProposal(body) {
  const errors = [];
  const requiredStrings = ['title', 'purpose', 'state', 'district'];
  for (const f of requiredStrings) {
    if (!body[f] || typeof body[f] !== 'string' || !body[f].trim()) {
      errors.push(`${f} is required`);
    }
  }
  if (body.area === undefined || body.area === null || body.area === '' || isNaN(Number(body.area)) || Number(body.area) <= 0) {
    errors.push('area must be a positive number');
  }
  if (body.lat === undefined || body.lng === undefined || isNaN(Number(body.lat)) || isNaN(Number(body.lng))) {
    errors.push('a map location (lat/lng) is required');
  }
  if (body.families !== undefined && body.families !== '' && isNaN(Number(body.families))) {
    errors.push('families must be a number');
  }
  if (body.comp !== undefined && body.comp !== '' && isNaN(Number(body.comp))) {
    errors.push('compensation must be a number');
  }
  return errors;
}

/* ---------------------------------------------------------------
   HTTP HELPERS
--------------------------------------------------------------- */
function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

// Builds a CSV string (CRLF line endings, RFC 4180-style quoting) from an
// array of row objects and a [{key, label}] column spec, for the MIS
// export endpoints. No external CSV library - this is a small, well-known
// format and keeping it dependency-free matches the rest of this file.
// Small server-side i18n subset, just for CSV export headers/values -
// mirrors the client's I18N dictionary keys (stage.*, purpose.*, csv.*)
// exactly, so a downloaded report matches whatever language the user had
// selected when they clicked "Download CSV".
const CSV_I18N = {
  en: {
    "stage.0": "Proposal Submitted",
    "stage.1": "District/State Review",
    "stage.2": "Central Approval",
    "stage.3": "GIS Geo-Tagging",
    "stage.4": "Compensation & R&R",
    "stage.5": "Possession",
    "purpose.Highway": "Highway",
    "purpose.Railway": "Railway",
    "purpose.Irrigation": "Irrigation",
    "purpose.Industrial Corridor": "Industrial Corridor",
    "purpose.Renewable Energy": "Renewable Energy",
    "purpose.Urban Development": "Urban Development",
    "csv.id": "ID",
    "csv.title": "Title",
    "csv.purpose": "Purpose",
    "csv.state": "State",
    "csv.district": "District",
    "csv.area": "Area (ha)",
    "csv.families": "Families Affected",
    "csv.comp": "Compensation (Cr)",
    "csv.stage": "Current Stage",
    "csv.submitted": "Submitted",
    "csv.daysInStage": "Days in Stage",
    "csv.atRisk": "At Risk",
    "csv.yes": "Yes",
    "csv.no": "No",
  },
  hi: {
    "stage.0": "\u092a\u094d\u0930\u0938\u094d\u0924\u093e\u0935 \u092a\u094d\u0930\u0938\u094d\u0924\u0941\u0924",
    "stage.1": "\u091c\u093c\u093f\u0932\u093e/\u0930\u093e\u091c\u094d\u092f \u0938\u092e\u0940\u0915\u094d\u0937\u093e",
    "stage.2": "\u0915\u0947\u0902\u0926\u094d\u0930\u0940\u092f \u0938\u094d\u0935\u0940\u0915\u0943\u0924\u093f",
    "stage.3": "GIS \u092d\u0942-\u091f\u0948\u0917\u093f\u0902\u0917",
    "stage.4": "\u092e\u0941\u0906\u0935\u091c\u093c\u093e \u0914\u0930 \u092a\u0941\u0928\u0930\u094d\u0935\u093e\u0938",
    "stage.5": "\u0915\u092c\u094d\u091c\u093c\u093e",
    "purpose.Highway": "\u0930\u093e\u091c\u092e\u093e\u0930\u094d\u0917",
    "purpose.Railway": "\u0930\u0947\u0932\u0935\u0947",
    "purpose.Irrigation": "\u0938\u093f\u0902\u091a\u093e\u0908",
    "purpose.Industrial Corridor": "\u0914\u0926\u094d\u092f\u094b\u0917\u093f\u0915 \u0917\u0932\u093f\u092f\u093e\u0930\u093e",
    "purpose.Renewable Energy": "\u0905\u0915\u094d\u0937\u092f \u090a\u0930\u094d\u091c\u093e",
    "purpose.Urban Development": "\u0936\u0939\u0930\u0940 \u0935\u093f\u0915\u093e\u0938",
    "csv.id": "\u0906\u0908\u0921\u0940",
    "csv.title": "\u0936\u0940\u0930\u094d\u0937\u0915",
    "csv.purpose": "\u0909\u0926\u094d\u0926\u0947\u0936\u094d\u092f",
    "csv.state": "\u0930\u093e\u091c\u094d\u092f",
    "csv.district": "\u091c\u093c\u093f\u0932\u093e",
    "csv.area": "\u0915\u094d\u0937\u0947\u0924\u094d\u0930 (\u0939\u0947\u0915\u094d\u091f\u0947\u092f\u0930)",
    "csv.families": "\u092a\u094d\u0930\u092d\u093e\u0935\u093f\u0924 \u092a\u0930\u093f\u0935\u093e\u0930",
    "csv.comp": "\u092e\u0941\u0906\u0935\u091c\u093c\u093e (\u0915\u0930\u094b\u0921\u093c)",
    "csv.stage": "\u0935\u0930\u094d\u0924\u092e\u093e\u0928 \u091a\u0930\u0923",
    "csv.submitted": "\u092a\u094d\u0930\u0938\u094d\u0924\u0941\u0924 \u0924\u093f\u0925\u093f",
    "csv.daysInStage": "\u091a\u0930\u0923 \u092e\u0947\u0902 \u0926\u093f\u0928",
    "csv.atRisk": "\u091c\u094b\u0916\u093f\u092e \u092e\u0947\u0902",
    "csv.yes": "\u0939\u093e\u0902",
    "csv.no": "\u0928\u0939\u0940\u0902",
  },
  pa: {
    "stage.0": "\u0a2a\u0a4d\u0a30\u0a38\u0a24\u0a3e\u0a35 \u0a2a\u0a47\u0a38\u0a3c \u0a15\u0a40\u0a24\u0a3e",
    "stage.1": "\u0a1c\u0a3c\u0a3f\u0a32\u0a4d\u0a39\u0a3e/\u0a30\u0a3e\u0a1c \u0a38\u0a2e\u0a40\u0a16\u0a3f\u0a06",
    "stage.2": "\u0a15\u0a47\u0a02\u0a26\u0a30\u0a40 \u0a2e\u0a28\u0a1c\u0a3c\u0a42\u0a30\u0a40",
    "stage.3": "GIS \u0a2d\u0a42-\u0a1f\u0a48\u0a17\u0a3f\u0a70\u0a17",
    "stage.4": "\u0a2e\u0a41\u0a06\u0a35\u0a1c\u0a3c\u0a3e \u0a05\u0a24\u0a47 \u0a2e\u0a41\u0a5c-\u0a35\u0a38\u0a47\u0a2c\u0a3e",
    "stage.5": "\u0a15\u0a2c\u0a1c\u0a3c\u0a3e",
    "purpose.Highway": "\u0a39\u0a3e\u0a08\u0a35\u0a47",
    "purpose.Railway": "\u0a30\u0a47\u0a32\u0a35\u0a47",
    "purpose.Irrigation": "\u0a38\u0a3f\u0a70\u0a1a\u0a3e\u0a08",
    "purpose.Industrial Corridor": "\u0a09\u0a26\u0a2f\u0a4b\u0a17\u0a3f\u0a15 \u0a17\u0a32\u0a3f\u0a06\u0a30\u0a3e",
    "purpose.Renewable Energy": "\u0a28\u0a35\u0a3f\u0a06\u0a09\u0a23\u0a2f\u0a4b\u0a17 \u0a0a\u0a30\u0a1c\u0a3e",
    "purpose.Urban Development": "\u0a38\u0a3c\u0a39\u0a3f\u0a30\u0a40 \u0a35\u0a3f\u0a15\u0a3e\u0a38",
    "csv.id": "\u0a06\u0a08\u0a21\u0a40",
    "csv.title": "\u0a38\u0a3f\u0a30\u0a32\u0a47\u0a16",
    "csv.purpose": "\u0a2e\u0a15\u0a38\u0a26",
    "csv.state": "\u0a30\u0a3e\u0a1c",
    "csv.district": "\u0a1c\u0a3c\u0a3f\u0a32\u0a4d\u0a39\u0a3e",
    "csv.area": "\u0a30\u0a15\u0a2c\u0a3e (\u0a39\u0a48\u0a15\u0a1f\u0a47\u0a05\u0a30)",
    "csv.families": "\u0a2a\u0a4d\u0a30\u0a2d\u0a3e\u0a35\u0a3f\u0a24 \u0a2a\u0a30\u0a3f\u0a35\u0a3e\u0a30",
    "csv.comp": "\u0a2e\u0a41\u0a06\u0a35\u0a1c\u0a3c\u0a3e (\u0a15\u0a30\u0a4b\u0a5c)",
    "csv.stage": "\u0a2e\u0a4c\u0a1c\u0a42\u0a26\u0a3e \u0a2a\u0a5c\u0a3e\u0a05",
    "csv.submitted": "\u0a2a\u0a47\u0a38\u0a3c \u0a15\u0a40\u0a24\u0a3e",
    "csv.daysInStage": "\u0a2a\u0a5c\u0a3e\u0a05 \u0a35\u0a3f\u0a71\u0a1a \u0a26\u0a3f\u0a28",
    "csv.atRisk": "\u0a1c\u0a4b\u0a16\u0a2e \u0a35\u0a3f\u0a71\u0a1a",
    "csv.yes": "\u0a39\u0a3e\u0a02",
    "csv.no": "\u0a28\u0a39\u0a40\u0a02",
  },
};

function csvT(lang, key){
  return (CSV_I18N[lang] && CSV_I18N[lang][key]) || CSV_I18N.en[key] || key;
}

function toCsv(rows, columns) {
  const escape = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map(c => escape(c.label)).join(',');
  const lines = rows.map(row => columns.map(c => escape(row[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

function sendCsv(res, filename, csv) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': Buffer.byteLength(csv),
  });
  res.end(csv);
}

// Parses the query string of the current request into a plain object,
// e.g. query(req).state, query(req).all.
function query(req) {
  const qIndex = req.url.indexOf('?');
  if (qIndex === -1) return {};
  const params = new URLSearchParams(req.url.slice(qIndex + 1));
  return Object.fromEntries(params.entries());
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) { // 1MB guard
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (e) { reject(new Error('Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function serveStatic(req, res) {
  let reqPath = decodeURIComponent(req.url.split('?')[0]);
  if (reqPath === '/') reqPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC_DIR, reqPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

/* ---------------------------------------------------------------
   ROUTES
--------------------------------------------------------------- */
const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];

  try {
    // POST /api/auth/register -> create a real, persistent account in the
    // existing `users` table (self-service sign-up, in addition to the
    // pre-seeded demo accounts). New accounts get the read-only `citizen`
    // role - the same permission level as the Central Ministry account -
    // so self-registration can never grant proposal-creation/advance
    // rights. That is enforced below and, separately, server-side on every
    // write endpoint (`role !== 'district'` checks), not just by omission
    // here. The account is created immediately but stays unverified
    // (email_verified=0) until the emailed link is clicked - see
    // POST /api/auth/login for the block, and GET /api/auth/verify below.
    if (url === '/api/auth/register' && req.method === 'POST') {
      const retryAfter = checkAuthRateLimit(req, 'register');
      if (retryAfter) {
        res.setHeader('Retry-After', String(retryAfter));
        return send(res, 429, { error: 'Too many registration attempts. Please try again later.' });
      }
      const body = await readJsonBody(req).catch(() => ({}));
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const username = typeof body.username === 'string' ? body.username.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const confirmPassword = typeof body.confirmPassword === 'string' ? body.confirmPassword : '';

      const errors = [];
      if (!name) errors.push('Full name is required');
      else if (name.length > 100) errors.push('Full name must be 100 characters or fewer');

      if (!email) errors.push('Email is required');
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push('Enter a valid email address');
      else if (email.length > 200) errors.push('Email must be 200 characters or fewer');

      if (!phone) errors.push('Phone number is required');
      else if (!/^[0-9+\-\s()]{7,20}$/.test(phone)) errors.push('Enter a valid phone number');

      if (!username) errors.push('Username is required');
      else if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) errors.push('Username must be 3-32 characters and contain only letters, numbers, and underscores');

      if (!password) errors.push('Password is required');
      else if (password.length < 8) errors.push('Password must be at least 8 characters long');
      else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) errors.push('Password must contain at least one letter and one number');

      if (!confirmPassword) errors.push('Please confirm your password');
      else if (password && password !== confirmPassword) errors.push('Password and confirm password do not match');

      if (errors.length) return send(res, 400, { error: errors.join('; ') });

      // Fast, friendly uniqueness checks up front (case-insensitive for
      // username, so "Kanishka"/"kanishka" can't both register). The
      // UNIQUE constraints on users.username and the email partial index
      // are still the real guard against a race between two simultaneous
      // registrations - see the try/catch around the INSERT below.
      const existingUsername = db.prepare('SELECT id FROM users WHERE username = ? COLLATE NOCASE').get(username);
      if (existingUsername) return send(res, 409, { error: 'That username is already taken. Please choose another.' });
      const existingEmail = db.prepare('SELECT id, auth_provider FROM users WHERE email = ?').get(email);
      if (existingEmail) {
        return send(res, 409, {
          error: existingEmail.auth_provider !== 'local'
            ? 'That email is already linked to a Google sign-in. Use "Continue with Google" instead.'
            : 'That email is already registered. Try logging in instead.',
        });
      }

      const id = 'u_' + crypto.randomBytes(12).toString('hex');
      const newUser = makeUser({ id, username, password, role: 'citizen', name });
      const verificationToken = crypto.randomBytes(24).toString('hex');
      const verificationExpires = Date.now() + 24 * 60 * 60 * 1000; // 24h
      try {
        db.prepare(`
          INSERT INTO users (id, username, password_hash, salt, role, name, email, phone, email_verified, verification_token, verification_expires, auth_provider)
          VALUES (?,?,?,?,?,?,?,?,0,?,?,'local')
        `).run(newUser.id, newUser.username, newUser.passwordHash, newUser.salt, newUser.role, newUser.name, email, phone, verificationToken, verificationExpires);
      } catch (err) {
        return send(res, 409, { error: 'That username or email is already registered.' });
      }

      logStmt.run(new Date().toISOString(), newUser.id, newUser.username, newUser.role, 'register', '', 'Account created via self-service sign-up', JSON.stringify({ username: newUser.username }));

      const mailResult = await sendVerificationEmail({ name, email }, verificationToken);
      // Never return password/hash - only the safe public fields, same
      // shape the login endpoint returns, plus verification status so the
      // frontend knows whether to show "check your email" or the demo-mode
      // link directly (mailResult.link is only set when nothing was sent).
      return send(res, 201, {
        id: newUser.id, username: newUser.username, role: newUser.role, name: newUser.name, email,
        verificationSent: mailResult.sent, verificationLink: mailResult.link,
      });
    }

    // GET /api/auth/verify?token=... -> clicked from the verification
    // email (or the demo-mode link shown in the UI when SMTP isn't
    // configured). Redirects back into the app with a query flag so the
    // frontend can show a success/error toast - this is a link a person
    // clicks from their inbox, not an API call the SPA makes directly.
    if (url === '/api/auth/verify' && req.method === 'GET') {
      const token = query(req).token || '';
      const user = token ? db.prepare('SELECT * FROM users WHERE verification_token = ?').get(token) : null;
      if (!user || (user.verification_expires && Date.now() > user.verification_expires)) {
        res.writeHead(302, { Location: '/?verified=0' });
        return res.end();
      }
      db.prepare('UPDATE users SET email_verified = 1, verification_token = NULL, verification_expires = NULL WHERE id = ?').run(user.id);
      res.writeHead(302, { Location: '/?verified=1' });
      return res.end();
    }

    // POST /api/auth/resend-verification -> issues a fresh token for an
    // unverified account and re-sends (or re-returns, in demo mode) the
    // link. Accepts either the account's username or email.
    if (url === '/api/auth/resend-verification' && req.method === 'POST') {
      const body = await readJsonBody(req).catch(() => ({}));
      const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
      if (!identifier) return send(res, 400, { error: 'Enter your username or email.' });
      const user = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE OR email = ?').get(identifier, identifier.toLowerCase());
      // Same response whether or not the account exists / is already
      // verified, so this can't be used to probe which emails are
      // registered.
      if (!user || user.email_verified || !user.email) {
        return send(res, 200, { ok: true });
      }
      const verificationToken = crypto.randomBytes(24).toString('hex');
      const verificationExpires = Date.now() + 24 * 60 * 60 * 1000;
      db.prepare('UPDATE users SET verification_token = ?, verification_expires = ? WHERE id = ?').run(verificationToken, verificationExpires, user.id);
      const mailResult = await sendVerificationEmail({ name: user.name, email: user.email }, verificationToken);
      return send(res, 200, { ok: true, verificationSent: mailResult.sent, verificationLink: mailResult.link });
    }

    // POST /api/auth/login -> start a server-side session
    if (url === '/api/auth/login' && req.method === 'POST') {
      const retryAfter = checkAuthRateLimit(req, 'login');
      if (retryAfter) {
        res.setHeader('Retry-After', String(retryAfter));
        return send(res, 429, { error: 'Too many login attempts. Please try again later.' });
      }
      const body = await readJsonBody(req).catch(() => ({}));
      const username = (body.username || '').trim();
      const password = (body.password || '').trim();
      const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
      if (!user || hashPassword(password, user.salt) !== user.password_hash) {
        return send(res, 401, { error: 'Invalid username or password' });
      }
      if (!user.email_verified) {
        return send(res, 403, { error: 'Please verify your email before logging in. Check your inbox, or request a new verification link.', unverified: true });
      }
      const sessionId = createSession(user.id);
      res.setHeader('Set-Cookie', `bhoomisetu_session=${sessionId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}`);
      return send(res, 200, { id: user.id, username: user.username, role: user.role, name: user.name });
    }

    // GET /api/auth/google?intent=login|register -> redirects to Google's
    // OAuth consent screen. `intent` controls what the callback does with
    // an unrecognized Google account: 'login' (the default, used by the
    // login screen's button) never creates an account - if no existing
    // account matches, the person is sent back to sign up instead.
    // 'register' (the register screen's button) creates one if needed.
    // A random nonce is set as a short-lived HttpOnly cookie and echoed
    // back by Google inside `state` (CSRF protection); `intent` rides
    // along in that same state string so the callback knows which mode
    // to use without needing its own separate cookie.
    if (url === '/api/auth/google' && req.method === 'GET') {
      if (!GOOGLE_OAUTH_CONFIGURED) {
        return send(res, 503, { error: 'Google sign-in is not configured on this server. See README.md for setup steps.' });
      }
      const intent = query(req).intent === 'register' ? 'register' : 'login';
      const nonce = crypto.randomBytes(16).toString('hex');
      res.setHeader('Set-Cookie', `bhoomisetu_oauth_state=${nonce}; HttpOnly; Path=/; SameSite=Lax; Max-Age=600`);
      const params = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        redirect_uri: GOOGLE_REDIRECT_URI,
        response_type: 'code',
        scope: 'openid email profile',
        access_type: 'online',
        prompt: 'select_account',
        state: `${nonce}.${intent}`,
      });
      res.writeHead(302, { Location: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
      return res.end();
    }

    // GET /api/auth/google/callback -> Google redirects here after the
    // person approves (or denies) access. Exchanges the one-time `code`
    // for tokens, fetches the person's Google profile, then either links
    // it to an existing account or (register intent only) creates one -
    // see findGoogleUserForLogin / findOrCreateGoogleUser - and starts a
    // normal session; from here on a Google-signed-in user is
    // indistinguishable from a password one.
    if (url === '/api/auth/google/callback' && req.method === 'GET') {
      const q = query(req);
      const cookieState = parseCookies(req).bhoomisetu_oauth_state;
      res.setHeader('Set-Cookie', 'bhoomisetu_oauth_state=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');

      const [returnedNonce, intent] = (q.state || '').split('.');
      if (!GOOGLE_OAUTH_CONFIGURED || !q.code || !returnedNonce || returnedNonce !== cookieState) {
        res.writeHead(302, { Location: '/?googleError=1' });
        return res.end();
      }
      try {
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code: q.code,
            client_id: GOOGLE_CLIENT_ID,
            client_secret: GOOGLE_CLIENT_SECRET,
            redirect_uri: GOOGLE_REDIRECT_URI,
            grant_type: 'authorization_code',
          }),
        });
        const tokens = await tokenRes.json();
        if (!tokenRes.ok || !tokens.access_token) throw new Error('Token exchange failed');

        const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        const profile = await profileRes.json();
        if (!profileRes.ok || !profile.email) throw new Error('Could not fetch Google profile');
        if (!profile.email_verified) throw new Error('Google email is not verified');

        const googleId = profile.sub;
        const email = profile.email.toLowerCase();
        const user = intent === 'register'
          ? findOrCreateGoogleUser({ googleId, email, name: profile.name || email.split('@')[0] })
          : findGoogleUserForLogin({ googleId, email });

        if (!user) {
          // Login intent, no matching account: don't create one - send
          // the person to sign up instead, with a clear reason the
          // frontend can show ("You don't have an account yet").
          res.writeHead(302, { Location: '/?googleError=noaccount' });
          return res.end();
        }

        const sessionId = createSession(user.id);
        res.setHeader('Set-Cookie', [
          'bhoomisetu_oauth_state=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0',
          `bhoomisetu_session=${sessionId}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}`,
        ]);
        res.writeHead(302, { Location: '/' });
        return res.end();
      } catch (err) {
        console.error('Google sign-in failed:', err.message);
        res.writeHead(302, { Location: '/?googleError=1' });
        return res.end();
      }
    }

    // POST /api/auth/logout -> end the current session
    if (url === '/api/auth/logout' && req.method === 'POST') {
      const sessionId = parseCookies(req).bhoomisetu_session;
      if (sessionId) sessionDelete.run(sessionId);
      res.setHeader('Set-Cookie', 'bhoomisetu_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
      return send(res, 200, { ok: true });
    }

    // GET /api/auth/me -> return the verified session user
    if (url === '/api/auth/me' && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Not logged in' });
      return send(res, 200, user);
    }

    // GET /api/proposals  -> list all
    if (url === '/api/proposals' && req.method === 'GET') {
      return send(res, 200, getAll());
    }

    // GET /api/alerts -> at-risk cases only, for the dashboard alert banner.
    // Rule-based "predictive" signal: cases that have sat in their current
    // stage longer than STAGE_RISK_DAYS for that stage. No login required,
    // same as /api/proposals, since this is aggregate/public-safe info.
    if (url === '/api/alerts' && req.method === 'GET') {
      const atRisk = getAll().filter(p => p.at_risk);
      return send(res, 200, { count: atRisk.length, proposals: atRisk });
    }

    // GET /api/proposals/export -> MIS export as CSV, honoring the same
    // state/purpose/stage filters as the Proposals table, so "Download CSV"
    // exports exactly the filtered view the user is looking at. Same public
    // exposure level as GET /api/proposals (no new fields, no new access).
    // Optional ?lang=en|hi|pa translates headers, stage names, purpose
    // names, and the At-Risk Yes/No column to match the UI's current
    // language; row data (title, district, state, numbers) is never
    // translated, same as any localized export.
    if (url === '/api/proposals/export' && req.method === 'GET') {
      const q = query(req);
      const lang = CSV_I18N[q.lang] ? q.lang : 'en';
      let rows = getAll();
      if (q.state) rows = rows.filter(p => p.state === q.state);
      if (q.purpose) rows = rows.filter(p => p.purpose === q.purpose);
      if (q.stage !== undefined && q.stage !== '') rows = rows.filter(p => p.stage === Number(q.stage));
      const withStageLabel = rows.map(p => ({
        ...p,
        stage_label: csvT(lang, 'stage.' + p.stage),
        purpose_label: csvT(lang, 'purpose.' + p.purpose) !== ('purpose.' + p.purpose) ? csvT(lang, 'purpose.' + p.purpose) : p.purpose,
        at_risk_label: p.at_risk ? csvT(lang, 'csv.yes') : csvT(lang, 'csv.no'),
      }));
      const csv = toCsv(withStageLabel, [
        { key: 'id', label: csvT(lang, 'csv.id') }, { key: 'title', label: csvT(lang, 'csv.title') }, { key: 'purpose_label', label: csvT(lang, 'csv.purpose') },
        { key: 'state', label: csvT(lang, 'csv.state') }, { key: 'district', label: csvT(lang, 'csv.district') }, { key: 'area', label: csvT(lang, 'csv.area') },
        { key: 'families', label: csvT(lang, 'csv.families') }, { key: 'comp', label: csvT(lang, 'csv.comp') },
        { key: 'stage_label', label: csvT(lang, 'csv.stage') }, { key: 'date', label: csvT(lang, 'csv.submitted') },
        { key: 'days_in_stage', label: csvT(lang, 'csv.daysInStage') }, { key: 'at_risk_label', label: csvT(lang, 'csv.atRisk') },
      ]);
      return sendCsv(res, `bhoomisetu-proposals-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    }

    // GET /api/reports/summary -> national MIS/executive summary (JSON),
    // powering the printable Reports screen. Requires login, same as the
    // audit log, since it's a decision-maker view rather than public data.
    if (url === '/api/reports/summary' && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      return send(res, 200, buildSummary());
    }

    // GET /api/notifications -> the current user's notifications: anything
    // addressed to their user id, or broadcast to their role, or broadcast
    // to everyone. Pass ?unread=1 to get only unread ones (used for the
    // sidebar bell's badge count).
    if (url === '/api/notifications' && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      return send(res, 200, getNotificationsForUser(user, { unreadOnly: query(req).unread === '1' }));
    }

    // POST /api/notifications/read-all -> mark every currently-visible
    // notification read for this user. Checked before the single-id route
    // below since it doesn't match that route's \d+ pattern anyway, but
    // being explicit keeps the ordering obvious.
    if (url === '/api/notifications/read-all' && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      const now = new Date().toISOString();
      for (const n of getNotificationsForUser(user, { unreadOnly: true })) {
        notifReadUpsert.run(n.id, user.id, now);
      }
      return send(res, 200, { ok: true });
    }

    // POST /api/notifications/:id/read -> mark one notification read
    const notifReadMatch = url.match(/^\/api\/notifications\/(\d+)\/read$/);
    if (notifReadMatch && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      notifReadUpsert.run(Number(notifReadMatch[1]), user.id, new Date().toISOString());
      return send(res, 200, { ok: true });
    }

    // GET /api/audit -> authenticated activity history
    if (url === '/api/audit' && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      const auditRows = db.prepare('SELECT * FROM audit_log ORDER BY timestamp DESC LIMIT 200').all();
      return send(res, 200, auditRows.map(r => {
        let params = null;
        try { params = r.params ? JSON.parse(r.params) : null; } catch { params = null; }
        return { ...r, params };
      }));
    }

    // POST /api/proposals -> create
    if (url === '/api/proposals' && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      if (user.role !== 'district') {
        return send(res, 403, { error: 'Only a District Officer can submit a new proposal.' });
      }
      const body = await readJsonBody(req);
      const errors = validateProposal(body);
      if (errors.length) return send(res, 400, { error: errors.join('; ') });

      const p = {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        title: body.title.trim(),
        purpose: body.purpose.trim(),
        state: body.state.trim(),
        district: body.district.trim(),
        area: Number(body.area) || 0,
        families: Number(body.families) || 0,
        comp: Number(body.comp) || 0,
        lat: Number(body.lat),
        lng: Number(body.lng),
        stage: 0,
        date: new Date().toISOString().slice(0, 10),
        acquisition_type: ACQUISITION_TYPES.includes(body.acquisitionType) ? body.acquisitionType : 'Government',
      };
      insertStmt.run(p.id, p.title, p.purpose, p.state, p.district, p.area, p.families, p.comp, p.lat, p.lng, p.stage, p.date, p.date, p.acquisition_type, 0, 'Not Started');
      logAction(user, 'create', p.id, `Submitted proposal "${p.title}"`, { title: p.title });
      notify({ audienceRole: 'ministry', proposalId: p.id, kind: 'proposal_created', message: `New proposal submitted: "${p.title}" (${p.district}, ${p.state}).`, params: { title: p.title, district: p.district, state: p.state } });
      return send(res, 201, p);
    }

    // GET /api/proposals/:id/documents -> list documents for a proposal.
    // By default returns only the current version of each document; pass
    // ?all=1 to get every version (current + superseded) for version-history
    // views.
    const documentsMatch = url.match(/^\/api\/proposals\/([^/]+)\/documents$/);
    if (documentsMatch && req.method === 'GET') {
      if (!getCurrentUser(req)) return send(res, 401, { error: 'Please log in to continue.' });
      if (!getOne(documentsMatch[1])) return send(res, 404, { error: 'Proposal not found' });
      const includeAll = query(req).all === '1';
      const cols = 'id, proposal_id, original_name, mime_type, size, uploaded_by, uploaded_at, version, is_current';
      const sql = includeAll
        ? `SELECT ${cols} FROM documents WHERE proposal_id = ? ORDER BY original_name ASC, version DESC`
        : `SELECT ${cols} FROM documents WHERE proposal_id = ? AND is_current = 1 ORDER BY uploaded_at DESC`;
      return send(res, 200, db.prepare(sql).all(documentsMatch[1]));
    }

    // POST /api/proposals/:id/documents -> upload survey or compensation documents
    if (documentsMatch && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      const proposalId = documentsMatch[1];
      if (!getOne(proposalId)) return send(res, 404, { error: 'Proposal not found' });
      const contentType = req.headers['content-type'] || '';
      if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
        return send(res, 400, { error: 'Upload must use multipart/form-data' });
      }
      const body = await readRawBody(req, MAX_UPLOAD_BODY);
      let parts;
      try {
        parts = parseMultipart(body, contentType);
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
      const files = parts.filter(part => part.filename && part.name === 'documents');
      if (!files.length) return send(res, 400, { error: 'Select at least one document' });
      for (const file of files) {
        if (!ALLOWED_UPLOADS.has(file.mimeType)) return send(res, 400, { error: 'Only PDF, PNG, and JPG files are allowed' });
        if (!file.data.length || file.data.length > MAX_FILE_SIZE) return send(res, 400, { error: 'Each document must be between 1 byte and 10 MB' });
      }
      // Document version control: if a file with the same name has already
      // been uploaded to this proposal, the new upload becomes the next
      // version (version = previous + 1) and the previous row is marked
      // superseded (is_current = 0) rather than being overwritten or
      // deleted, so the full history stays downloadable.
      const findCurrent = db.prepare('SELECT id, version FROM documents WHERE proposal_id = ? AND original_name = ? AND is_current = 1');
      const supersede = db.prepare('UPDATE documents SET is_current = 0 WHERE id = ?');
      const insertDocument = db.prepare(`INSERT INTO documents (proposal_id, original_name, stored_name, mime_type, size, uploaded_by, uploaded_at, version, is_current) VALUES (?,?,?,?,?,?,?,?,1)`);
      const uploaded = [];
      for (const file of files) {
        const originalName = path.basename(file.filename).slice(0, 180) || 'document';
        const storedName = `${crypto.randomBytes(18).toString('hex')}${ALLOWED_UPLOADS.get(file.mimeType)}`;
        fs.writeFileSync(path.join(UPLOAD_DIR, storedName), file.data, { flag: 'wx' });
        const uploadedAt = new Date().toISOString();
        const existingCurrent = findCurrent.get(proposalId, originalName);
        const version = existingCurrent ? existingCurrent.version + 1 : 1;
        if (existingCurrent) supersede.run(existingCurrent.id);
        const result = insertDocument.run(proposalId, originalName, storedName, file.mimeType, file.data.length, user.username, uploadedAt, version);
        uploaded.push({ id: Number(result.lastInsertRowid), proposal_id: proposalId, original_name: originalName, mime_type: file.mimeType, size: file.data.length, uploaded_by: user.username, uploaded_at: uploadedAt, version, is_current: 1 });
      }
      const versionNote = uploaded.some(u => u.version > 1) ? ' (new version of an existing document)' : '';
      logAction(user, 'upload', proposalId, `Uploaded ${uploaded.length} document${uploaded.length === 1 ? '' : 's'}${versionNote}`, { count: uploaded.length, title: getOne(proposalId).title, versioned: uploaded.some(u => u.version > 1) });
      notify({ audienceRole: 'ministry', proposalId, kind: 'document_uploaded', message: `${uploaded.length} document${uploaded.length === 1 ? '' : 's'} uploaded for "${getOne(proposalId).title}".`, params: { count: uploaded.length, title: getOne(proposalId).title } });
      return send(res, 201, uploaded);
    }

    // GET /api/documents/:id/download -> download an authenticated document
    const downloadMatch = url.match(/^\/api\/documents\/(\d+)\/download$/);
    if (downloadMatch && req.method === 'GET') {
      if (!getCurrentUser(req)) return send(res, 401, { error: 'Please log in to continue.' });
      const document = db.prepare('SELECT * FROM documents WHERE id = ?').get(Number(downloadMatch[1]));
      if (!document) return send(res, 404, { error: 'Document not found' });
      const filePath = path.join(UPLOAD_DIR, document.stored_name);
      if (!fs.existsSync(filePath)) return send(res, 404, { error: 'Stored file not found' });
      res.writeHead(200, { 'Content-Type': document.mime_type, 'Content-Length': document.size, 'Content-Disposition': `attachment; filename="${document.original_name.replace(/"/g, '')}"` });
      return fs.createReadStream(filePath).pipe(res);
    }

    // GET /api/proposals/:id -> single
    const singleMatch = url.match(/^\/api\/proposals\/([^/]+)$/);
    if (singleMatch && req.method === 'GET') {
      const p = getOne(singleMatch[1]);
      if (!p) return send(res, 404, { error: 'Proposal not found' });
      return send(res, 200, p);
    }

    // POST /api/proposals/:id/advance -> move to next workflow stage
    const advanceMatch = url.match(/^\/api\/proposals\/([^/]+)\/advance$/);
    if (advanceMatch && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      if (user.role !== 'district') {
        return send(res, 403, { error: 'Only a District Officer can advance a case to its next stage.' });
      }
      const id = advanceMatch[1];
      const existing = getOne(id);
      if (!existing) return send(res, 404, { error: 'Proposal not found' });
      if (existing.stage >= STAGE_COUNT - 1) {
        return send(res, 400, { error: 'This case has already reached Possession.' });
      }
      // LARR Act Section 2(2): a PPP or private-company acquisition cannot
      // proceed past District/State Review without the statutory minimum
      // consent of affected families. Government acquisitions have no
      // consent requirement and are never blocked here.
      const threshold = CONSENT_THRESHOLD[existing.acquisition_type];
      if (existing.stage === 1 && threshold && existing.consent_percentage < threshold) {
        return send(res, 400, {
          error: `Cannot advance: ${existing.acquisition_type} acquisitions require ${threshold}% landowner consent under Section 2(2) of the LARR Act. Currently at ${existing.consent_percentage}%. Update the consent percentage once more landowners have consented.`,
        });
      }
      const updated = advanceOne(id);
      logAction(user, 'advance', id, `Advanced "${existing.title}" to ${STAGES_SERVER[updated.stage]}`, { title: existing.title, stageIndex: updated.stage });
      notify({ audienceRole: 'ministry', proposalId: id, kind: 'stage_advanced', message: `"${existing.title}" moved to ${STAGES_SERVER[updated.stage]}.`, params: { title: existing.title, stageIndex: updated.stage } });
      return send(res, 200, updated);
    }

    // PATCH /api/proposals/:id/compliance -> update LARR compliance fields
    // (acquisition type, consent %, SIA status). District Officer only -
    // this is case-management data, same permission level as advancing a
    // stage.
    const complianceMatch = url.match(/^\/api\/proposals\/([^/]+)\/compliance$/);
    if (complianceMatch && req.method === 'PATCH') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      if (user.role !== 'district') {
        return send(res, 403, { error: 'Only a District Officer can update compliance details.' });
      }
      const id = complianceMatch[1];
      const existing = getOne(id);
      if (!existing) return send(res, 404, { error: 'Proposal not found' });
      const body = await readJsonBody(req).catch(() => ({}));

      const acquisitionType = ACQUISITION_TYPES.includes(body.acquisitionType) ? body.acquisitionType : existing.acquisition_type;
      let consentPercentage = existing.consent_percentage;
      if (body.consentPercentage !== undefined) {
        const n = Number(body.consentPercentage);
        if (!Number.isFinite(n) || n < 0 || n > 100) return send(res, 400, { error: 'Consent percentage must be a number between 0 and 100.' });
        consentPercentage = n;
      }
      const siaStatus = SIA_STATUSES.includes(body.siaStatus) ? body.siaStatus : existing.sia_status;

      db.prepare('UPDATE proposals SET acquisition_type = ?, consent_percentage = ?, sia_status = ? WHERE id = ?')
        .run(acquisitionType, consentPercentage, siaStatus, id);
      logAction(user, 'compliance', id, `Updated LARR compliance for "${existing.title}" (${acquisitionType}, ${consentPercentage}% consent, SIA: ${siaStatus})`, {
        title: existing.title, acquisitionType, consentPercentage, siaStatus,
      });
      return send(res, 200, getOne(id));
    }

    // GET /api/proposals/:id/objections -> list objections filed against a
    // case, most recent first. Requires login (case-management view).
    // POST /api/proposals/:id/objections -> file a new objection. Open to
    // anyone, no login required - mirrors LARR Act Section 15, where any
    // affected person (not necessarily a platform account holder) can
    // object to a preliminary notification.
    const objectionsMatch = url.match(/^\/api\/proposals\/([^/]+)\/objections$/);
    if (objectionsMatch && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      const id = objectionsMatch[1];
      if (!getOne(id)) return send(res, 404, { error: 'Proposal not found' });
      return send(res, 200, db.prepare('SELECT * FROM objections WHERE proposal_id = ? ORDER BY filed_at DESC').all(id));
    }
    if (objectionsMatch && req.method === 'POST') {
      const id = objectionsMatch[1];
      const proposal = getOne(id);
      if (!proposal) return send(res, 404, { error: 'Proposal not found' });
      const body = await readJsonBody(req).catch(() => ({}));
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';

      const errors = [];
      if (!name) errors.push('Name is required');
      else if (name.length > 100) errors.push('Name must be 100 characters or fewer');
      if (!message) errors.push('Objection details are required');
      else if (message.length > 2000) errors.push('Objection details must be 2000 characters or fewer');
      if (contact.length > 100) errors.push('Contact must be 100 characters or fewer');
      if (errors.length) return send(res, 400, { error: errors.join('; ') });

      const filedAt = new Date().toISOString();
      const result = db.prepare('INSERT INTO objections (proposal_id, name, contact, message, filed_at, status) VALUES (?,?,?,?,?,?)')
        .run(id, name, contact || null, message, filedAt, 'Pending');
      notify({
        audienceRole: 'district', proposalId: id, kind: 'objection_filed',
        message: `New objection filed against "${proposal.title}" by ${name}.`,
        params: { title: proposal.title, name },
      });
      return send(res, 201, { id: Number(result.lastInsertRowid), proposal_id: id, name, contact: contact || null, message, filed_at: filedAt, status: 'Pending' });
    }

    // PATCH /api/objections/:id -> district or ministry marks an
    // objection Reviewed/Resolved and optionally adds a response.
    const objectionUpdateMatch = url.match(/^\/api\/objections\/(\d+)$/);
    if (objectionUpdateMatch && req.method === 'PATCH') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      if (user.role !== 'district' && user.role !== 'ministry') {
        return send(res, 403, { error: 'Only District or Ministry accounts can update an objection.' });
      }
      const objId = Number(objectionUpdateMatch[1]);
      const existing = db.prepare('SELECT * FROM objections WHERE id = ?').get(objId);
      if (!existing) return send(res, 404, { error: 'Objection not found' });
      const body = await readJsonBody(req).catch(() => ({}));
      const status = OBJECTION_STATUSES.includes(body.status) ? body.status : existing.status;
      const response = typeof body.response === 'string' ? body.response.trim().slice(0, 2000) : existing.officer_response;
      db.prepare('UPDATE objections SET status = ?, officer_response = ?, responded_at = ?, responded_by = ? WHERE id = ?')
        .run(status, response || null, new Date().toISOString(), user.username, objId);
      return send(res, 200, db.prepare('SELECT * FROM objections WHERE id = ?').get(objId));
    }

    // GET /api/precedents -> search/list the precedent library. ?search=
    // matches title/situation/resolution/tags (simple substring, no ML).
    // Requires login - this is an officer research tool, same access
    // level as the audit log.
    if (url === '/api/precedents' && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      const q = query(req);
      let rows = db.prepare('SELECT * FROM precedents ORDER BY created_at DESC').all();
      if (q.search) {
        const needle = q.search.toLowerCase();
        rows = rows.filter(p =>
          p.title.toLowerCase().includes(needle) ||
          p.situation.toLowerCase().includes(needle) ||
          p.resolution.toLowerCase().includes(needle) ||
          p.tags.toLowerCase().includes(needle)
        );
      }
      return send(res, 200, rows);
    }

    // POST /api/precedents -> add a new precedent to the library. District
    // or Ministry only (contributing institutional knowledge, not just
    // reading it).
    if (url === '/api/precedents' && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      if (user.role !== 'district' && user.role !== 'ministry') {
        return send(res, 403, { error: 'Only District or Ministry accounts can add to the precedent library.' });
      }
      const body = await readJsonBody(req).catch(() => ({}));
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const tags = typeof body.tags === 'string' ? body.tags.trim() : '';
      const situation = typeof body.situation === 'string' ? body.situation.trim() : '';
      const resolution = typeof body.resolution === 'string' ? body.resolution.trim() : '';

      const errors = [];
      if (!title) errors.push('Title is required');
      if (!tags) errors.push('At least one tag is required');
      if (!situation) errors.push('Situation is required');
      if (!resolution) errors.push('Resolution is required');
      if (errors.length) return send(res, 400, { error: errors.join('; ') });

      const now = new Date().toISOString();
      const result = db.prepare('INSERT INTO precedents (title, tags, situation, resolution, created_by, created_at) VALUES (?,?,?,?,?,?)')
        .run(title, tags, situation, resolution, user.username, now);
      logAction(user, 'precedent_add', '', `Added precedent to library: "${title}"`, { title });
      return send(res, 201, { id: Number(result.lastInsertRowid), title, tags, situation, resolution, created_by: user.username, created_at: now });
    }

    // GET /api/proposals/:id/precedents -> up to 3 precedents whose tags
    // overlap with this case's purpose and open objections (rule-based
    // keyword match, see findRelatedPrecedents - not a trained model).
    const relatedPrecedentsMatch = url.match(/^\/api\/proposals\/([^/]+)\/precedents$/);
    if (relatedPrecedentsMatch && req.method === 'GET') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      const id = relatedPrecedentsMatch[1];
      const proposal = getOne(id);
      if (!proposal) return send(res, 404, { error: 'Proposal not found' });
      const objections = db.prepare('SELECT message FROM objections WHERE proposal_id = ?').all(id);
      return send(res, 200, findRelatedPrecedents(proposal, objections));
    }

    // POST /api/reset -> restore seed data (destructive, so it requires login
    // like every other write endpoint - previously this was callable by
    // anyone, logged in or not, which meant any visitor could wipe the
    // database).
    if (url === '/api/reset' && req.method === 'POST') {
      const user = getCurrentUser(req);
      if (!user) return send(res, 401, { error: 'Please log in to continue.' });
      resetData();
      logAction(user, 'reset', '', 'Reset demo data to seed defaults');
      return send(res, 200, getAll());
    }

    // Static frontend
    if (req.method === 'GET' || req.method === 'HEAD') {
      return serveStatic(req, res);
    }

    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: 'Internal server error', detail: err.message });
  }
});

setInterval(() => {
  sessionPrune.run(Date.now());
}, 60 * 60 * 1000);
sessionPrune.run(Date.now());

// Automated at-risk alerts: re-scan every 15 minutes (and once at startup)
// for cases that have newly crossed their stage's risk threshold, and
// notify District Officers. See scanForRiskNotifications() for the
// idempotency logic that keeps this from re-notifying every scan.
setInterval(scanForRiskNotifications, 15 * 60 * 1000);
scanForRiskNotifications();

server.listen(PORT, () => {
  console.log(`BhoomiSetu backend running at http://localhost:${PORT}`);
  console.log(`SQLite database file: ${DB_PATH}`);
});
