/*
 * Events service — all SQL for the `events` table and its planning children
 * (roles, assignments, checklist, schedule, resources, history). Every query
 * filters by workspace_id; `get()` assembles the full detail aggregate the
 * event page renders. Search terms escape LIKE wildcards.
 */
const { getDb } = require('../db');
const { phtDateKey, todayKey } = require('../lib/format');
const { templateFor, checklistFor } = require('../lib/event-templates');

const BASE = `
  SELECT e.*, r.name AS room_name, r.capacity AS room_capacity, r.buffer_min,
    cm.name AS contact_name,
    (SELECT COALESCE(SUM(needed_count), 0) FROM event_roles WHERE event_id = e.id) AS roles_needed,
    (SELECT COUNT(*) FROM event_assignments a WHERE a.event_id = e.id AND a.status = 'confirmed') AS roles_filled,
    (SELECT COUNT(*) FROM event_checklist c WHERE c.event_id = e.id) AS checklist_total,
    (SELECT COUNT(*) FROM event_checklist c WHERE c.event_id = e.id AND c.done = 1) AS checklist_done
  FROM events e
  LEFT JOIN rooms r ON r.id = e.room_id
  LEFT JOIN members cm ON cm.id = e.contact_member_id
`;

function list(workspaceId, { scope = 'upcoming', type = '', room = '', status = '', q = '' } = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const where = ['e.workspace_id = ?'];
  const args = [workspaceId];
  if (scope === 'upcoming') { where.push('e.starts_at >= ?'); where.push("e.status NOT IN ('cancelled','draft')"); args.push(now); }
  else if (scope === 'past') { where.push('e.ends_at < ?'); where.push("e.status != 'cancelled'"); args.push(now); }
  else if (scope === 'drafts') { where.push("e.status IN ('draft','pending')"); }
  else if (scope === 'attention') {
    where.push(`(e.status IN ('draft','pending') OR (e.starts_at >= ? AND e.starts_at < ? AND
      (SELECT COUNT(*) FROM event_assignments a WHERE a.event_id = e.id AND a.status = 'confirmed')
      < (SELECT COALESCE(SUM(needed_count), 0) FROM event_roles WHERE event_id = e.id)))`);
    args.push(now, new Date(Date.now() + 7 * 86400000).toISOString());
  } else { where.push("e.status != 'cancelled'"); }
  if (type) { where.push('e.event_type = ?'); args.push(type); }
  if (room) { where.push('e.room_id = ?'); args.push(Number(room)); }
  if (status) { where.push('e.status = ?'); args.push(status); }
  if (q) { where.push("(e.title LIKE ? ESCAPE '\\' OR e.description LIKE ? ESCAPE '\\' OR e.location LIKE ? ESCAPE '\\')"); const like = `%${String(q).replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`; args.push(like, like, like); }
  const order = scope === 'past' ? 'DESC' : 'ASC';
  return db.prepare(`${BASE} WHERE ${where.join(' AND ')} ORDER BY e.starts_at ${order} LIMIT 150`).all(...args);
}

function get(workspaceId, id) {
  const db = getDb();
  const event = db.prepare(`${BASE} WHERE e.workspace_id = ? AND e.id = ?`).get(workspaceId, id);
  if (!event) return null;
  event.roles = db.prepare(
    `SELECT r.*, (SELECT COUNT(*) FROM event_assignments a
        WHERE a.event_id = r.event_id AND a.role_name = r.role_name AND a.status = 'confirmed') AS confirmed
       FROM event_roles r WHERE r.event_id = ? ORDER BY r.id`
  ).all(id);
  event.assignments = db.prepare(
    `SELECT a.*, m.name, m.email, m.group_name
       FROM event_assignments a JOIN members m ON m.id = a.member_id
      WHERE a.event_id = ? ORDER BY a.is_lead DESC, m.name COLLATE NOCASE`
  ).all(id);
  event.checklist = db.prepare('SELECT * FROM event_checklist WHERE event_id = ? ORDER BY done ASC, due_at IS NULL, due_at ASC').all(id);
  event.schedule = db.prepare(
    `SELECT s.*, m.name AS owner_name FROM event_schedule s
       LEFT JOIN members m ON m.id = s.owner_member_id
      WHERE s.event_id = ? ORDER BY s.start_at`
  ).all(id);
  event.resources = db.prepare('SELECT * FROM event_resources WHERE event_id = ? ORDER BY name').all(id);
  event.history = db.prepare(
    `SELECT h.*, u.name AS user_name FROM event_history h
       LEFT JOIN users u ON u.id = h.user_id
      WHERE h.event_id = ? ORDER BY h.created_at DESC LIMIT 30`
  ).all(id);
  return event;
}

