/*
 * Members service — directory queries for one workspace: filtered list
 * (name/email/role search with escaped LIKE wildcards, group, status),
 * profile lookup, group counts, serving history, and creation.
 */
const { getDb } = require('../db');

function escapeLike(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function list(workspaceId, { q = '', group = '', status = '' } = {}) {
  const db = getDb();
  const where = ['workspace_id = ?'];
  const args = [workspaceId];
  if (q) { where.push("(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR role LIKE ? ESCAPE '\\')"); const like = `%${escapeLike(q)}%`; args.push(like, like, like); }
  if (group) { where.push('group_name = ?'); args.push(group); }
  if (status) { where.push('status = ?'); args.push(status); }
  return db.prepare(`SELECT * FROM members WHERE ${where.join(' AND ')} ORDER BY name COLLATE NOCASE LIMIT 500`).all(...args);
}

function get(workspaceId, id) {
  return getDb().prepare('SELECT * FROM members WHERE workspace_id = ? AND id = ?').get(workspaceId, id) || null;
}

function groups(workspaceId) {
  return getDb().prepare(
    'SELECT group_name, COUNT(*) AS total FROM members WHERE workspace_id = ? GROUP BY group_name ORDER BY group_name'
  ).all(workspaceId);
}

function counts(workspaceId) {
  return getDb().prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
            SUM(CASE WHEN role = 'Volunteer' THEN 1 ELSE 0 END) AS volunteers
       FROM members WHERE workspace_id = ?`
  ).get(workspaceId);
}

function eventsFor(workspaceId, memberId) {
  return getDb().prepare(
    `SELECT e.*, ev.role FROM event_volunteers ev
       JOIN events e ON e.id = ev.event_id
      WHERE e.workspace_id = ? AND ev.member_id = ?
      ORDER BY e.starts_at DESC LIMIT 20`
  ).all(workspaceId, memberId);
}

function create(workspaceId, { name, email = '', phone = '', role = 'Member', group = 'General' }) {
  const res = getDb().prepare(
    'INSERT INTO members (workspace_id, name, email, phone, role, group_name, joined_at, status) VALUES (?,?,?,?,?,?,?,?)'
  ).run(workspaceId, name, email || null, phone || null, role, group, new Date().toISOString(), 'active');
  return Number(res.lastInsertRowid);
}

module.exports = { list, get, groups, counts, eventsFor, create };
