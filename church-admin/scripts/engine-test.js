/*
 * Pure-module engine tests for recurrence + conflict checks.
 *   node scripts/engine-test.js
 * No server, no real database file.
 */
const assert = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const { occurrencesBetween, occurrenceDateSet, phtDateKey } = require('../server/lib/recurrence');
const { findConflicts, suggestSlots } = require('../server/services/conflicts');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}`);
    console.log(String(err.message).split('\n').map((line) => `     ${line}`).join('\n'));
  }
}

function dayKeys(list) {
  return list.map((o) => o.occurrenceDate);
}

/* ------------------------------------------------------------------ */
/* Recurrence                                                          */
/* ------------------------------------------------------------------ */

test('weekly series crosses a month boundary', () => {
  const series = {
    freq: 'weekly', weekday: 6, monthlyNth: null,
    start_time: '09:00', end_time: '10:30',
    starts_on: '2026-11-07', until: null
  };
  const got = occurrencesBetween(series, '2026-11-20', '2026-12-10');
  assert.deepStrictEqual(dayKeys(got), ['2026-11-21', '2026-11-28', '2026-12-05']);
  assert.strictEqual(got[0].startsAt, '2026-11-21T01:00:00.000Z'); // 09:00 PHT
  assert.strictEqual(got[0].endsAt, '2026-11-21T02:30:00.000Z');
});

test('weekly respects starts_on mid-week', () => {
  const series = {
    freq: 'weekly', weekday: 6, start_time: '09:00', end_time: '10:00',
    starts_on: '2026-11-10', until: null // Tuesday
  };
  assert.deepStrictEqual(dayKeys(occurrencesBetween(series, '2026-11-01', '2026-11-20')), ['2026-11-14']);
});

test('monthly first Saturday of each month', () => {
  const series = {
    freq: 'monthly', weekday: 6, monthlyNth: 1,
    start_time: '09:00', end_time: '10:00',
    starts_on: '2027-01-01', until: null
  };
  assert.deepStrictEqual(
    dayKeys(occurrencesBetween(series, '2027-01-01', '2027-03-31')),
    ['2027-01-02', '2027-02-06', '2027-03-06']
  );
});

test('monthly fourth Monday handles February', () => {
  const series = {
    freq: 'monthly', weekday: 1, monthlyNth: 4,
    start_time: '19:00', end_time: '20:00',
    starts_on: '2027-01-01', until: null
  };
  const got = occurrencesBetween(series, '2027-02-01', '2027-02-28');
  assert.deepStrictEqual(dayKeys(got), ['2027-02-22']);
  assert.strictEqual(new Date(`${got[0].occurrenceDate}T00:00:00Z`).getUTCDay(), 1);
});

test('monthlyNth defaults to first occurrence', () => {
  const series = {
    freq: 'monthly', weekday: 3, monthlyNth: null,
    start_time: '09:00', end_time: '10:00',
    starts_on: '2027-01-01', until: null
  };
  const got = occurrencesBetween(series, '2027-01-01', '2027-02-28');
  assert.deepStrictEqual(dayKeys(got), ['2027-01-06', '2027-02-03']);
});

test('until date is inclusive and stops later occurrences', () => {
  const series = {
    freq: 'weekly', weekday: 6, start_time: '09:00', end_time: '10:30',
    starts_on: '2026-11-07', until: '2026-12-05'
  };
  const got = occurrencesBetween(series, '2026-11-01', '2026-12-31');
  assert.deepStrictEqual(
    dayKeys(got),
    ['2026-11-07', '2026-11-14', '2026-11-21', '2026-11-28', '2026-12-05']
  );
});

test('PHT wall time converts to UTC (09:00 -> 01:00Z, 23:30 -> 15:30Z)', () => {
  const series = {
    freq: 'weekly', weekday: 0, start_time: '09:00', end_time: '10:00',
    starts_on: '2027-03-07', until: null
  };
  const [morning] = occurrencesBetween(series, '2027-03-07', '2027-03-07');
  assert.strictEqual(morning.startsAt, '2027-03-07T01:00:00.000Z');
  assert.strictEqual(morning.endsAt, '2027-03-07T02:00:00.000Z');

  const late = { ...series, start_time: '23:30', end_time: '00:30' };
  const [overnight] = occurrencesBetween(late, '2027-03-07', '2027-03-07');
  assert.strictEqual(overnight.startsAt, '2027-03-07T15:30:00.000Z');
  assert.strictEqual(overnight.endsAt, '2027-03-07T16:30:00.000Z'); // next PHT day
});

test('phtDateKey renders the Manila calendar date', () => {
  assert.strictEqual(phtDateKey('2026-12-02T17:00:00.000Z'), '2026-12-03'); // 01:00 PHT
  assert.strictEqual(phtDateKey('2026-12-02T15:59:00.000Z'), '2026-12-02'); // 23:59 PHT
  assert.strictEqual(phtDateKey('not-a-date'), null);
});

test('occurrenceDateSet returns a Set of date keys', () => {
  const series = {
    freq: 'weekly', weekday: 0, start_time: '09:00', end_time: '10:00',
    starts_on: '2027-03-07', until: null
  };
  const set = occurrenceDateSet(series, '2027-03-01', '2027-03-31');
  assert.ok(set instanceof Set);
  assert.deepStrictEqual([...set], ['2027-03-07', '2027-03-14', '2027-03-21', '2027-03-28']);
});

test('empty range returns []', () => {
  const series = {
    freq: 'weekly', weekday: 6, start_time: '09:00', end_time: '10:00',
    starts_on: '2027-03-01', until: null
  };
  assert.deepStrictEqual(occurrencesBetween(series, '2027-03-10', '2027-03-01'), []);
  assert.deepStrictEqual(occurrencesBetween(series, '2027-02-01', '2027-02-28'), []);
});

/* ------------------------------------------------------------------ */
/* Conflicts                                                           */
/* ------------------------------------------------------------------ */

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE rooms (
      id INTEGER PRIMARY KEY,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 0,
      buffer_min INTEGER NOT NULL DEFAULT 30
    );
    CREATE TABLE events (
      id INTEGER PRIMARY KEY,
      workspace_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      setup_at TEXT,
      teardown_at TEXT,
      room_id INTEGER,
      expected_attendance INTEGER,
      status TEXT NOT NULL DEFAULT 'draft'
    );
    CREATE TABLE members (
      id INTEGER PRIMARY KEY,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL
    );
    CREATE TABLE event_roles (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL,
      role_name TEXT NOT NULL,
      needed_count INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE event_assignments (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL,
      member_id INTEGER NOT NULL,
      role_name TEXT NOT NULL DEFAULT 'Volunteer',
      status TEXT NOT NULL DEFAULT 'invited'
    );
    CREATE TABLE event_checklist (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      due_at TEXT,
      done INTEGER NOT NULL DEFAULT 0
    );
  `);
  return db;
}

