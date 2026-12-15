/*
 * Auth routes: login (timing-equalized via a dummy hash, DB-throttled
 * failed attempts), one-click demo login (demo mode only), signup (demo:
 * seeded workspace + auto-login; production: empty workspace + email
 * verification required before first login), email verification, password
 * reset, resend-verification, invite acceptance, and POST-only logout.
 * Tokens for verify/reset/invite are single-use and stored hashed
 * (services/auth-tokens.js); mail goes through lib/mailer.js.
 */
const express = require('express');
const config = require('../config');
const users = require('../services/users');
const { findUserByEmail } = users;
const { verifyPassword, hashPassword } = require('../auth/password');
const { loginUser, endSession } = require('../auth');
const { setFlash, safeNext } = require('../lib/http');
const { createWorkspace } = require('../db/seed');
const { createToken, consumeToken } = require('../services/auth-tokens');
const throttle = require('../services/throttle');
const { sendMail } = require('../lib/mailer');

const router = express.Router();

// Verified against when the email does not exist, so unknown-user logins cost
// the same scrypt time as real ones (no account-enumeration timing oracle).
const DUMMY_HASH = hashPassword('timing-equalizer-not-a-real-password');

const HOUR_MS = 3600 * 1000;
const minPasswordLength = () => (config.production ? 12 : 8);

function clientIp(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.ip || 'unknown';
}

function baseUrl(req) {
  return `${req.protocol}://${req.get('host')}`;
}

