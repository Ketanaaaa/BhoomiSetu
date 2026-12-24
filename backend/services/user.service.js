/**
 * Google account linking / creation.
 */
const crypto = require('crypto');
const db = require('../database/connection');
const { makeUser, hashPassword } = require('../auth/password');
const { logStmt } = require('./audit.service');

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
    // An unverified password account may have been created by someone else.
    // Never activate that password just because the email owner uses Google.
    if (!user.email_verified) {
      const salt = crypto.randomBytes(16).toString('hex');
      db.prepare("UPDATE users SET password_hash=?, salt=?, verification_token=NULL, verification_expires=NULL, auth_provider='google' WHERE id=?")
        .run(hashPassword(crypto.randomBytes(32).toString('hex'),salt),salt,user.id);
      user.auth_provider = 'google';
    }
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

module.exports = { linkGoogleToExistingUser, findOrCreateGoogleUser, findGoogleUserForLogin };
