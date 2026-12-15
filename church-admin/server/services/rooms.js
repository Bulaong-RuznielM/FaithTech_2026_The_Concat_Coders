/*
 * Rooms service — workspace rooms with capacities and buffer minutes used
 * by the conflicts engine. `ensureDefaults` seeds the five default rooms
 * for a workspace that has none.
 */
const { getDb } = require('../db');

const DEFAULTS = [
  ['Main Auditorium', 700, 30],
  ['Youth Hall', 120, 30],
  ['Fellowship Hall', 80, 30],
  ['Prayer Room', 60, 15],
  ['Conference Room', 24, 15]
];

function list(workspaceId) {
  return getDb().prepare('SELECT * FROM rooms WHERE workspace_id = ? AND active = 1 ORDER BY capacity DESC, name').all(workspaceId);
}

function get(workspaceId, id) {
  return getDb().prepare('SELECT * FROM rooms WHERE workspace_id = ? AND id = ?').get(workspaceId, id) || null;
}

function findByName(workspaceId, name) {
  return getDb().prepare('SELECT * FROM rooms WHERE workspace_id = ? AND name = ? COLLATE NOCASE').get(workspaceId, name) || null;
}

function ensureDefaults(conn, workspaceId) {
  const count = conn.prepare('SELECT COUNT(*) AS n FROM rooms WHERE workspace_id = ?').get(workspaceId);
  if (count && count.n > 0) return;
  DEFAULTS.forEach(([name, capacity, buffer]) => {
    conn.prepare('INSERT INTO rooms (workspace_id, name, capacity, buffer_min) VALUES (?,?,?,?)')
      .run(workspaceId, name, capacity, buffer);
  });
}

module.exports = { list, get, findByName, ensureDefaults, DEFAULTS };
