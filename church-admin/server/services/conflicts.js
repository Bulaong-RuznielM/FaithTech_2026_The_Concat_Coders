/*
 * Read-only scheduling checks: conflicts for a proposed/edited event and
 * free-room suggestions. All timestamps in the DB are ISO UTC instants;
 * messages and slot labels are rendered in Asia/Manila (fixed UTC+8).
 */

const { phtDateKey } = require('../lib/recurrence');

const DAY_MS = 24 * 60 * 60 * 1000;
const PHT_OFFSET_MIN = 8 * 60;
const SLOT_STEP_MIN = 30;
const OPEN_MIN = 8 * 60; // 08:00 PHT
const CLOSE_MIN = 21 * 60; // 21:00 PHT
const UPCOMING_WINDOW_MS = 7 * DAY_MS;
const MAX_SLOTS = 3;

const PHT_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

// SQLite may hand back 'YYYY-MM-DD HH:MM:SS' (UTC) from datetime(); normalise it.
function toMs(value) {
  if (value == null || value === '') return null;
  let raw = value instanceof Date ? value.toISOString() : String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)) {
    raw = `${raw.replace(' ', 'T')}Z`;
  }
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

function iso(ms) {
  return new Date(ms).toISOString();
}

function phtParts(value) {
  const ms = toMs(value);
  if (ms === null) return null;
  const out = {};
  for (const part of PHT_PARTS.formatToParts(new Date(ms))) out[part.type] = part.value;
  return out;
}

// e.g. "Wed, Dec 2 · 14:00"
function formatPht(value) {
  const p = phtParts(value);
  if (!p) return '—';
  return `${p.weekday}, ${p.month} ${Number(p.day)} · ${p.hour}:${p.minute}`;
}

function phtTime(value) {
  const p = phtParts(value);
  return p ? `${p.hour}:${p.minute}` : '—';
}

function phtRange(startIso, endIso) {
  return `${formatPht(startIso)}–${phtTime(endIso)}`;
}

function parseDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key == null ? '' : key));
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return ms;
}