function upcoming(workspaceId, limit = 5) {
  return getDb().prepare(`${BASE}
    WHERE e.workspace_id = ? AND e.starts_at >= ? AND e.status NOT IN ('cancelled','draft')
    ORDER BY e.starts_at LIMIT ?`).all(workspaceId, new Date().toISOString(), limit);
}

function past(workspaceId, limit = 5) {
  return getDb().prepare(`${BASE}
    WHERE e.workspace_id = ? AND e.ends_at < ? AND e.status != 'cancelled'
    ORDER BY e.starts_at DESC LIMIT ?`).all(workspaceId, new Date().toISOString(), limit);
}

function between(workspaceId, fromIso, toIso, { includeDrafts = false } = {}) {
  const statuses = includeDrafts
    ? "e.status != 'cancelled'"
    : "e.status NOT IN ('cancelled','draft')";
  return getDb().prepare(`${BASE}
    WHERE e.workspace_id = ? AND e.starts_at < ? AND e.ends_at > ? AND ${statuses}
    ORDER BY e.starts_at`).all(workspaceId, toIso, fromIso);
}

function byMonth(workspaceId, year, month) {
  const from = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0) - 8 * 3600 * 1000);
  const to = new Date(Date.UTC(year, month, 1, 0, 0, 0) - 8 * 3600 * 1000);
  const rows = between(workspaceId, from.toISOString(), to.toISOString());
  const map = new Map();
  rows.forEach((ev) => {
    const first = phtDateKey(ev.starts_at);
    const last = phtDateKey(new Date(new Date(ev.ends_at).getTime() - 1000).toISOString());
    const start = new Date(`${first}T00:00:00+08:00`);
    const end = new Date(`${last}T00:00:00+08:00`);
    for (let d = start; d <= end; d = new Date(d.getTime() + 86400000)) {
      const key = phtDateKey(d.toISOString());
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ev);
    }
  });
  return map;
}

function forDay(workspaceId, dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 8 * 3600 * 1000);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return between(workspaceId, start.toISOString(), end.toISOString());
}

function create(workspaceId, userId, data) {
  const db = getDb();
  const now = new Date().toISOString();
  const res = db.prepare(
    `INSERT INTO events
      (workspace_id, title, description, event_type, category, starts_at, ends_at, all_day,
       setup_at, teardown_at, location, room, room_id, capacity, expected_attendance, status,
       registration_required, registration_capacity, registration_deadline, contact_member_id,
       visibility, notes, budget_estimate, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    workspaceId, data.title, data.description || null, data.event_type, data.event_type,
    data.starts_at, data.ends_at, data.all_day ? 1 : 0, data.setup_at || null, data.teardown_at || null,
    data.location || 'Main Auditorium', data.room || null, data.room_id || null,
    data.capacity || 0, data.expected_attendance || null, data.status || 'draft',
    data.registration_required ? 1 : 0, data.registration_capacity || null,
    data.registration_deadline || null, data.contact_member_id || null,
    data.visibility || 'internal', data.notes || null, data.budget_estimate || null,
    userId, now, now
  );
  const id = Number(res.lastInsertRowid);
  applyTemplate(db, id, data.event_type, data.starts_at);
  addHistory(db, id, userId, 'created', { title: data.title, status: data.status || 'draft' });
  return id;
}

function update(workspaceId, id, data, userId) {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE events SET title = ?, description = ?, event_type = ?, category = ?, starts_at = ?, ends_at = ?,
       all_day = ?, setup_at = ?, teardown_at = ?, location = ?, room = ?, room_id = ?, capacity = ?,
       expected_attendance = ?, registration_required = ?, registration_capacity = ?,
       registration_deadline = ?, contact_member_id = ?, visibility = ?, notes = ?, budget_estimate = ?,
       updated_at = ?
     WHERE workspace_id = ? AND id = ?`
  ).run(
    data.title, data.description || null, data.event_type, data.event_type, data.starts_at, data.ends_at,
    data.all_day ? 1 : 0, data.setup_at || null, data.teardown_at || null, data.location || 'Main Auditorium',
    data.room || null, data.room_id || null, data.capacity || 0, data.expected_attendance || null,
    data.registration_required ? 1 : 0, data.registration_capacity || null,
    data.registration_deadline || null, data.contact_member_id || null, data.visibility || 'internal',
    data.notes || null, data.budget_estimate || null, now, workspaceId, id
  );
  addHistory(db, id, userId, 'updated', { title: data.title });
}

