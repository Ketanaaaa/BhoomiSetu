/**
 * Authentication: register, email verification, login, Google sign-in, logout, session.
 */
const crypto = require('crypto');
const db = require('../database/connection');
const { cookieString, parseCookies } = require('../auth/cookies');
const { hashPassword, makeUser } = require('../auth/password');
const { OAUTH_STATE_COOKIE, SESSION_COOKIE, createSession, destroySession } = require('../auth/session');
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_OAUTH_CONFIGURED, GOOGLE_REDIRECT_URI, SESSION_TTL_MS } = require('../config');
const { logStmt } = require('../services/audit.service');
const registration = require('../services/registration.service');
const { findGoogleUserForLogin, findOrCreateGoogleUser } = require('../services/user.service');
const { query, readJsonBody, send } = require('../utils/http');
const { validateRegistration } = require('../validators/auth.validator');

// Registration is pending until the correct emailed OTP is entered.
async function register(req, res) {
  const body = await readJsonBody(req).catch(() => ({}));
  const { errors, values } = validateRegistration(body || {});
  if (errors.length) return send(res, 400, { error: errors.join('; ') });
  const r = await registration.begin(values, body.lang === 'hi' ? 'hi' : 'en');
  return send(res, r.status, r.data);
}
async function verify(req, res) {
  const body = await readJsonBody(req).catch(() => ({}));
  const r = registration.complete(typeof body?.challenge === 'string' ? body.challenge : '', typeof body?.code === 'string' ? body.code : '');
  return send(res, r.status, r.data);
}
async function resendVerification(req, res) {
  const body = await readJsonBody(req).catch(() => ({}));
  const r = await registration.resend(typeof body?.challenge === 'string' ? body.challenge : '');
  return send(res, r.status, r.data);
}

// POST /api/auth/login -> start a server-side session
async function login(req, res) {
  const body = await readJsonBody(req).catch(() => ({}));
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const user = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username);
  if (!user || hashPassword(password, user.salt) !== user.password_hash) {
    return send(res, 401, { error: 'Invalid username or password' });
  }
  if (!user.email_verified) {
    return send(res, 403, { error: 'Please verify your email before logging in. Please register again to receive a verification code.', unverified: true });
  }
  const sessionId = createSession(user.id);
  res.setHeader('Set-Cookie', cookieString(SESSION_COOKIE, sessionId, SESSION_TTL_MS / 1000));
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
async function googleStart(req, res) {
  if (!GOOGLE_OAUTH_CONFIGURED) {
    return send(res, 503, { error: 'Google sign-in is not configured on this server. See README.md for setup steps.' });
  }
  const intent = query(req).intent === 'register' ? 'register' : 'login';
  const nonce = crypto.randomBytes(16).toString('hex');
  res.setHeader('Set-Cookie', cookieString(OAUTH_STATE_COOKIE, nonce, 600));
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
async function googleCallback(req, res) {
  const q = query(req);
  const cookieState = parseCookies(req).bhoomisetu_oauth_state;
  res.setHeader('Set-Cookie', cookieString(OAUTH_STATE_COOKIE, '', 0));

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
    if (!profileRes.ok || !profile.email || !profile.sub) throw new Error('Could not fetch Google profile');
    if (profile.email_verified !== true) throw new Error('Google email is not verified');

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
      cookieString(OAUTH_STATE_COOKIE, '', 0),
      cookieString(SESSION_COOKIE, sessionId, SESSION_TTL_MS / 1000),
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
async function logout(req, res) {
  const sessionId = parseCookies(req)[SESSION_COOKIE];
  if (sessionId) destroySession(sessionId);
  res.setHeader('Set-Cookie', cookieString(SESSION_COOKIE, '', 0));
  return send(res, 200, { ok: true });
}

// GET /api/auth/me -> return the verified session user
async function me(req, res) {
  const user = req.user;
  if (!user) return send(res, 401, { error: 'Not logged in' });
  return send(res, 200, user);
}

module.exports = { register, verify, resendVerification, login, googleStart, googleCallback, logout, me };
