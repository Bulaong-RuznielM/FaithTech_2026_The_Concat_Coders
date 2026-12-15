/*
 * Workspace settings (admins only): team member list, email invites
 * (single-use 7-day tokens mailed via lib/mailer), role changes, and user
 * removal. Guards: cannot remove yourself, cannot demote/remove the last
 * admin. Non-admins get a 404 (the page simply does not exist for them).
 */
const express = require('express');
const crypto = require('node:crypto');
const config = require('../config');
const users = require('../services/users');
const { hashPassword } = require('../auth/password');
const { createToken } = require('../services/auth-tokens');
const { sendMail } = require('../lib/mailer');
const { setFlash } = require('../lib/http');

const router = express.Router();
const ROLES = ['admin', 'member', 'viewer'];
const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;

router.use((req, res, next) => {
  if (res.locals.user.role !== 'admin') {
    return res.status(404).render('pages/404', { title: 'Page not found' });
  }
  return next();
});

router.get('/users', (req, res) => {
  res.render('pages/settings-users', {
    title: 'Team members',
    active: 'settings',
    members: users.listWorkspaceUsers(res.locals.user.workspace_id),
    currentUserId: res.locals.user.id
  });
});

router.post('/users/invite', async (req, res) => {
  const ws = res.locals.user.workspace_id;
  const email = String(req.body.email || '').trim();
  const name = String(req.body.name || '').trim().slice(0, 100);
  const role = ROLES.includes(req.body.role) ? req.body.role : 'member';
  const back = '/app/settings/users';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    setFlash(res, 'error', 'Enter a valid email address.');
    return res.redirect(back);
  }
  if (users.findUserByEmail(email)) {
    setFlash(res, 'error', 'An account with that email already exists — change their role in the list instead.');
    return res.redirect(back);
  }
  const userId = users.createUser({
    workspaceId: ws,
    name: name || email.split('@')[0],
    email,
    passwordHash: hashPassword(crypto.randomBytes(32).toString('hex')),
    role,
    emailVerified: 0
  });
  const token = createToken(userId, 'invite', INVITE_TTL_MS);
  try {
    await sendMail({
      to: email,
      subject: `You're invited to ${res.locals.user.workspace_name}`,
      text: `${res.locals.user.name} invited you to join ${res.locals.user.workspace_name} on ${config.churchName} (${role}).\n\nAccept the invite within 7 days:\n${req.protocol}://${req.get('host')}/accept-invite?token=${token}`
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[mail] invite send failed:', err && err.message);
  }
  setFlash(res, 'success', `Invite sent to ${email}. They set their password when they accept.`);
  return res.redirect(back);
});

router.post('/users/:id/role', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const back = '/app/settings/users';
  const role = ROLES.includes(req.body.role) ? req.body.role : null;
  const target = users.getWorkspaceUser(ws, Number(req.params.id));
  if (!target || !role) return res.redirect(back);
  if (target.role === 'admin' && role !== 'admin' && users.countAdmins(ws) <= 1) {
    setFlash(res, 'error', 'Cannot demote the last admin of this workspace.');
    return res.redirect(back);
  }
  users.setRole(ws, target.id, role);
  setFlash(res, 'success', `${target.name} is now a ${role}.`);
  return res.redirect(back);
});

router.post('/users/:id/delete', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const back = '/app/settings/users';
  const target = users.getWorkspaceUser(ws, Number(req.params.id));
  if (!target) return res.redirect(back);
  if (target.id === res.locals.user.id) {
    setFlash(res, 'error', 'You cannot remove your own account here.');
    return res.redirect(back);
  }
  if (target.role === 'admin' && users.countAdmins(ws) <= 1) {
    setFlash(res, 'error', 'Cannot remove the last admin of this workspace.');
    return res.redirect(back);
  }
  users.removeUser(ws, target.id);
  setFlash(res, 'success', `${target.name} was removed from this workspace.`);
  return res.redirect(back);
});

module.exports = router;
