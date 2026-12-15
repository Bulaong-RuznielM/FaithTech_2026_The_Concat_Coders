/*
 * Auth routes: login (timing-equalized via a dummy hash, failed-attempt
 * throttled per IP+email), one-click demo login, signup (creates a seeded
 * workspace), and POST-only logout.
 */
const express = require('express');
const config = require('../config');
const { findUserByEmail } = require('../services/users');
const { verifyPassword, hashPassword } = require('../auth/password');
const { loginUser, endSession } = require('../auth');
const { setFlash, readFlash, safeNext } = require('../lib/http');
const { createWorkspace } = require('../db/seed');

const router = express.Router();

// Verified against when the email does not exist, so unknown-user logins cost
// the same scrypt time as real ones (no account-enumeration timing oracle).
const DUMMY_HASH = hashPassword('timing-equalizer-not-a-real-password');

// Best-effort in-memory throttle for failed logins (per instance; on Vercel
// this lasts as long as the instance stays warm). Keyed by IP+email so shared
// NAT addresses do not lock out other people's accounts.
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const failedLogins = new Map();

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || 'unknown';
}

function loginThrottled(key) {
  const rec = failedLogins.get(key);
  if (!rec) return false;
  if (Date.now() - rec.since > LOGIN_WINDOW_MS) { failedLogins.delete(key); return false; }
  return rec.count >= LOGIN_LIMIT;
}

function recordFailedLogin(key) {
  if (failedLogins.size > 10000) {
    const now = Date.now();
    failedLogins.forEach((rec, k) => { if (now - rec.since > LOGIN_WINDOW_MS) failedLogins.delete(k); });
  }
  const rec = failedLogins.get(key);
  if (rec && Date.now() - rec.since <= LOGIN_WINDOW_MS) rec.count += 1;
  else failedLogins.set(key, { count: 1, since: Date.now() });
}

router.get('/login', (req, res) => {
  if (res.locals.user) return res.redirect(safeNext(req.query.next));
  res.render('pages/login', {
    title: 'Log in',
    active: '',
    error: null,
    old: { email: '' },
    next: safeNext(req.query.next),
    demoEmail: config.demoEmail,
    demoPassword: config.demoPassword
  });
});

router.post('/login', (req, res) => {
  const email = String(req.body.email || '').trim();
  const password = String(req.body.password || '');
  const next = safeNext(req.body.next);
  const throttleKey = `${clientIp(req)}:${email.toLowerCase()}`;
  const renderLogin = (error, status = 401) => res.status(status).render('pages/login', {
    title: 'Log in', active: '', error, old: { email }, next,
    demoEmail: config.demoEmail, demoPassword: config.demoPassword
  });
  if (loginThrottled(throttleKey)) {
    return renderLogin('Too many failed attempts. Wait a few minutes and try again.', 429);
  }
  const user = findUserByEmail(email);
  const passwordOk = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !passwordOk) {
    recordFailedLogin(throttleKey);
    return renderLogin('Email or password is incorrect.');
  }
  failedLogins.delete(throttleKey);
  loginUser(res, user.id);
  setFlash(res, 'success', `Welcome back, ${user.name.split(' ')[0]}.`);
  return res.redirect(next);
});

router.post('/demo-login', (req, res, next) => {
  if (!config.demoMode) return next();
  const user = findUserByEmail(config.demoEmail);
  if (!user) {
    setFlash(res, 'error', 'Demo workspace is not seeded. Run npm run seed.');
    return res.redirect('/login');
  }
  loginUser(res, user.id);
  setFlash(res, 'success', 'Signed in to the demo workspace.');
  return res.redirect('/app');
});

router.get('/signup', (req, res) => {
  if (res.locals.user) return res.redirect('/app');
  res.render('pages/signup', {
    title: 'Create your workspace', active: '', error: null,
    old: { church: '', name: '', email: '' }
  });
});

router.post('/signup', (req, res) => {
  const church = String(req.body.church || '').trim();
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  const password = String(req.body.password || '');
  const confirm = String(req.body.confirm || '');
  const old = { church, name, email };
  const fail = (message, code = 400) => res.status(code).render('pages/signup', {
    title: 'Create your workspace', active: '', error: message, old
  });

  if (!church || !name || !email || !password) return fail('Please fill in every field.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid email address.');
  const minPasswordLength = config.production ? 12 : 8;
  if (password.length < minPasswordLength) return fail(`Password must be at least ${minPasswordLength} characters.`);
  if (password !== confirm) return fail('Passwords do not match.');
  if (findUserByEmail(email)) return fail('An account with that email already exists.', 409);

  try {
    const { userId } = createWorkspace({ churchName: church, name, email, password });
    loginUser(res, userId);
    setFlash(res, 'success', 'Workspace created. Your demo content is ready.');
    return res.redirect('/app');
  } catch (err) {
    return fail('Could not create the workspace. Please try again.', 500);
  }
});

// POST-only: a GET /logout link would let any cross-site top-level navigation
// (SameSite=Lax still sends the cookie there) sign a victim out.
router.post('/logout', (req, res) => {
  endSession(req, res);
  setFlash(res, 'success', 'You have been signed out.');
  res.redirect('/login');
});

module.exports = router;
