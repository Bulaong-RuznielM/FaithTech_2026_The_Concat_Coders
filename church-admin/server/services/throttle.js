/*
 * DB-backed attempt throttling (survives restarts on a persistent host;
 * per-instance on ephemeral serverless DBs, same caveat as sessions).
 * Keys are hashed before storage so raw IPs/emails are never persisted.
 * Replaces the former in-memory login limiter.
 */
const crypto = require('node:crypto');
const { getDb } = require('../db');

function keyHash(key) {
  return crypto.createHash('sha256').update(String(key)).digest('hex');
}

function readRecord(key) {
  return getDb().prepare('SELECT count, since FROM login_attempts WHERE key_hash = ?').get(keyHash(key)) || null;
}

function isThrottled(key, { limit = 10, windowMs = 15 * 60 * 1000 } = {}) {
  const rec = readRecord(key);
  if (!rec) return false;
  if (Date.now() - new Date(rec.since).getTime() > windowMs) return false;
  return rec.count >= limit;
}

function recordAttempt(key, { windowMs = 15 * 60 * 1000 } = {}) {
  const db = getDb();
  const now = new Date();
  const rec = readRecord(key);
  if (!rec || now.getTime() - new Date(rec.since).getTime() > windowMs) {
    db.prepare('INSERT INTO login_attempts (key_hash, count, since) VALUES (?,?,?) ON CONFLICT(key_hash) DO UPDATE SET count = 1, since = excluded.since')
      .run(keyHash(key), 1, now.toISOString());
  } else {
    db.prepare('UPDATE login_attempts SET count = count + 1 WHERE key_hash = ?').run(keyHash(key));
  }
}

function clearAttempts(key) {
  getDb().prepare('DELETE FROM login_attempts WHERE key_hash = ?').run(keyHash(key));
}

module.exports = { isThrottled, recordAttempt, clearAttempts };
