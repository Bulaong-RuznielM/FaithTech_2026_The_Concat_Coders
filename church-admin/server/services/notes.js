/*
 * Notes service — the only per-user (not just per-workspace) data: every
 * query filters by both workspace_id and user_id. Bodies are capped at 500
 * characters.
 */
const { getDb } = require('../db');

function list(workspaceId, userId) {
  return getDb().prepare(
    'SELECT * FROM notes WHERE workspace_id = ? AND user_id = ? ORDER BY created_at DESC, id DESC LIMIT 500'
  ).all(workspaceId, userId);
}

function add(workspaceId, userId, body) {
  const text = String(body || '').trim().slice(0, 500);
  if (!text) return 0;
  const now = new Date().toISOString();
  const res = getDb().prepare('INSERT INTO notes (workspace_id, user_id, body, created_at) VALUES (?,?,?,?)')
    .run(workspaceId, userId, text, now);
  return Number(res.lastInsertRowid);
}

function remove(workspaceId, userId, id) {
  getDb().prepare('DELETE FROM notes WHERE workspace_id = ? AND user_id = ? AND id = ?').run(workspaceId, userId, id);
}

module.exports = { list, add, remove };
