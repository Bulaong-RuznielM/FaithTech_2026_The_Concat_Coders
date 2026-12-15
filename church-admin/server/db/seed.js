/*
 * Demo content factory: builds a complete workspace (admin user, 40 members,
 * rooms, recurring series materialized 28 days back to 56 days ahead, one-off
 * events incl. a deliberate room conflict, announcements, tasks, notes).
 * Used by `npm run seed/reset` (CLI at the bottom) and by signup
 * (createWorkspace) and first-boot seeding (resetDemo via app.js).
 */
const { getDb, tx } = require('./index');
const { hashPassword } = require('../auth/password');
const { todayKey } = require('../lib/format');
const { templateFor, checklistFor } = require('../lib/event-templates');
const recurrence = require('../lib/recurrence');
const config = require('../config');

// ---- helpers ---------------------------------------------------------------
const FIRST = ['Sarah', 'Daniel', 'Grace', 'Miguel', 'Angela', 'Joshua', 'Nicole', 'Paolo', 'Kristine', 'Marlon',
  'Hannah', 'Jerome', 'Bea', 'Carlo', 'Liza', 'Rafael', 'Mika', 'Ivan', 'Patricia', 'Emmanuel',
  'Joanna', 'Diego', 'Ruth', 'Samuel', 'Camille', 'Noel', 'Trisha', 'Ben', 'Alyssa', 'Gabriel',
  'Mae', 'Enrico', 'Clarisse', 'Timothy', 'Jasmine', 'Victor', 'Lorraine', 'Francis', 'Abigail', 'Nathan'];
const LAST = ['Cruz', 'Santos', 'Reyes', 'Garcia', 'Mendoza', 'Bautista', 'Ramos', 'Villanueva', 'Aquino', 'Castillo',
  'Domingo', 'Navarro', 'Torres', 'Flores', 'Gonzales', 'Rivera', 'del Rosario', 'Fernandez', 'Salazar', 'Mercado'];
const GROUPS = ['Worship', 'Youth', 'Ushers', 'Media', 'Kids', 'Admin', 'Outreach'];
const ROLES = ['Member', 'Member', 'Member', 'Volunteer', 'Volunteer', 'Leader'];

const ROOMS = [
  ['Main Auditorium', 700, 30], ['Youth Hall', 120, 30], ['Fellowship Hall', 80, 30],
  ['Prayer Room', 60, 15], ['Conference Room', 24, 15]
];

function phtIso(y, m, d, h = 9, min = 0) {
  return new Date(Date.UTC(y, m - 1, d, h - 8, min, 0)).toISOString();
}

