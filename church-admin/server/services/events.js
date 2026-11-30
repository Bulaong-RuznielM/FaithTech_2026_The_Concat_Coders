const { getDb } = require('../db');
const { phtDateKey, todayKey } = require('../lib/format');

function upcoming(workspaceId, limit = 5) {
  return getDb().prepare(
    'SELECT * FROM events WHERE workspace_id = ? AND starts_at >= ? ORDER BY starts_at LIMIT ?'
  ).all(workspaceId, new Date().toISOString(), limit);
}

function past(workspaceId, limit = 5) {
  return getDb().prepare(
    'SELECT * FROM events WHERE workspace_id = ? AND starts_at < ? ORDER BY starts_at DESC LIMIT ?'
  ).all(workspaceId, new Date().toISOString(), limit);
}

function get(workspaceId, id) {
  const db = getDb();
  const event = db.prepare('SELECT * FROM events WHERE workspace_id = ? AND id = ?').get(workspaceId, id);
  if (!event) return null;
  event.volunteers = db.prepare(
    `SELECT m.id, m.name, m.group_name, ev.role
       FROM event_volunteers ev
       JOIN members m ON m.id = ev.member_id AND m.workspace_id = ev.workspace_id
      WHERE ev.workspace_id = ? AND ev.event_id = ?
      ORDER BY m.name COLLATE NOCASE`
  ).all(workspaceId, id);
  return event;
}

function between(workspaceId, fromIso, toIso) {
  return getDb().prepare(
    'SELECT * FROM events WHERE workspace_id = ? AND starts_at >= ? AND starts_at < ? ORDER BY starts_at'
  ).all(workspaceId, fromIso, toIso);
}

function byMonth(workspaceId, year, month) {
  const from = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0) - 8 * 3600 * 1000);
  const to = new Date(Date.UTC(year, month, 1, 0, 0, 0) - 8 * 3600 * 1000);
  const rows = between(workspaceId, from.toISOString(), to.toISOString());
  const map = new Map();
  rows.forEach((ev) => {
    const key = phtDateKey(ev.starts_at);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(ev);
  });
  return map;
}

function forDay(workspaceId, dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 8 * 3600 * 1000);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return between(workspaceId, start.toISOString(), end.toISOString());
}

function search(workspaceId, { q = '', scope = 'upcoming' } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const where = ['workspace_id = ?'];
  const args = [workspaceId];
  if (scope === 'past') { where.push('starts_at < ?'); args.push(now); }
  else { where.push('starts_at >= ?'); args.push(now); }
  if (q) { where.push('(title LIKE ? OR category LIKE ? OR location LIKE ?)'); const like = `%${q}%`; args.push(like, like, like); }
  return db.prepare(`SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY starts_at ${scope === 'past' ? 'DESC' : 'ASC'} LIMIT 100`).all(...args);
}

function attendanceAverage(workspaceId) {
  const row = getDb().prepare(
    `SELECT AVG(attendance) AS avg, COUNT(*) AS n
       FROM (SELECT attendance FROM events WHERE workspace_id = ? AND attendance IS NOT NULL AND category = 'Service' ORDER BY starts_at DESC LIMIT 4)`
  ).get(workspaceId);
  return row && row.avg ? Math.round(row.avg) : 0;
}

function volunteersScheduled(workspaceId) {
  const row = getDb().prepare(
    `SELECT COUNT(*) AS n FROM event_volunteers ev
       JOIN events e ON e.id = ev.event_id
      WHERE e.workspace_id = ? AND e.starts_at >= ?`
  ).get(workspaceId, new Date().toISOString());
  return row ? row.n : 0;
}

function upcomingCount(workspaceId) {
  const row = getDb().prepare('SELECT COUNT(*) AS n FROM events WHERE workspace_id = ? AND starts_at >= ?')
    .get(workspaceId, new Date().toISOString());
  return row ? row.n : 0;
}

function todayEvents(workspaceId) {
  return forDay(workspaceId, todayKey());
}

function create(workspaceId, { title, description = '', category = 'Service', startsAt, endsAt, location = 'Main Auditorium', room = '', capacity = 0 }) {
  const status = new Date(startsAt).getTime() < Date.now() ? 'past' : 'upcoming';
  const res = getDb().prepare(
    `INSERT INTO events (workspace_id, title, description, category, starts_at, ends_at, location, room, capacity, status)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(workspaceId, title, description || null, category, startsAt, endsAt, location, room || null, Number(capacity) || 0, status);
  return Number(res.lastInsertRowid);
}

module.exports = { upcoming, past, get, between, byMonth, forDay, search, attendanceAverage, volunteersScheduled, upcomingCount, todayEvents, create };
