/*
 * Cookie sessions in two modes: DB-backed tokens (default) or signed
 * stateless tokens when SESSION_SECRET is set (see createSession below).
 * Resolves the current user for attachUser and gates routes with
 * requireAuth. The `sid` cookie is HttpOnly + SameSite=Lax (Secure in
 * production).
 */
const crypto = require('node:crypto');
const { getDb } = require('../db');
const config = require('../config');
const { parseCookies, setCookie, clearCookie } = require('../lib/http');

const COOKIE = 'sid';

// Two session modes:
// - DB-backed (default): random token stored in `sessions`. Simple, but on
//   serverless each instance has its own /tmp DB, so a cookie minted on one
//   instance is unknown to another (flaky logins across instances).
// - Stateless (SESSION_SECRET set): token = `${userId}.${expiryMs}.${hmac}`.
//   Any instance with the same secret can validate it, so logins survive
//   instance/routing changes. Requires a long random secret in every
//   environment; without one we never fall back to a guessed/default secret.
function sign(userId, expiresMs, version) {
  return crypto.createHmac('sha256', config.sessionSecret).update(`${userId}.${expiresMs}.${version}`).digest('hex');
}

function parseStatelessToken(token) {
  if (!config.sessionSecret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const userId = Number(parts[0]);
  const expiresMs = Number(parts[1]);
  const version = Number(parts[2]);
  if (!Number.isInteger(userId) || !Number.isFinite(expiresMs) || !Number.isInteger(version) || version < 0) return null;
  let given;
  try { given = Buffer.from(parts[3], 'hex'); } catch { return null; }
  const expected = Buffer.from(sign(userId, expiresMs, version), 'hex');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  if (expiresMs <= Date.now()) return null;
  return { userId, expiresMs, version };
}

function createSession(userId) {
  const expires = new Date(Date.now() + config.sessionHours * 3600 * 1000);
  if (config.sessionSecret) {
    const row = getDb().prepare('SELECT token_version FROM users WHERE id = ?').get(userId);
    const version = row ? Number(row.token_version) || 0 : 0;
    return { id: `${userId}.${expires.getTime()}.${version}.${sign(userId, expires.getTime(), version)}`, expires };
  }
  const db = getDb();
  const id = crypto.randomBytes(32).toString('hex');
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
  const stateless = parseStatelessToken(sid);
  if (stateless) {
    const row = db.prepare(
      `SELECT u.id, u.name, u.email, u.role, u.workspace_id, u.email_verified, u.token_version, w.name AS workspace_name,
              ? AS session_id, ? AS expires_at
         FROM users u
         JOIN workspaces w ON w.id = u.workspace_id
        WHERE u.id = ?`
    ).get(sid, new Date(stateless.expiresMs).toISOString(), stateless.userId) || null;
    // A password reset bumps token_version, invalidating all older tokens.
    if (row && Number(row.token_version) !== stateless.version) return null;
    return row;
  }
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
