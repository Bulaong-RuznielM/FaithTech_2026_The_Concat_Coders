/*
 * Single-use auth tokens for email verification, password reset, and
 * workspace invites. Only the SHA-256 hash of each 32-byte random token is
 * stored (`auth_tokens`); the raw token travels exclusively in the emailed
 * link. Creating a token invalidates earlier unused tokens of the same
 * kind for that user; consuming marks it used atomically.
 */
const crypto = require('node:crypto');
const { getDb, tx } = require('../db');

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function createToken(userId, kind, ttlMs) {
  const raw = crypto.randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  tx((conn) => {
    conn.prepare('UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND kind = ? AND used_at IS NULL')
      .run(now, userId, kind);
    conn.prepare('INSERT INTO auth_tokens (user_id, kind, token_hash, expires_at) VALUES (?,?,?,?)')
      .run(userId, kind, hashToken(raw), new Date(Date.now() + ttlMs).toISOString());
  });
  return raw;
}

function consumeToken(raw, kind) {
  if (!raw || typeof raw !== 'string') return null;
  const row = getDb().prepare('SELECT id, user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND kind = ?')
    .get(hashToken(raw), kind);
  if (!row || row.used_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  const updated = getDb().prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL')
    .run(new Date().toISOString(), row.id);
  return updated.changes ? row.user_id : null;
}

// Non-consuming validity check (used by the magic-link confirmation page so
// email-scanner prefetching the link cannot burn the single use).
function peekToken(raw, kind) {
  if (!raw || typeof raw !== 'string') return null;
  const row = getDb().prepare('SELECT user_id, expires_at, used_at FROM auth_tokens WHERE token_hash = ? AND kind = ?')
    .get(hashToken(raw), kind);
  if (!row || row.used_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row.user_id;
}

module.exports = { createToken, consumeToken, peekToken, hashToken };