function addEvent(db, row) {
  const e = {
    workspace_id: 1,
    setup_at: null,
    teardown_at: null,
    room_id: null,
    expected_attendance: null,
    status: 'upcoming',
    ...row
  };
  db.prepare(
    `INSERT INTO events (id, workspace_id, title, starts_at, ends_at, setup_at, teardown_at, room_id, expected_attendance, status)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(e.id, e.workspace_id, e.title, e.starts_at, e.ends_at, e.setup_at, e.teardown_at, e.room_id, e.expected_attendance, e.status);
  return e;
}

function proposed(overrides) {
  return {
    title: 'Proposed Event',
    starts_at: '2027-03-07T02:00:00.000Z',
    ends_at: '2027-03-07T04:00:00.000Z',
    setup_at: null,
    teardown_at: null,
    room_id: null,
    expected_attendance: null,
    status: 'upcoming',
    ...overrides
  };
}

function seed(db) {
  db.prepare('INSERT INTO rooms (id, workspace_id, name, capacity, buffer_min) VALUES (?,?,?,?,?)')
    .run(1, 1, 'Main Auditorium', 100, 30);
  db.prepare('INSERT INTO rooms (id, workspace_id, name, capacity, buffer_min) VALUES (?,?,?,?,?)')
    .run(2, 1, 'Fellowship Hall', 50, 0);
  db.prepare('INSERT INTO rooms (id, workspace_id, name, capacity, buffer_min) VALUES (?,?,?,?,?)')
    .run(3, 2, 'Other Workspace Room', 10, 0);

  // Sunday 09:00-11:00 PHT
  addEvent(db, {
    id: 1, title: 'Sunday Service', room_id: 1,
    starts_at: '2027-03-07T01:00:00.000Z', ends_at: '2027-03-07T03:00:00.000Z'
  });
  // Stale row from another workspace pointing at the same room id.
  addEvent(db, {
    id: 31, workspace_id: 2, title: 'Foreign Workspace Event', room_id: 1,
    starts_at: '2027-03-07T02:00:00.000Z', ends_at: '2027-03-07T04:00:00.000Z'
  });

  // Volunteer overlap pair on a quiet week in March.
  addEvent(db, {
    id: 10, title: 'Youth Night',
    starts_at: '2027-03-14T10:00:00.000Z', ends_at: '2027-03-14T12:00:00.000Z'
  });
  addEvent(db, {
    id: 11, title: 'Worship Rehearsal',
    starts_at: '2027-03-14T10:30:00.000Z', ends_at: '2027-03-14T11:30:00.000Z'
  });

  db.prepare('INSERT INTO members (id, workspace_id, name) VALUES (?,?,?)').run(1, 1, 'Ada Lovelace');
  db.prepare('INSERT INTO members (id, workspace_id, name) VALUES (?,?,?)').run(2, 1, 'Ben Cruz');
  // Foreign-workspace member must never leak in.
  db.prepare('INSERT INTO members (id, workspace_id, name) VALUES (?,?,?)').run(3, 2, 'Foreign Member');

  db.prepare('INSERT INTO event_assignments (id, event_id, member_id, role_name, status) VALUES (?,?,?,?,?)')
    .run(1, 10, 1, 'Greeter', 'confirmed');
  db.prepare('INSERT INTO event_assignments (id, event_id, member_id, role_name, status) VALUES (?,?,?,?,?)')
    .run(2, 10, 2, 'Usher', 'confirmed');
  db.prepare('INSERT INTO event_assignments (id, event_id, member_id, role_name, status) VALUES (?,?,?,?,?)')
    .run(3, 11, 1, 'Singer', 'confirmed');
  db.prepare('INSERT INTO event_assignments (id, event_id, member_id, role_name, status) VALUES (?,?,?,?,?)')
    .run(4, 11, 3, 'Singer', 'invited');
}

test('room: overlapping event is a blocking conflict', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({ room_id: 1, starts_at: '2027-03-07T02:00:00.000Z', ends_at: '2027-03-07T04:00:00.000Z' })
  });
  const room = findings.filter((f) => f.type === 'room');
  assert.strictEqual(room.length, 1);
  assert.strictEqual(room[0].severity, 'block');
  assert.strictEqual(room[0].eventId, 1);
  assert.match(room[0].message, /Sunday Service/);
  assert.match(room[0].message, /09:00/);
});

test('room: non-overlapping event is clean', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({ room_id: 1, starts_at: '2027-03-07T06:00:00.000Z', ends_at: '2027-03-07T08:00:00.000Z' })
  });
  assert.deepStrictEqual(findings, []);
});

test('room: booking inside the buffer window blocks', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({ room_id: 1, starts_at: '2027-03-07T03:15:00.000Z', ends_at: '2027-03-07T04:15:00.000Z' })
  });
  const room = findings.filter((f) => f.type === 'room');
  assert.strictEqual(room.length, 1);
  assert.match(room[0].message, /30 min buffer/);
});

test('room: exactly buffer distance apart is allowed', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({ room_id: 1, starts_at: '2027-03-07T03:30:00.000Z', ends_at: '2027-03-07T04:30:00.000Z' })
  });
  assert.deepStrictEqual(findings, []);
});

test('room: setup/teardown extends the effective interval', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({
      room_id: 1,
      starts_at: '2027-03-07T05:00:00.000Z',
      ends_at: '2027-03-07T07:00:00.000Z',
      setup_at: '2027-03-07T02:30:00.000Z' // reaches into the service + buffer
    })
  });
  assert.strictEqual(findings.filter((f) => f.type === 'room').length, 1);
});

test('room: event.id is excluded when editing itself', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({
      id: 1, room_id: 1,
      starts_at: '2027-03-07T01:00:00.000Z',
      ends_at: '2027-03-07T03:00:00.000Z'
    })
  });
  assert.deepStrictEqual(findings, []);
});

test('room: workspace_id filter excludes foreign events', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({ room_id: 1, starts_at: '2027-03-07T02:00:00.000Z', ends_at: '2027-03-07T04:00:00.000Z' })
  });
  const ids = findings.filter((f) => f.type === 'room').map((f) => f.eventId);
  assert.deepStrictEqual(ids, [1]);
});

test('capacity: over-capacity warns', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({
      room_id: 1,
      expected_attendance: 120,
      starts_at: '2027-03-14T01:00:00.000Z',
      ends_at: '2027-03-14T03:00:00.000Z'
    })
  });
  const cap = findings.filter((f) => f.type === 'capacity');
  assert.strictEqual(cap.length, 1);
  assert.strictEqual(cap[0].severity, 'warn');
  assert.match(cap[0].message, /120/);
  assert.match(cap[0].message, /100/);
});

test('capacity: within capacity is clean', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({
      room_id: 1,
      expected_attendance: 80,
      starts_at: '2027-03-14T01:00:00.000Z',
      ends_at: '2027-03-14T03:00:00.000Z'
    })
  });
  assert.deepStrictEqual(findings, []);
});

test('volunteer: double-booked member is reported with the other event', () => {
  const db = makeDb();
  seed(db);
  const event = db.prepare('SELECT * FROM events WHERE id = 10').get();
  const findings = findConflicts(db, { workspaceId: 1, event, excludeId: 10 });
  const vol = findings.filter((f) => f.type === 'volunteer');
  assert.strictEqual(vol.length, 1);
  assert.strictEqual(vol[0].eventId, 11);
  assert.match(vol[0].message, /Ada Lovelace/);
  assert.match(vol[0].message, /Worship Rehearsal/);
  assert.doesNotMatch(vol[0].message, /Ben Cruz/);
  assert.doesNotMatch(vol[0].message, /Foreign Member/);

  // event.id works as the self-exclusion fallback when excludeId is omitted.
  const viaId = findConflicts(db, { workspaceId: 1, event });
  assert.strictEqual(viaId.filter((f) => f.type === 'volunteer').length, 1);
});

test('roles + checklist: imminent event surfaces staffing and overdue items', () => {
  const db = makeDb();
  seed(db);
  const starts = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const ends = new Date(starts.getTime() + 2 * 60 * 60 * 1000);
  addEvent(db, {
    id: 20, title: 'Midweek Gathering',
    starts_at: starts.toISOString(), ends_at: ends.toISOString()
  });
  db.prepare('INSERT INTO event_roles (id, event_id, role_name, needed_count) VALUES (?,?,?,?)')
    .run(1, 20, 'Greeter', 2);
  db.prepare('INSERT INTO event_roles (id, event_id, role_name, needed_count) VALUES (?,?,?,?)')
    .run(2, 20, 'Usher', 1);
  db.prepare('INSERT INTO event_assignments (id, event_id, member_id, role_name, status) VALUES (?,?,?,?,?)')
    .run(10, 20, 1, 'Greeter', 'confirmed');
  db.prepare('INSERT INTO event_assignments (id, event_id, member_id, role_name, status) VALUES (?,?,?,?,?)')
    .run(11, 20, 2, 'Usher', 'invited'); // not confirmed

  db.prepare('INSERT INTO event_checklist (id, event_id, title, due_at, done) VALUES (?,?,?,?,?)')
    .run(1, 20, 'Print bulletins', new Date(Date.now() - 2 * 86400000).toISOString(), 0);
  db.prepare('INSERT INTO event_checklist (id, event_id, title, due_at, done) VALUES (?,?,?,?,?)')
    .run(2, 20, 'Arrange chairs', new Date(Date.now() - 86400000).toISOString(), 0);
  db.prepare('INSERT INTO event_checklist (id, event_id, title, due_at, done) VALUES (?,?,?,?,?)')
    .run(3, 20, 'Already handled', new Date(Date.now() - 86400000).toISOString(), 1);

  const findings = findConflicts(db, { workspaceId: 1, event: { title: 'Midweek Gathering', starts_at: starts.toISOString(), ends_at: ends.toISOString(), status: 'upcoming' }, excludeId: 20 });

  const roles = findings.filter((f) => f.type === 'roles');
  assert.strictEqual(roles.length, 2);
  assert.ok(roles.every((f) => f.severity === 'info'));
  assert.ok(roles.some((f) => /"Greeter" still needs 1/.test(f.message)));
  assert.ok(roles.some((f) => /"Usher" still needs 1/.test(f.message)));

  const checks = findings.filter((f) => f.type === 'checklist');
  assert.strictEqual(checks.length, 1);
  assert.match(checks[0].message, /2 overdue checklist items/);
  assert.match(checks[0].message, /Print bulletins/);
  assert.doesNotMatch(checks[0].message, /Already handled/);
});

test('clean event returns []', () => {
  const db = makeDb();
  seed(db);
  const findings = findConflicts(db, {
    workspaceId: 1,
    event: proposed({
      room_id: 2,
      expected_attendance: 20,
      starts_at: '2027-03-07T06:00:00.000Z',
      ends_at: '2027-03-07T08:00:00.000Z'
    })
  });
  assert.deepStrictEqual(findings, []);
});

/* ------------------------------------------------------------------ */
/* suggestSlots                                                        */
/* ------------------------------------------------------------------ */

test('suggestSlots returns [] without a room', () => {
  const db = makeDb();
  seed(db);
  assert.deepStrictEqual(suggestSlots(db, { workspaceId: 1, roomId: null, durationMin: 60, fromDateKey: '2027-03-07' }), []);
});

test('suggestSlots skips the booked window and its buffer', () => {
  const db = makeDb();
  seed(db);
  const slots = suggestSlots(db, {
    workspaceId: 1, roomId: 1, durationMin: 60, fromDateKey: '2027-03-07', days: 1
  });
  assert.strictEqual(slots.length, 3);
  assert.strictEqual(slots[0].startsAt, '2027-03-07T03:30:00.000Z'); // 11:30 PHT, after 11:00 + 30m
  assert.strictEqual(slots[0].endsAt, '2027-03-07T04:30:00.000Z');
  assert.strictEqual(slots[0].label, 'Sun, Mar 7 · 11:30');

  const bookedStart = Date.parse('2027-03-07T01:00:00.000Z');
  const bookedEnd = Date.parse('2027-03-07T03:00:00.000Z');
  for (const slot of slots) {
    const s = Date.parse(slot.startsAt);
    const e = Date.parse(slot.endsAt);
    assert.ok(s >= bookedEnd || e <= bookedStart, `slot ${slot.label} overlaps booking`);
  }
  // Suggestions must not overlap each other either.
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = [Date.parse(slots[i].startsAt), Date.parse(slots[i].endsAt)];
      const b = [Date.parse(slots[j].startsAt), Date.parse(slots[j].endsAt)];
      assert.ok(a[0] >= b[1] || a[1] <= b[0], 'suggested slots overlap');
    }
  }
});

test('suggestSlots rolls to the next day when a room is fully booked', () => {
  const db = makeDb();
  seed(db);
  addEvent(db, {
    id: 40, title: 'All Day Setup', room_id: 1,
    starts_at: '2027-03-08T00:00:00.000Z', ends_at: '2027-03-08T13:00:00.000Z' // 08:00-21:00 PHT
  });
  const slots = suggestSlots(db, {
    workspaceId: 1, roomId: 1, durationMin: 60, fromDateKey: '2027-03-08', days: 2
  });
  assert.strictEqual(slots.length, 3);
  assert.strictEqual(slots[0].label, 'Tue, Mar 9 · 08:00');
  assert.strictEqual(slots[0].startsAt, '2027-03-09T00:00:00.000Z');
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
