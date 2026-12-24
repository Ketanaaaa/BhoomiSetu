/**
 * Startup seeding: demo proposals, precedents, demo users, optional admin from env.
 */
const crypto = require('crypto');
const db = require('./connection');
const { makeUser, hashPassword } = require('../auth/password');
const { PRECEDENT_SEED } = require('./seeds/precedents.seed');
const { buildSeed } = require('./seeds/proposals.seed');
const { insertAll } = require('../services/proposal.service');

function seedProposalsIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM proposals').get();
  if (row.c === 0) insertAll(buildSeed());
}

function seedPrecedentsIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS c FROM precedents').get();
  if (row.c > 0) return;
  const insert = db.prepare('INSERT INTO precedents (title, tags, situation, resolution, created_by, created_at) VALUES (?,?,?,?,?,?)');
  const now = new Date().toISOString();
  for (const p of PRECEDENT_SEED) insert.run(p.title, p.tags, p.situation, p.resolution, 'system', now);
}

function seedUsersIfEmpty() {
  const prod = require('../config').IS_PRODUCTION;
  const specs = [
    { id:'u1', username:'district_officer', role:'district', name:'District Officer, Jalandhar', env:'DEMO_DISTRICT_PASSWORD' },
    { id:'u2', username:'ministry_viewer', role:'ministry', name:'Central Ministry Desk', env:'DEMO_MINISTRY_PASSWORD' },
  ];
  for (const spec of specs) {
    const configured = process.env[spec.env];
    if (configured && (configured.length < 12 || configured === 'ChangeMe123!')) throw new Error(spec.env + ' must be at least 12 characters and not the old default.');
    const old = db.prepare('SELECT * FROM users WHERE id=?').get(spec.id);
    const password = configured || (prod ? crypto.randomBytes(32).toString('hex') : 'ChangeMe123!');
    if (!old) {
      if (db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(spec.username)) continue;
      const u = makeUser({ ...spec, password });
      db.prepare("INSERT INTO users (id,username,password_hash,salt,role,name,email_verified,auth_provider) VALUES (?,?,?,?,?,?,1,'local')")
        .run(u.id,u.username,u.passwordHash,u.salt,u.role,u.name);
    } else if (old.username === spec.username && old.role === spec.role &&
      ((configured && hashPassword(configured,old.salt) !== old.password_hash) ||
       (prod && hashPassword('ChangeMe123!',old.salt) === old.password_hash))) {
      const u = makeUser({ ...spec, password });
      db.prepare('UPDATE users SET password_hash=?,salt=? WHERE id=?').run(u.passwordHash,u.salt,u.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    }
    if (prod && !configured) console.warn(spec.env + ' not set; default public credentials are disabled.');
  }
}

// Optional admin account for government-data import (WORK 11). Created only
// when BOTH env vars are set - there is no default admin and no hardcoded
// password. An existing account with that username is left untouched (the
// password is never overwritten from the environment after first creation).
function seedAdminFromEnv() {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!username && !password) return;
  if (!username || password.length < 12) {
    console.warn('ADMIN_USERNAME / ADMIN_PASSWORD ignored: both are required and the password must be at least 12 characters.');
    return;
  }
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) return;
  const u = makeUser({ id: 'admin-' + crypto.randomUUID(), username, password, role: 'admin', name: 'Administrator' });
  db.prepare("INSERT INTO users (id, username, password_hash, salt, role, name, email_verified, auth_provider) VALUES (?,?,?,?,?,?,1,'local')")
    .run(u.id, u.username, u.passwordHash, u.salt, u.role, u.name);
  console.log(`Created admin account "${username}" from environment variables.`);
}

/** Idempotent: only fills empty tables. Called once at startup. */
function seedAll() {
  seedProposalsIfEmpty();
  seedPrecedentsIfEmpty();
  seedUsersIfEmpty();
  seedAdminFromEnv();
}

module.exports = { seedAll };
