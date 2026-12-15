/*
 * Cookie sessions backed by the `sessions` table: create/end sessions,
 * resolve the current user for attachUser, and gate routes with requireAuth.
 * The `sid` cookie is HttpOnly + SameSite=Lax (Secure in production).
 */
const crypto = require('node:crypto');
const { getDb } = require('../db');
const config = require('../config');
const { parseCookies, setCookie, clearCookie } = require('../lib/http');

const COOKIE = 'sid';

function createSession(userId) {
  const db = getDb();
  const id = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + config.sessionHours * 3600 * 1000);
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?,?,?)').run(id, userId, expires.toISOString());
  return { id, expires };
}

function endSession(req, res) {
  const sid = parseCookies(req.headers.cookie || '')[COOKIE];
  if (sid) getDb().prepare('DELETE FROM sessions WHERE id = ?').run(sid);
  clearCookie(res, COOKIE);
}

function loginUser(res, userId) {
  const { id, expires } = createSession(userId);
  setCookie(res, COOKIE, id, { maxAge: (expires.getTime() - Date.now()) / 1000, expires, secure: true });
}

function currentUser(req) {
  const sid = parseCookies(req.headers.cookie || '')[COOKIE];
  if (!sid) return null;
  const db = getDb();
  const row = db.prepare(
    `SELECT u.id, u.name, u.email, u.role, u.workspace_id, w.name AS workspace_name,
            s.id AS session_id, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspaces w ON w.id = u.workspace_id
      WHERE s.id = ?`
  ).get(sid);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
    return null;
  }
  return row;
}

function attachUser(req, res, next) {
  res.locals.user = currentUser(req);
  next();
}

function requireAuth(req, res, next) {
  if (res.locals.user) return next();
  const target = encodeURIComponent(req.originalUrl || '/app');
  return res.redirect(`/login?next=${target}`);
}

module.exports = { createSession, loginUser, endSession, currentUser, attachUser, requireAuth };
