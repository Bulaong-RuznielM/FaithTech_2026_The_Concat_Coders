/*
 * Tasks service — workspace-scoped task list/counts/create/toggle/delete.
 * Due dates are normalized to ISO or stored null when unparseable.
 */
const { getDb } = require('../db');

function list(workspaceId, { show = 'open' } = {}) {
  const db = getDb();
  const where = ['workspace_id = ?'];
  if (show === 'open') where.push('done = 0');
  if (show === 'done') where.push('done = 1');
  return db.prepare(`SELECT * FROM tasks WHERE ${where.join(' AND ')} ORDER BY done ASC, due_at IS NULL, due_at ASC LIMIT 500`).all(workspaceId);
}

function counts(workspaceId) {
  const row = getDb().prepare(
    'SELECT COUNT(*) AS total, SUM(CASE WHEN done = 0 THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN done = 1 THEN 1 ELSE 0 END) AS done FROM tasks WHERE workspace_id = ?'
  ).get(workspaceId);
  return { total: row.total || 0, open: row.open || 0, done: row.done || 0 };
}

function create(workspaceId, { title, assignee = '', due = '', priority = 'normal' }) {
  let dueIso = null;
  if (due) {
    const parsed = new Date(due);
    if (!Number.isNaN(parsed.getTime())) dueIso = parsed.toISOString();
  }
  getDb().prepare(
    'INSERT INTO tasks (workspace_id, title, assignee_name, due_at, priority) VALUES (?,?,?,?,?)'
  ).run(workspaceId, title, assignee || null, dueIso, priority);
}

function toggle(workspaceId, id) {
  getDb().prepare('UPDATE tasks SET done = CASE done WHEN 1 THEN 0 ELSE 1 END WHERE workspace_id = ? AND id = ?').run(workspaceId, id);
}

function remove(workspaceId, id) {
  getDb().prepare('DELETE FROM tasks WHERE workspace_id = ? AND id = ?').run(workspaceId, id);
}

module.exports = { list, counts, create, toggle, remove };
