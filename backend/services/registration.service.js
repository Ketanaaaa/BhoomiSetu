const crypto = require('node:crypto');
const db = require('../database/connection');
const { makeUser } = require('../auth/password');
const { sendOtp, emailConfigured } = require('./email.service');
const { logStmt } = require('./audit.service');

const TTL = 10 * 60 * 1000;
const COOLDOWN = 60 * 1000;
function digest(code, salt) {
  return crypto.scryptSync(code, salt, 32).toString('hex');
}
function reject(status, error) { return { status, data: { error } }; }
function conflictingUser(username, email) {
  // Old unverified local sign-ups can be reclaimed only by proving the email.
  return db.prepare('SELECT id FROM users WHERE (username = ? COLLATE NOCASE OR email = ? COLLATE NOCASE) AND NOT (email_verified = 0 AND role = \'citizen\' AND email = ? COLLATE NOCASE)').get(username, email, email);
}
async function begin(values, lang) {
  if (!emailConfigured) return reject(503, 'Email verification is unavailable. Please contact the administrator.');
  const { username, email } = values;
  if (conflictingUser(username, email)) return reject(409, 'That username or email is already registered.');
  const now = Date.now();
  db.prepare('DELETE FROM pending_registrations WHERE expires <= ?').run(now);
  if (db.prepare('SELECT 1 FROM pending_registrations WHERE email = ? AND sent_at > ?').get(email, now - COOLDOWN))
    return reject(429, 'Please wait 60 seconds before requesting another code.');
  const id = crypto.randomBytes(24).toString('hex');
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  const salt = crypto.randomBytes(16).toString('hex');
  const u = makeUser({ ...values, id: 'u_' + crypto.randomBytes(12).toString('hex'), role: 'citizen' });
  // Independent random challenge IDs prevent a third party from completing
  // another browser's registration merely by knowing their email address.
  db.prepare('INSERT INTO pending_registrations (challenge, user_id, username, name, email, phone, password_hash, salt, otp_hash, otp_salt, expires, sent_at, attempts, lang) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?)')
    .run(id, u.id, u.username, u.name, email, values.phone, u.passwordHash, u.salt, digest(code, salt), salt, now + TTL, now, lang);
  try { await sendOtp(email, code, lang); }
  catch (err) {
    db.prepare('DELETE FROM pending_registrations WHERE challenge = ?').run(id);
    console.error('OTP delivery failed:', err.message);
    return reject(503, 'Could not send verification code. Please try again later.');
  }
  return { status: 201, data: { challenge: id, username, expiresIn: TTL / 1000, resendAfter: COOLDOWN / 1000 } };
}
async function resend(challenge) {
  const p = db.prepare('SELECT * FROM pending_registrations WHERE challenge = ?').get(challenge);
  const now = Date.now();
  if (!p || p.expires <= now) return reject(400, 'Verification expired. Please start registration again.');
  if (p.sent_at > now - COOLDOWN) return reject(429, 'Please wait 60 seconds before requesting another code.');
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  const salt = crypto.randomBytes(16).toString('hex');
  db.prepare('UPDATE pending_registrations SET otp_hash=?, otp_salt=?, expires=?, sent_at=?, attempts=0 WHERE challenge=?')
    .run(digest(code, salt), salt, now+TTL, now, challenge);
  try { await sendOtp(p.email, code, p.lang); }
  catch (err) {
    // Restore prior challenge only if it is still current.
    db.prepare('UPDATE pending_registrations SET otp_hash=?,otp_salt=?,expires=?,sent_at=?,attempts=? WHERE challenge=? AND otp_salt=?')
      .run(p.otp_hash,p.otp_salt,p.expires,p.sent_at,p.attempts,challenge,salt);
    return reject(503, 'Could not send verification code. Please try again later.');
  }
  return { status: 200, data: { ok:true, expiresIn:TTL/1000, resendAfter:COOLDOWN/1000 } };
}
function complete(challenge, code) {
  const p = db.prepare('SELECT * FROM pending_registrations WHERE challenge = ?').get(challenge);
  if (!p || p.expires <= Date.now()) return reject(400, 'Verification expired. Please start registration again.');
  if (p.attempts >= 5) return reject(429, 'Too many incorrect codes. Request a new code.');
  if (!/^\d{6}$/.test(code) || !crypto.timingSafeEqual(Buffer.from(digest(code,p.otp_salt),'hex'), Buffer.from(p.otp_hash,'hex'))) {
    db.prepare('UPDATE pending_registrations SET attempts=attempts+1 WHERE challenge=?').run(challenge);
    return reject(400, 'Incorrect verification code.');
  }
  if (conflictingUser(p.username,p.email)) return reject(409, 'That username or email is already registered.');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare("DELETE FROM users WHERE email=? COLLATE NOCASE AND role='citizen' AND email_verified=0").run(p.email);
    db.prepare("INSERT INTO users (id,username,password_hash,salt,role,name,email,phone,email_verified,auth_provider) VALUES (?,?,?,?,'citizen',?,?,?,1,'local')")
      .run(p.user_id,p.username,p.password_hash,p.salt,p.name,p.email,p.phone);
    db.prepare('DELETE FROM pending_registrations WHERE email=? OR username=? COLLATE NOCASE').run(p.email,p.username);
    logStmt.run(new Date().toISOString(),p.user_id,p.username,'citizen','register','','Account created via email OTP',JSON.stringify({username:p.username}));
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
  return { status: 201, data: { username:p.username, verified:true } };
}
module.exports = { begin, resend, complete };