function dayKey(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

// PHT wall time (minutes from midnight) on a date key -> epoch ms.
function phtWallMs(baseDayMs, minutes) {
  return baseDayMs + (minutes - PHT_OFFSET_MIN) * 60 * 1000;
}

// [setup_at || starts_at, teardown_at || ends_at], optionally padded by buffer.
function effectiveWindow(row, bufferMin = 0) {
  const start = toMs(row.setup_at) ?? toMs(row.starts_at);
  const end = toMs(row.teardown_at) ?? toMs(row.ends_at);
  if (start === null || end === null) return null;
  const pad = bufferMin * 60 * 1000;
  return { start: start - pad, end: end + pad };
}

function overlaps(a, b) {
  return a.start < b.end && a.end > b.start;
}

function getRoom(db, workspaceId, roomId) {
  if (roomId == null) return null;
  return db.prepare(
    'SELECT id, name, capacity, buffer_min FROM rooms WHERE workspace_id = ? AND id = ?'
  ).get(workspaceId, roomId) || null;
}

function roomConflicts(db, workspaceId, event, selfId) {
  const roomId = event.room_id;
  if (roomId == null) return [];
  const room = getRoom(db, workspaceId, roomId);
  const buffer = room ? Math.max(0, Number(room.buffer_min) || 0) : 0;
  const proposed = effectiveWindow(event);
  if (!proposed) return [];

  // SQL pre-filter to the only window that can overlap (the precise
  // buffer-aware check still runs in JS below); bounds are supersets of
  // effectiveWindow() so no true clash is filtered out.
  const padMs = buffer * 60 * 1000;
  const rows = db.prepare(
    `SELECT id, title, starts_at, ends_at, setup_at, teardown_at
       FROM events
      WHERE workspace_id = ? AND room_id = ? AND status <> 'cancelled'
        AND (? IS NULL OR id <> ?)
        AND COALESCE(setup_at, starts_at) < ? AND COALESCE(teardown_at, ends_at) > ?
      ORDER BY starts_at`
  ).all(workspaceId, roomId, selfId, selfId, iso(proposed.end + padMs), iso(proposed.start - padMs));

  const findings = [];
  for (const row of rows) {
    const other = effectiveWindow(row, buffer);
    if (!other || !overlaps(proposed, other)) continue;
    const roomName = room ? room.name : 'the selected room';
    const bufferNote = buffer > 0 ? ` (${buffer} min buffer)` : '';
    findings.push({
      type: 'room',
      severity: 'block',
      message: `Room clash: "${row.title}" is already in ${roomName} on ${phtRange(row.starts_at, row.ends_at)}${bufferNote}.`,
      eventId: row.id,
      eventTitle: row.title,
      startAt: row.starts_at
    });
  }
  return findings;
}

function capacityConflicts(db, workspaceId, event) {
  if (event.room_id == null) return [];
  const room = getRoom(db, workspaceId, event.room_id);
  if (!room) return [];
  const expected = Number(event.expected_attendance);
  const capacity = Number(room.capacity);
  if (!Number.isFinite(expected) || !Number.isFinite(capacity) || expected <= capacity) return [];
  return [{
    type: 'capacity',
    severity: 'warn',
    message: `Expected attendance (${expected}) exceeds ${room.name}'s capacity (${capacity}).`
  }];
}

function volunteerConflicts(db, workspaceId, event, selfId) {
  if (selfId == null) return [];
  const startsMs = toMs(event.starts_at);
  const endsMs = toMs(event.ends_at);
  if (startsMs === null || endsMs === null) return [];

  const assigned = db.prepare(
    `SELECT DISTINCT m.id AS member_id, m.name
       FROM event_assignments a
       JOIN members m ON m.id = a.member_id AND m.workspace_id = ?
       JOIN events e ON e.id = a.event_id
      WHERE e.workspace_id = ? AND a.event_id = ?
      ORDER BY m.name COLLATE NOCASE`
  ).all(workspaceId, workspaceId, selfId);
  if (!assigned.length) return [];

  // One query for every other overlapping event of every assigned member
  // (previously one query per member). Time bounds are normalized ISO
  // strings; the JS grouping below preserves the same findings.
  const rows = db.prepare(
    `SELECT DISTINCT e.id, e.title, e.starts_at, e.ends_at, m.id AS member_id, m.name AS member_name
       FROM event_assignments a
       JOIN events e ON e.id = a.event_id
       JOIN members m ON m.id = a.member_id AND m.workspace_id = ?
      WHERE e.workspace_id = ? AND e.id <> ?
        AND e.status <> 'cancelled'
        AND e.starts_at < ? AND e.ends_at > ?
        AND a.member_id IN (SELECT member_id FROM event_assignments WHERE event_id = ?)
      ORDER BY e.starts_at, m.name COLLATE NOCASE`
  ).all(workspaceId, workspaceId, selfId, iso(endsMs), iso(startsMs), selfId);

  const byEvent = new Map();
  for (const row of rows) {
    if (!byEvent.has(row.id)) byEvent.set(row.id, { event: row, names: [] });
    byEvent.get(row.id).names.push(row.member_name);
  }

  const findings = [];
  for (const { event: other, names } of byEvent.values()) {
    const who = names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const verb = names.length === 1 ? 'is' : 'are';
    findings.push({
      type: 'volunteer',
      severity: 'warn',
      message: `${who} ${verb} also assigned to "${other.title}" on ${phtRange(other.starts_at, other.ends_at)}.`,
      eventId: other.id,
      eventTitle: other.title,
      startAt: other.starts_at
    });
  }
  return findings;
}

function rolesConflicts(db, workspaceId, event, selfId, startsMs, now) {
  if (selfId == null || startsMs === null) return [];
  if (startsMs < now || startsMs > now + UPCOMING_WINDOW_MS) return [];

  const rows = db.prepare(
    `SELECT r.role_name, r.needed_count,
            SUM(CASE WHEN a.status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed
       FROM event_roles r
       JOIN events e ON e.id = r.event_id
       LEFT JOIN event_assignments a
              ON a.event_id = r.event_id AND a.role_name = r.role_name
      WHERE e.workspace_id = ? AND r.event_id = ?
      GROUP BY r.id, r.role_name, r.needed_count
      ORDER BY r.role_name COLLATE NOCASE`
  ).all(workspaceId, selfId);

  const findings = [];
  for (const row of rows) {
    const needed = Number(row.needed_count) || 0;
    const confirmed = Number(row.confirmed) || 0;
    if (confirmed >= needed) continue;
    const missing = needed - confirmed;
    findings.push({
      type: 'roles',
      severity: 'info',
      message: `"${row.role_name}" still needs ${missing} confirmed volunteer${missing === 1 ? '' : 's'} (${confirmed} of ${needed}).`,
      eventId: selfId,
      eventTitle: event.title
    });
  }
  return findings;
}

function checklistConflicts(db, workspaceId, event, selfId, startsMs, now) {
  if (selfId == null || startsMs === null) return [];
  if (startsMs < now || startsMs > now + UPCOMING_WINDOW_MS) return [];

  const rows = db.prepare(
    `SELECT c.title, c.due_at
       FROM event_checklist c
       JOIN events e ON e.id = c.event_id
      WHERE e.workspace_id = ? AND c.event_id = ?
        AND c.done = 0 AND c.due_at IS NOT NULL AND c.due_at <> ''`
  ).all(workspaceId, selfId);

  const overdue = rows.filter((row) => {
    const due = toMs(row.due_at);
    return due !== null && due < now;
  });
  if (!overdue.length) return [];

  const names = overdue.map((row) => row.title).slice(0, 3).join(', ');
  const more = overdue.length > 3 ? `, +${overdue.length - 3} more` : '';
  return [{
    type: 'checklist',
    severity: 'info',
    message: `${overdue.length} overdue checklist item${overdue.length === 1 ? '' : 's'}: ${names}${more}.`,
    eventId: selfId,
    eventTitle: event.title
  }];
}

function findConflicts(db, { workspaceId, event, excludeId, summaryOnly = false } = {}) {
  if (!db || !event) throw new TypeError('findConflicts requires a db and an event');
  if (event.status === 'cancelled') return [];

  const selfId = excludeId ?? event.id ?? null;
  const now = Date.now();
  const startsMs = toMs(event.starts_at);

  const findings = [
    ...roomConflicts(db, workspaceId, event, selfId),
    ...capacityConflicts(db, workspaceId, event),
    ...volunteerConflicts(db, workspaceId, event, selfId)
  ];
  // summaryOnly callers (event list, calendar) display counts excluding
  // info-severity findings, so skip the two extra per-event queries there.
  if (!summaryOnly) {
    findings.push(
      ...rolesConflicts(db, workspaceId, event, selfId, startsMs, now),
      ...checklistConflicts(db, workspaceId, event, selfId, startsMs, now)
    );
  }
  return findings;
}

function suggestSlots(db, { workspaceId, roomId, durationMin, fromDateKey, days = 14 } = {}) {
  if (!db) throw new TypeError('suggestSlots requires a db');
  if (roomId == null) return [];
  const room = getRoom(db, workspaceId, roomId);
  if (!room) return [];

  const duration = Number(durationMin) > 0 ? Math.round(Number(durationMin)) : 60;
  const dayCount = Math.min(60, Math.max(1, Math.round(Number(days) || 14)));
  const fromMs = parseDayKey(fromDateKey) ?? parseDayKey(phtDateKey(new Date()));
  if (fromMs === null) return [];

  const buffer = Math.max(0, Number(room.buffer_min) || 0);
  const padMs = buffer * 60 * 1000;
  const bookings = db.prepare(
    `SELECT starts_at, ends_at, setup_at, teardown_at
       FROM events
      WHERE workspace_id = ? AND room_id = ? AND status <> 'cancelled'
        AND COALESCE(setup_at, starts_at) < ? AND COALESCE(teardown_at, ends_at) > ?`
  ).all(workspaceId, roomId, iso(fromMs + dayCount * DAY_MS + padMs), iso(fromMs - padMs))
    .map((row) => effectiveWindow(row, buffer))
    .filter(Boolean);

  const slots = [];
  for (let day = 0; day < dayCount; day++) {
    const baseMs = fromMs + day * DAY_MS;
    for (let startMin = OPEN_MIN; startMin + duration <= CLOSE_MIN; startMin += SLOT_STEP_MIN) {
      const start = phtWallMs(baseMs, startMin);
      const end = start + duration * 60 * 1000;
      if (start <= Date.now()) continue;
      const window = { start, end };
      if (bookings.some((booked) => overlaps(window, booked))) continue;
      // Don't hand back three slots that all overlap each other.
      if (slots.some((slot) => overlaps(window, slot))) continue;

      const startsAt = iso(start);
      slots.push({ start, end, startsAt, endsAt: iso(end), label: formatPht(startsAt) });
      if (slots.length === MAX_SLOTS) {
        return slots.map(({ startsAt: s, endsAt: e, label }) => ({ startsAt: s, endsAt: e, label }));
      }
    }
  }
  return slots.map(({ startsAt, endsAt, label }) => ({ startsAt, endsAt, label }));
}

module.exports = { findConflicts, suggestSlots, formatPht };