function applyTemplate(db, eventId, eventType, startsAt) {
  const tpl = templateFor(eventType);
  tpl.roles.forEach(([role, count]) => {
    db.prepare('INSERT OR IGNORE INTO event_roles (event_id, role_name, needed_count) VALUES (?,?,?)')
      .run(eventId, role, count);
  });
  checklistFor(eventType, startsAt).forEach((item) => {
    db.prepare('INSERT INTO event_checklist (event_id, title, due_at, template_key) VALUES (?,?,?,?)')
      .run(eventId, item.title, item.dueAt, item.templateKey);
  });
}

function addHistory(db, eventId, userId, action, meta) {
  db.prepare('INSERT INTO event_history (event_id, user_id, action, meta_json) VALUES (?,?,?,?)')
    .run(eventId, userId || null, action, JSON.stringify(meta || {}));
}

function setStatus(workspaceId, id, status, userId, extra = {}) {
  const db = getDb();
  const sets = ['status = ?', 'updated_at = ?'];
  const args = [status, new Date().toISOString()];
  if (status === 'approved') { sets.push('approved_by = ?', 'approved_at = ?'); args.push(userId, new Date().toISOString()); }
  if (status === 'cancelled') { sets.push('cancel_reason = ?'); args.push(extra.reason || null); }
  if (status === 'completed' && extra.attendance !== undefined) { sets.push('attendance = ?'); args.push(extra.attendance); }
  args.push(workspaceId, id);
  db.prepare(`UPDATE events SET ${sets.join(', ')} WHERE workspace_id = ? AND id = ?`).run(...args);
  addHistory(db, id, userId, status, extra);
}

function attendanceAverage(workspaceId) {
  const row = getDb().prepare(
    `SELECT AVG(attendance) AS avg FROM (SELECT attendance FROM events
       WHERE workspace_id = ? AND attendance IS NOT NULL AND event_type IN ('Service','Special Service')
       ORDER BY starts_at DESC LIMIT 4)`
  ).get(workspaceId);
  return row && row.avg ? Math.round(row.avg) : 0;
}

function volunteersScheduled(workspaceId) {
  const row = getDb().prepare(
    `SELECT COUNT(*) AS n FROM event_assignments a
       JOIN events e ON e.id = a.event_id
      WHERE e.workspace_id = ? AND e.starts_at >= ? AND a.status = 'confirmed'`
  ).get(workspaceId, new Date().toISOString());
  return row ? row.n : 0;
}

function upcomingCount(workspaceId) {
  const row = getDb().prepare(
    `SELECT COUNT(*) AS n FROM events WHERE workspace_id = ? AND starts_at >= ? AND status != 'cancelled'`
  ).get(workspaceId, new Date().toISOString());
  return row ? row.n : 0;
}

function todayEvents(workspaceId) {
  return forDay(workspaceId, todayKey());
}

function attentionCounts(workspaceId) {
  const db = getDb();
  const now = new Date().toISOString();
  return {
    drafts: db.prepare("SELECT COUNT(*) n FROM events WHERE workspace_id = ? AND status = 'draft'").get(workspaceId).n,
    pending: db.prepare("SELECT COUNT(*) n FROM events WHERE workspace_id = ? AND status = 'pending'").get(workspaceId).n,
    overdueChecklist: db.prepare(
      `SELECT COUNT(*) n FROM event_checklist c JOIN events e ON e.id = c.event_id
        WHERE e.workspace_id = ? AND c.done = 0 AND c.due_at < ?`
    ).get(workspaceId, now).n,
    nextSeven: db.prepare(
      'SELECT COUNT(*) n FROM events WHERE workspace_id = ? AND starts_at >= ? AND starts_at < ? AND status != \'cancelled\''
    ).get(workspaceId, now, new Date(Date.now() + 7 * 86400000).toISOString()).n
  };
}

module.exports = {
  list, get, upcoming, past, between, byMonth, forDay, create, update, setStatus,
  attendanceAverage, volunteersScheduled, upcomingCount, todayEvents, attentionCounts, addHistory
};
