const express = require('express');
const config = require('../config');
const { findUserByEmail } = require('../services/users');
const { verifyPassword } = require('../auth/password');
const { loginUser, endSession } = require('../auth');
const { setFlash, readFlash, safeNext } = require('../lib/http');
const { createWorkspace } = require('../db/seed');

const router = express.Router();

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
  const user = findUserByEmail(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).render('pages/login', {
      title: 'Log in', active: '', error: 'Email or password is incorrect.', old: { email }, next,
      demoEmail: config.demoEmail, demoPassword: config.demoPassword
    });
  }
  loginUser(res, user.id);
  setFlash(res, 'success', `Welcome back, ${user.name.split(' ')[0]}.`);
  return res.redirect(next);
});

router.post('/demo-login', (req, res) => {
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
  if (password.length < 8) return fail('Password must be at least 8 characters.');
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

router.post('/logout', (req, res) => {
  endSession(req, res);
  setFlash(res, 'success', 'You have been signed out.');
  res.redirect('/login');
});

router.get('/logout', (req, res) => {
  endSession(req, res);
  res.redirect('/login');
});

module.exports = router;
