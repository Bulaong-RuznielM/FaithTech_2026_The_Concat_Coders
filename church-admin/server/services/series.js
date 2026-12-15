/*
 * Recurring-series service: stores the series definition and materializes
 * it into concrete `events` rows (idempotent via the
 * UNIQUE(series_id, occurrence_date) index). New occurrences get the type's
 * template roles/checklist; `extendUpcoming` rolls the window forward.
 */
const { getDb } = require('../db');
const recurrence = require('../lib/recurrence');
const { templateFor, checklistFor } = require('../lib/event-templates');

function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function get(workspaceId, id) {
  return getDb().prepare('SELECT * FROM event_series WHERE workspace_id = ? AND id = ?').get(workspaceId, id) || null;
}

function create(workspaceId, userId, data) {
  const db = getDb();
  const res = db.prepare(
    `INSERT INTO event_series
      (workspace_id, title, description, event_type, room_id, freq, weekday, monthly_nth,
       start_time, end_time, starts_on, until, setup_min, teardown_min, expected_attendance, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    workspaceId, data.title, data.description || null, data.event_type, data.room_id || null,
    data.freq, data.weekday ?? null, data.monthlyNth ?? null,
    data.start_time, data.end_time, data.starts_on, data.until || null,
    data.setup_min ?? 30, data.teardown_min ?? 15, data.expected_attendance || null, userId
  );
  return Number(res.lastInsertRowid);
}

function ensureRolesAndChecklist(conn, event) {
  const tpl = templateFor(event.event_type);
  const hasRoles = conn.prepare('SELECT COUNT(*) AS n FROM event_roles WHERE event_id = ?').get(event.id);
  if (!hasRoles || hasRoles.n === 0) {
    tpl.roles.forEach(([role, count]) => {
      conn.prepare('INSERT OR IGNORE INTO event_roles (event_id, role_name, needed_count) VALUES (?,?,?)')
        .run(event.id, role, count);
    });
  }
  const hasChecklist = conn.prepare('SELECT COUNT(*) AS n FROM event_checklist WHERE event_id = ?').get(event.id);
  if (!hasChecklist || hasChecklist.n === 0) {
    checklistFor(event.event_type, event.starts_at).forEach((item) => {
      conn.prepare(
        'INSERT INTO event_checklist (event_id, title, due_at, template_key) VALUES (?,?,?,?)'
      ).run(event.id, item.title, item.dueAt, item.templateKey);
    });
  }
}

// Materialise occurrences for a series between two PHT date keys. Idempotent.
function materialize(workspaceId, seriesId, fromKey, toKey) {
  const db = getDb();
  const series = get(workspaceId, seriesId);
  if (!series) return { created: 0, events: [] };
  const tpl = templateFor(series.event_type);
  const room = series.room_id
    ? db.prepare('SELECT * FROM rooms WHERE id = ? AND workspace_id = ?').get(series.room_id, workspaceId)
    : null;
  const occurrences = recurrence.occurrencesBetween(series, fromKey, toKey);
  const created = [];
  occurrences.forEach((occ) => {
    const setupAt = new Date(new Date(occ.startsAt).getTime() - (series.setup_min || 0) * 60000).toISOString();
    const teardownAt = new Date(new Date(occ.endsAt).getTime() + (series.teardown_min || 0) * 60000).toISOString();
    const now = new Date().toISOString();
    const status = new Date(occ.startsAt).getTime() < Date.now() ? 'completed' : 'published';
    db.prepare(
      `INSERT OR IGNORE INTO events
        (workspace_id, title, description, event_type, category, starts_at, ends_at, all_day,
         setup_at, teardown_at, location, room, room_id, capacity, expected_attendance, status,
         series_id, occurrence_date, visibility, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      workspaceId, series.title, series.description, series.event_type, series.event_type,
      occ.startsAt, occ.endsAt, 0, setupAt, teardownAt,
      room ? room.name : 'Main Auditorium', room ? room.name : null, series.room_id || null,
      room ? room.capacity : 0, series.expected_attendance || null, status,
      series.id, occ.occurrenceDate, 'internal', series.created_by, now, now
    );
    const row = db.prepare('SELECT * FROM events WHERE series_id = ? AND occurrence_date = ?').get(series.id, occ.occurrenceDate);
    if (row) {
      if (!created.some((e) => e.id === row.id)) created.push(row);
      ensureRolesAndChecklist(db, row);
    }
  });
  return { created: created.length, events: created };
}

function extendUpcoming(workspaceId, daysAhead = 84) {
  const db = getDb();
  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const fromKey = addDays(today, -28);
  const toKey = addDays(today, daysAhead);
  const series = db.prepare('SELECT id FROM event_series WHERE workspace_id = ?').all(workspaceId);
  let created = 0;
  series.forEach((s) => {
    const res = materialize(workspaceId, s.id, fromKey, toKey);
    created += res.created;
  });
  return created;
}

function eventsForSeries(workspaceId, seriesId) {
  return getDb().prepare(
    'SELECT * FROM events WHERE workspace_id = ? AND series_id = ? ORDER BY starts_at'
  ).all(workspaceId, seriesId);
}

module.exports = { get, create, materialize, extendUpcoming, eventsForSeries, addDays };
