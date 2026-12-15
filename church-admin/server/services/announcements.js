/*
 * Announcements service — workspace-scoped CRUD with pinned-first ordering,
 * draft/published status filters, and publish timestamps.
 */
const { getDb } = require('../db');

function list(workspaceId, { status = '' } = {}) {
  const db = getDb();
  if (status) {
    return db.prepare('SELECT * FROM announcements WHERE workspace_id = ? AND status = ? ORDER BY pinned DESC, created_at DESC LIMIT 500')
      .all(workspaceId, status);
  }
  return db.prepare('SELECT * FROM announcements WHERE workspace_id = ? ORDER BY pinned DESC, created_at DESC LIMIT 500').all(workspaceId);
}

function latest(workspaceId, limit = 3) {
  return getDb().prepare(
    "SELECT * FROM announcements WHERE workspace_id = ? AND status = 'published' ORDER BY pinned DESC, created_at DESC LIMIT ?"
  ).all(workspaceId, limit);
}

function counts(workspaceId) {
  return getDb().prepare(
    "SELECT SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published, SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS drafts FROM announcements WHERE workspace_id = ?"
  ).get(workspaceId);
}

function create(workspaceId, { title, body, status = 'draft', pinned = 0 }, authorName) {
  const now = new Date().toISOString();
  const res = getDb().prepare(
    `INSERT INTO announcements (workspace_id, title, body, status, pinned, author_name, published_at, created_at)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(workspaceId, title, body, status, pinned, authorName, status === 'published' ? now : null, now);
  return Number(res.lastInsertRowid);
}

function publish(workspaceId, id) {
  getDb().prepare(
    "UPDATE announcements SET status = 'published', published_at = COALESCE(published_at, ?) WHERE workspace_id = ? AND id = ?"
  ).run(new Date().toISOString(), workspaceId, id);
}

function remove(workspaceId, id) {
  getDb().prepare('DELETE FROM announcements WHERE workspace_id = ? AND id = ?').run(workspaceId, id);
}

module.exports = { list, latest, counts, create, publish, remove };