async function sendVerificationEmail(req, user) {
  const token = createToken(user.id, 'verify', 24 * HOUR_MS);
  try {
    await sendMail({
      to: user.email,
      subject: `Verify your email for ${config.churchName}`,
      text: `Welcome to ${config.churchName}.\n\nVerify your email address to finish creating your account:\n${baseUrl(req)}/verify-email?token=${token}\n\nThis link expires in 24 hours and can be used once.`
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[mail] verification send failed:', err && err.message);
  }
}

async function sendResetEmail(req, user) {
  const token = createToken(user.id, 'reset', HOUR_MS);
  try {
    await sendMail({
      to: user.email,
      subject: `Reset your ${config.churchName} password`,
      text: `A password reset was requested for your account.\n\nChoose a new password here (valid for 1 hour, single use):\n${baseUrl(req)}/reset-password?token=${token}\n\nIf you did not request this, ignore this email — your password is unchanged. Signing out everywhere happens automatically after a reset.`
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[mail] reset send failed:', err && err.message);
  }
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
  if (throttle.isThrottled(throttleKey)) {
    return renderLogin('Too many failed attempts. Wait a few minutes and try again.', 429);
  }
  const user = findUserByEmail(email);
  const passwordOk = verifyPassword(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !passwordOk) {
    throttle.recordAttempt(throttleKey);
    return renderLogin('Email or password is incorrect.');
  }
  if (config.production && !user.email_verified) {
    return renderLogin('Please verify your email address first — check your inbox, or resend the verification email below.', 403);
  }
  throttle.clearAttempts(throttleKey);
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

router.post('/signup', async (req, res) => {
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
  if (password.length < minPasswordLength()) return fail(`Password must be at least ${minPasswordLength()} characters.`);
  if (password !== confirm) return fail('Passwords do not match.');
  if (findUserByEmail(email)) return fail('An account with that email already exists.', 409);

  try {
    const { userId } = createWorkspace({
      churchName: church, name, email, password,
      seedDemo: config.demoMode,
      emailVerified: !config.production
    });
    if (config.production) {
      await sendVerificationEmail(req, { id: userId, email });
      setFlash(res, 'success', 'Account created. Check your email to verify your address, then log in.');
      return res.redirect('/login');
    }
    loginUser(res, userId);
    setFlash(res, 'success', 'Workspace created. Your demo content is ready.');
    return res.redirect('/app');
  } catch (err) {
    return fail('Could not create the workspace. Please try again.', 500);
  }
});

router.get('/verify-email', (req, res) => {
  const userId = consumeToken(String(req.query.token || ''), 'verify');
  if (!userId) {
    setFlash(res, 'error', 'This verification link is invalid or has expired. Log in and resend a fresh one.');
    return res.redirect('/login');
  }
  users.setEmailVerified(userId);
  setFlash(res, 'success', 'Email verified. You can log in now.');
  return res.redirect('/login');
});

router.post('/resend-verification', async (req, res) => {
  const email = String(req.body.email || '').trim();
  const key = `verify-resend:${clientIp(req)}:${email.toLowerCase()}`;
  if (email && !throttle.isThrottled(key, { limit: 5 })) {
    throttle.recordAttempt(key);
    const user = findUserByEmail(email);
    if (user && !user.email_verified) await sendVerificationEmail(req, user);
  }
  setFlash(res, 'success', 'If that account still needs verification, a fresh email is on its way.');
  return res.redirect('/login');
});

router.post('/forgot-password', async (req, res) => {
  const email = String(req.body.email || '').trim();
  const key = `forgot:${clientIp(req)}:${email.toLowerCase()}`;
  if (email && !throttle.isThrottled(key, { limit: 5 })) {
    throttle.recordAttempt(key);
    const user = findUserByEmail(email);
    if (user) await sendResetEmail(req, user);
  }
  // Identical response whether or not the account exists (no enumeration).
  setFlash(res, 'success', 'If an account exists for that email, a password reset link is on its way.');
  return res.redirect('/login');
});

function renderTokenForm(res, mode, token, error, status = 200) {
  return res.status(status).render('pages/reset-password', {
    title: mode === 'invite' ? 'Accept your invite' : 'Reset your password',
    active: '',
    error,
    mode,
    token
  });
}

router.get('/reset-password', (req, res) => {
  const token = String(req.query.token || '');
  if (!token) {
    setFlash(res, 'error', 'This reset link is invalid or has expired. Request a new one below.');
    return res.redirect('/login');
  }
  return renderTokenForm(res, 'reset', token, null);
});

router.post('/reset-password', (req, res) => {
  const token = String(req.body.token || '');
  const password = String(req.body.password || '');
  const confirm = String(req.body.confirm || '');
  if (password.length < minPasswordLength()) {
    return renderTokenForm(res, 'reset', token, `Password must be at least ${minPasswordLength()} characters.`, 400);
  }
  if (password !== confirm) return renderTokenForm(res, 'reset', token, 'Passwords do not match.', 400);
  const userId = consumeToken(token, 'reset');
  if (!userId) return renderTokenForm(res, 'reset', token, 'This reset link is invalid or has expired. Request a new one from the login page.', 400);
  users.updatePassword(userId, hashPassword(password));
  users.deleteUserSessions(userId);
  setFlash(res, 'success', 'Password updated. Log in with your new password.');
  return res.redirect('/login');
});

router.get('/accept-invite', (req, res) => {
  const token = String(req.query.token || '');
  if (!token) {
    setFlash(res, 'error', 'This invite link is invalid or has expired.');
    return res.redirect('/login');
  }
  return renderTokenForm(res, 'invite', token, null);
});

router.post('/accept-invite', (req, res) => {
  const token = String(req.body.token || '');
  const name = String(req.body.name || '').trim().slice(0, 100);
  const password = String(req.body.password || '');
  const confirm = String(req.body.confirm || '');
  if (!name) return renderTokenForm(res, 'invite', token, 'Tell us your name.', 400);
  if (password.length < minPasswordLength()) {
    return renderTokenForm(res, 'invite', token, `Password must be at least ${minPasswordLength()} characters.`, 400);
  }
  if (password !== confirm) return renderTokenForm(res, 'invite', token, 'Passwords do not match.', 400);
  const userId = consumeToken(token, 'invite');
  if (!userId) return renderTokenForm(res, 'invite', token, 'This invite link is invalid or has expired. Ask your admin for a fresh invite.', 400);
  users.setName(userId, name);
  users.updatePassword(userId, hashPassword(password));
  users.setEmailVerified(userId);
  users.deleteUserSessions(userId);
  loginUser(res, userId);
  setFlash(res, 'success', 'Welcome! Your account is ready.');
  return res.redirect('/app');
});

router.post('/logout', (req, res) => {
  endSession(req, res);
  setFlash(res, 'success', 'You have been signed out.');
  res.redirect('/login');
});

module.exports = router;
