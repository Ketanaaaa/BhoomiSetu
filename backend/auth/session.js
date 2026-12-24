/**
 * Server-side sessions stored in SQLite.
 */
const crypto = require('crypto');
const db = require('../database/connection');
const { parseCookies } = require('./cookies');
const { SESSION_TTL_MS } = require('../config');

const SESSION_COOKIE = 'bhoomisetu_session';
const OAUTH_STATE_COOKIE = 'bhoomisetu_oauth_state';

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

function getCurrentUser(req) {
  const session = getSession(parseCookies(req)[SESSION_COOKIE]);
  if (!session) return null;
  return db.prepare('SELECT id, username, role, name FROM users WHERE id = ?').get(session.user_id) || null;
}

function destroySession(sessionId) {
  sessionDelete.run(sessionId);
}

function pruneSessions() {
  sessionPrune.run(Date.now());
}

module.exports = { SESSION_COOKIE, OAUTH_STATE_COOKIE, createSession, getSession, getCurrentUser, destroySession, pruneSessions };