function addDays(base, days) {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function toKey(d) {
  return new Date(d).toISOString().slice(0, 10);
}

function phtToday() {
  const [y, m, d] = todayKey().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function phtKeyOf(iso) {
  return new Date(new Date(iso).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function pick(arr, i) { return arr[i % arr.length]; }

function insertRooms(conn, workspaceId) {
  ROOMS.forEach(([name, capacity, buffer]) => {
    conn.prepare('INSERT OR IGNORE INTO rooms (workspace_id, name, capacity, buffer_min) VALUES (?,?,?,?)')
      .run(workspaceId, name, capacity, buffer);
  });
}

function roomId(conn, workspaceId, name) {
  const row = conn.prepare('SELECT id FROM rooms WHERE workspace_id = ? AND name = ?').get(workspaceId, name);
  return row ? row.id : null;
}

// ---- content ---------------------------------------------------------------
function seedContent(conn, workspaceId, userId, opts = {}) {
  const church = opts.churchName || config.churchName;
  const adminName = opts.adminName || 'Sarah Cruz';
  const now = new Date();
  const today = phtToday();

  // Members
  const members = [];
  for (let i = 0; i < 40; i++) {
    const name = `${pick(FIRST, i + 3)} ${pick(LAST, i + 7)}`;
    const group = GROUPS[i % GROUPS.length];
    const role = ROLES[i % ROLES.length];
    const joined = phtIso(2023 + (i % 3), 1 + (i % 12), 1 + (i % 27));
    const status = i % 11 === 0 ? 'inactive' : 'active';
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`;
    const phone = `0917 ${String(2000000 + i * 13579).slice(0, 3)} ${String(4000 + i * 37).slice(0, 4)}`;
    const res = conn.prepare(
      'INSERT INTO members (workspace_id, name, email, phone, role, group_name, joined_at, status) VALUES (?,?,?,?,?,?,?,?)'
    ).run(workspaceId, name, email, phone, role, group, joined, status);
    members.push({ id: Number(res.lastInsertRowid), name, group, role });
  }

  insertRooms(conn, workspaceId);
  const byGroup = (group) => members.filter((m) => m.group === group && m.status !== 'inactive');

  function addEvent(data) {
    const tpl = templateFor(data.event_type);
    const roomName = data.room || tpl.room;
    const rid = data.room_id !== undefined ? data.room_id : roomId(conn, workspaceId, roomName);
    const capacity = data.capacity !== undefined ? data.capacity : (rid ? ROOMS.find((r) => r[0] === roomName)?.[1] || 0 : 0);
    const start = new Date(data.starts_at);
    const end = new Date(data.ends_at);
    const setup = data.setup_at || new Date(start.getTime() - (data.setup_min ?? 30) * 60000).toISOString();
    const teardown = data.teardown_at || new Date(end.getTime() + (data.teardown_min ?? 15) * 60000).toISOString();
    const status = data.status || (start.getTime() < now.getTime() ? 'completed' : 'published');
    const res = conn.prepare(
      `INSERT INTO events
        (workspace_id, title, description, event_type, category, starts_at, ends_at, all_day,
         setup_at, teardown_at, location, room, room_id, capacity, expected_attendance, attendance,
         status, series_id, occurrence_date, visibility, notes, created_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      workspaceId, data.title, data.description || null, data.event_type, data.event_type,
      data.starts_at, data.ends_at, data.all_day ? 1 : 0, setup, teardown,
      data.location || roomName, roomName, rid, capacity,
      data.expected_attendance ?? null, data.attendance ?? null, status,
      data.series_id || null, data.occurrence_date || null,
      data.visibility || 'internal', data.notes || null, userId,
      new Date().toISOString(), new Date().toISOString()
    );
    const id = Number(res.lastInsertRowid);
    tpl.roles.forEach(([role, count]) => {
      conn.prepare('INSERT OR IGNORE INTO event_roles (event_id, role_name, needed_count) VALUES (?,?,?)')
        .run(id, role, count);
    });
    checklistFor(data.event_type, data.starts_at).forEach((item) => {
      conn.prepare('INSERT INTO event_checklist (event_id, title, due_at, template_key) VALUES (?,?,?,?)')
        .run(id, item.title, item.dueAt, item.templateKey);
    });
    if (status === 'completed') {
      conn.prepare('UPDATE event_checklist SET done = 1 WHERE event_id = ?').run(id);
    }
    for (let i = 0; i < 4; i++) {
      conn.prepare('INSERT INTO event_history (event_id, user_id, action, meta_json) VALUES (?,?,?,?)')
        .run(id, userId, 'created', JSON.stringify({ title: data.title, status }));
    }
    return id;
  }

  // Series
  const seriesDefs = [
    {
      title: 'Sunday Service', type: 'Service', room: 'Main Auditorium', freq: 'weekly', weekday: 0,
      start: '09:00', end: '11:00', expected: 620, setup: 30, teardown: 15,
      description: 'Weekly worship gathering with kids ministry and coffee after the service.'
    },
    {
      title: 'Youth Night', type: 'Youth', room: 'Youth Hall', freq: 'weekly', weekday: 3,
      start: '18:30', end: '20:30', expected: 90, setup: 15, teardown: 15,
      description: 'Games, worship and a short talk for grades 7 to 12.'
    },
    {
      title: 'Prayer Meeting', type: 'Prayer', room: 'Prayer Room', freq: 'weekly', weekday: 5,
      start: '19:00', end: '20:00', expected: 30, setup: 10, teardown: 10,
      description: 'A quiet hour of guided prayer for the church and the city.'
    },
    {
      title: 'Leaders Meeting', type: 'Leaders Meeting', room: 'Conference Room', freq: 'monthly',
      weekday: 6, monthlyNth: 1, start: '10:00', end: '11:30', expected: 18, setup: 15, teardown: 10,
      description: 'Monthly planning for ministry leads.'
    }
  ];

  const seriesIds = [];
  seriesDefs.forEach((s) => {
    const startsOn = toKey(addDays(today, -28));
    const res = conn.prepare(
      `INSERT INTO event_series (workspace_id, title, description, event_type, room_id, freq, weekday,
        monthly_nth, start_time, end_time, starts_on, until, setup_min, teardown_min, expected_attendance, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(workspaceId, s.title, s.description, s.type, roomId(conn, workspaceId, s.room), s.freq, s.weekday,
      s.monthlyNth || null, s.start, s.end, startsOn, null, s.setup, s.teardown, s.expected, userId);
    seriesIds.push({ id: Number(res.lastInsertRowid), ...s });
  });

  const fromKey = toKey(addDays(today, -28));
  const toKeyStr = toKey(addDays(today, 56));
  const attendanceByWeek = [560, 578, 590, 612, 598, 641, 623, 655];
  const eventBuckets = {};

  seriesIds.forEach((s) => {
    const row = conn.prepare('SELECT * FROM event_series WHERE id = ?').get(s.id);
    const occurrences = recurrence.occurrencesBetween(
      { ...row, monthlyNth: row.monthly_nth },
      fromKey, toKeyStr
    );
    eventBuckets[s.title] = [];
    occurrences.forEach((occ, index) => {
      const isPast = new Date(occ.startsAt).getTime() < now.getTime();
      let attendance = null;
      if (s.title === 'Sunday Service' && isPast) attendance = attendanceByWeek[index % attendanceByWeek.length];
      if (s.title === 'Youth Night' && isPast) attendance = 80 + (index % 8) * 2;
      const id = addEvent({
        title: s.title, description: s.description, event_type: s.type,
        starts_at: occ.startsAt, ends_at: occ.endsAt, room: s.room,
        expected_attendance: s.expected, attendance,
        series_id: s.id, occurrence_date: occ.occurrenceDate,
        status: isPast ? 'completed' : 'published',
        setup_min: s.setup, teardown_min: s.teardown
      });
      eventBuckets[s.title].push({ id, startsAt: occ.startsAt, isPast });
    });
  });

  // Assignments for the next four Sunday services and Youth Nights.
  const assign = (eventId, group, count, status = 'confirmed', roleName = group) => {
    const people = byGroup(group).slice(0, count);
    people.forEach((m, i) => {
      conn.prepare(
        'INSERT OR IGNORE INTO event_assignments (event_id, member_id, role_name, status, is_lead, responded_at) VALUES (?,?,?,?,?,?)'
      ).run(eventId, m.id, roleName, i === 0 && status === 'confirmed' ? 'confirmed' : status, i === 0 ? 1 : 0, new Date().toISOString());
    });
  };
  const upcomingSundays = (eventBuckets['Sunday Service'] || []).filter((e) => !e.isPast).slice(0, 4);
  upcomingSundays.forEach((e) => {
    assign(e.id, 'Worship', 4);
    assign(e.id, 'Ushers', 4);
    assign(e.id, 'Media', 2, 'invited');
    assign(e.id, 'Kids', 3);
    conn.prepare("UPDATE event_checklist SET done = 1 WHERE event_id = ? AND template_key = 'confirm-volunteers'").run(e.id);
  });
  const upcomingYouth = (eventBuckets['Youth Night'] || []).filter((e) => !e.isPast).slice(0, 3);
  upcomingYouth.forEach((e) => assign(e.id, 'Youth', 3, 'confirmed', 'Youth Leaders'));

  // One-off events
  const nextSunday = addDays(today, (7 - today.getUTCDay()) % 7 || 7);
  const allDay = (startDate, days) => {
    const start = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate(), 0, 0, 0) - 8 * 3600 * 1000);
    const end = new Date(start.getTime() + days * 86400000 - 60000);
    return { start: start.toISOString(), end: end.toISOString() };
  };

  const oneOffs = [
    { title: 'Volunteer Training', type: 'Training', days: 13, start: '13:00', end: '16:00', room: 'Fellowship Hall', expected: 40,
      description: 'Onboarding for new ushers, media and kids ministry volunteers.' },
    { title: 'Community Outreach', type: 'Outreach', days: 20, start: '08:00', end: '12:00', room: 'Barangay Hall', expected: 120,
      description: 'Food packs and a short program with partner barangays.' },
    { title: 'Marriage Workshop', type: 'Conference', days: 27, start: '15:00', end: '18:00', room: 'Main Auditorium', expected: 180,
      description: 'A half-day workshop for couples preparing for marriage.' },
    { title: 'Funeral Service', type: 'Funeral', days: 10, start: '14:00', end: '16:00', room: 'Main Auditorium', expected: 120,
      description: 'Memorial service for the family of the late Mr. Reyes.' },
    { title: 'Baptism Sunday', type: 'Baptism', days: 21, start: '11:30', end: '12:30', room: 'Main Auditorium', expected: 90,
      description: 'Water baptism for eight candidates after the morning service.' }
  ];
  oneOffs.forEach((o) => {
    const d = addDays(nextSunday, o.days);
    const [sh, sm] = o.start.split(':').map(Number);
    const [eh, em] = o.end.split(':').map(Number);
    addEvent({
      title: o.title, description: o.description, event_type: o.type,
      starts_at: phtIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), sh, sm),
      ends_at: phtIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), eh, em),
      room: o.room, expected_attendance: o.expected, status: 'published'
    });
  });

  // Multi-day retreat
  const retreatStart = addDays(nextSunday, 34);
  const retreat = allDay(retreatStart, 3);
  addEvent({
    title: 'Church Retreat', description: 'Three days of teaching, rest and team building for the whole church.',
    event_type: 'Retreat', starts_at: retreat.start, ends_at: retreat.end, all_day: 1,
    room: null, room_id: null, location: 'Rizal Retreat Center', expected_attendance: 80, status: 'published'
  });

  // Deliberate demo conflict: overlaps the Sunday Service in the same room.
  const conflictDate = addDays(nextSunday, 21);
  addEvent({
    title: 'Media Team Workshop (demo conflict)', description: 'Example of a room double-booking. Delete or move this event to clear the warning.',
    event_type: 'Training', starts_at: phtIso(conflictDate.getUTCFullYear(), conflictDate.getUTCMonth() + 1, conflictDate.getUTCDate(), 10, 0),
    ends_at: phtIso(conflictDate.getUTCFullYear(), conflictDate.getUTCMonth() + 1, conflictDate.getUTCDate(), 12, 0),
    room: 'Main Auditorium', expected_attendance: 15, status: 'published'
  });

  // Announcements
  const announcements = [
    ['Youth Night moves to the Youth Hall', 'This week\'s Youth Night meets in the Youth Hall at 6:30 PM on Wednesday. Bring a friend!', 'published', 1],
    ['Volunteer training sign-ups open', 'We are onboarding new ushers, media volunteers and kids ministry helpers. Training is on the second Saturday of the month.', 'published', 0],
    ['Sunday service parking advisory', 'The front lot is repaving this week. Use the side entrance along Mabini Street.', 'published', 0],
    ['New members class starting soon', 'A four-week class for anyone who wants to learn more about the church, our beliefs and how to get involved.', 'published', 1],
    ['Kids ministry needs two more teachers', 'We are looking for two volunteers for the 9 AM kids program. No experience needed.', 'published', 0],
    ['Community outreach food drive', 'Drop off canned goods and rice at the lobby until the end of the month.', 'published', 0],
    ['Holy Week schedule draft', 'Draft schedule for the prayer vigil and Good Friday service. For internal review.', 'draft', 0],
    ['Updated safe ministry policy', 'The leadership team is reviewing the updated policy. Feedback is welcome until the next meeting.', 'draft', 0]
  ];
  announcements.forEach(([title, body, status, pinned], i) => {
    const created = new Date(now.getTime() - (i + 1) * 3600 * 1000 * 7).toISOString();
    conn.prepare(
      `INSERT INTO announcements (workspace_id, title, body, status, pinned, author_name, published_at, created_at)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run(workspaceId, title, body, status, pinned, adminName, status === 'published' ? created : null, created);
  });

  // Tasks
  const tasks = [
    ['Call the youth leader about Friday setup', 'Sarah Cruz', 'high', 1, 3],
    ['Confirm projector with media team', 'Marlon Reyes', 'normal', 0, 2],
    ['Order 50 extra chairs for Sunday', 'Grace Santos', 'normal', 0, 4],
    ['Print volunteer name tags', 'Nicole Bautista', 'low', 0, 5],
    ['Follow up with outreach partner barangay', 'Daniel Santos', 'high', 0, 6],
    ['Update announcement slides for Sunday', 'Bea Ramos', 'normal', 0, 1],
    ['Schedule kids ministry teacher training', 'Hannah Villanueva', 'normal', 0, 7],
    ['Review monthly budget with treasurer', 'Paolo Garcia', 'high', 0, 2],
    ['Post highlights from last Sunday', 'Mika Mendoza', 'low', 1, 1],
    ['Book sound system maintenance', 'Jerome Castillo', 'normal', 0, 9],
    ['Prepare welcome kit for first-time guests', 'Camille Domingo', 'normal', 0, 8],
    ['Update member contact list', 'Ruth Navarro', 'low', 1, 2],
    ['Send thank-you notes to volunteers', 'Sarah Cruz', 'low', 0, 5],
    ['Plan leaders retreat agenda', 'Daniel Santos', 'normal', 0, 12]
  ];
  tasks.forEach(([title, assignee, priority, done, dueInDays]) => {
    const due = new Date(now.getTime() + dueInDays * 86400000).toISOString();
    conn.prepare('INSERT INTO tasks (workspace_id, title, assignee_name, due_at, done, priority) VALUES (?,?,?,?,?,?)')
      .run(workspaceId, title, assignee, due, done, priority);
  });

  // Notes
  const notes = [
    'Call the youth leader about Friday setup',
    'Confirm projector with media team',
    'Order 50 extra chairs for Sunday',
    'Ask Pastor Daniel about the outreach budget',
    'Draft the welcome script for first-time guests',
    'Check the aircon in the youth hall'
  ];
  notes.forEach((body) => {
    conn.prepare('INSERT INTO notes (workspace_id, user_id, body) VALUES (?,?,?)').run(workspaceId, userId, body);
  });

  return { church };
}

function resetDemo() {
  const conn = getDb();
  return tx((c) => {
    const existing = c.prepare('SELECT workspace_id FROM users WHERE email = ?').get(config.demoEmail);
    if (existing) c.prepare('DELETE FROM workspaces WHERE id = ?').run(existing.workspace_id);
    const ws = c.prepare('INSERT INTO workspaces (name) VALUES (?)').run(config.churchName);
    const workspaceId = Number(ws.lastInsertRowid);
    const user = c.prepare('INSERT INTO users (workspace_id, name, email, password_hash, role) VALUES (?,?,?,?,?)')
      .run(workspaceId, 'Sarah Cruz', config.demoEmail, hashPassword(config.demoPassword), 'admin');
    const userId = Number(user.lastInsertRowid);
    seedContent(c, workspaceId, userId, { churchName: config.churchName, adminName: 'Sarah Cruz' });
    return { workspaceId, userId };
  });
}

function createWorkspace({ churchName, name, email, password, seedDemo = true, emailVerified = true }) {
  const conn = getDb();
  return tx((c) => {
    const ws = c.prepare('INSERT INTO workspaces (name) VALUES (?)').run(churchName);
    const workspaceId = Number(ws.lastInsertRowid);
    const user = c.prepare('INSERT INTO users (workspace_id, name, email, password_hash, role, email_verified) VALUES (?,?,?,?,?,?)')
      .run(workspaceId, name, email, hashPassword(password), 'admin', emailVerified ? 1 : 0);
    const userId = Number(user.lastInsertRowid);
    if (seedDemo) {
      seedContent(c, workspaceId, userId, { churchName, adminName: name });
    } else {
      // Production signup: a real, empty workspace — rooms only, no fake
      // demo members/events/announcements.
      insertRooms(c, workspaceId);
    }
    return { workspaceId, userId };
  });
}

module.exports = { resetDemo, createWorkspace, seedContent };

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  const db = getDb();
  const existing = db.prepare('SELECT workspace_id FROM users WHERE email = ?').get(config.demoEmail);
  if (existing && !reset) {
    console.log(`Demo workspace already exists (workspace ${existing.workspace_id}). Use "npm run reset" to rebuild it.`);
    process.exit(0);
  }
  const { workspaceId, userId } = resetDemo();
  console.log(`${existing ? 'Reset' : 'Seeded'} "${config.churchName}" (workspace ${workspaceId}, admin ${userId}).`);
  console.log(`Demo login: ${config.demoEmail} / ${config.demoPassword}`);
}
