const crypto = require('node:crypto');
const { getDb, tx } = require('./index');
const { hashPassword } = require('../auth/password');
const { todayKey } = require('../lib/format');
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

function phtIso(y, m, d, h = 9, min = 0) {
  // Manila is UTC+8 year-round; store UTC.
  return new Date(Date.UTC(y, m - 1, d, h - 8, min, 0)).toISOString();
}

function addDays(base, days) {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function phtToday() {
  const key = todayKey();
  const [y, m, d] = key.split('-').map(Number);
  return { y, m, d, date: new Date(Date.UTC(y, m - 1, d)) };
}

function nextWeekday(fromUtc, dow) {
  // dow: 0 = Sunday. Returns a UTC date at 00:00 whose calendar day matches.
  const d = new Date(fromUtc);
  const diff = (dow - d.getUTCDay() + 7) % 7;
  return addDays(d, diff);
}

function pick(arr, i) { return arr[i % arr.length]; }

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

  // Events: ten weeks, starting four Sundays back so there is history and the current week has midweek events.
  const sunday = nextWeekday(today.date, 0);
  const firstSunday = addDays(sunday, -7 * 4);
  const events = [];
  const pushEvent = (title, category, start, end, location, room, capacity, attendance, description) => {
    const status = new Date(start).getTime() < now.getTime() ? 'past' : 'upcoming';
    const res = conn.prepare(
      `INSERT INTO events (workspace_id, title, description, category, starts_at, ends_at, location, room, capacity, attendance, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    ).run(workspaceId, title, description, category, start, end, location, room, capacity, attendance, status);
    events.push(Number(res.lastInsertRowid));
    return Number(res.lastInsertRowid);
  };

  for (let w = 0; w < 10; w++) {
    const sun = addDays(firstSunday, w * 7);
    const sunStart = phtIso(sun.getUTCFullYear(), sun.getUTCMonth() + 1, sun.getUTCDate(), 9, 0);
    const isPastSunday = new Date(sunStart).getTime() < now.getTime();
    const attendance = isPastSunday ? [560, 578, 590, 612, 598, 641, 623, 655][w] : null;
    pushEvent('Sunday Service', 'Service',
      sunStart,
      phtIso(sun.getUTCFullYear(), sun.getUTCMonth() + 1, sun.getUTCDate(), 11, 0),
      'Main Auditorium', 'Ground floor', 700,
      attendance,
      'Weekly worship gathering with kids ministry and coffee after the service.');

    const wed = addDays(firstSunday, w * 7 + 3);
    pushEvent('Youth Night', 'Youth',
      phtIso(wed.getUTCFullYear(), wed.getUTCMonth() + 1, wed.getUTCDate(), 18, 30),
      phtIso(wed.getUTCFullYear(), wed.getUTCMonth() + 1, wed.getUTCDate(), 20, 30),
      'Youth Hall', '2nd floor', 120, null,
      'Games, worship and a short talk for grades 7 to 12.');

    const fri = addDays(firstSunday, w * 7 + 5);
    pushEvent('Prayer Meeting', 'Prayer',
      phtIso(fri.getUTCFullYear(), fri.getUTCMonth() + 1, fri.getUTCDate(), 19, 0),
      phtIso(fri.getUTCFullYear(), fri.getUTCMonth() + 1, fri.getUTCDate(), 20, 0),
      'Prayer Room', '3rd floor', 60, null,
      'A quiet hour of guided prayer for the church and the city.');
  }
  // One-off events
  const sat = addDays(sunday, 12);
  pushEvent('Leaders Meeting', 'Meeting',
    phtIso(sat.getUTCFullYear(), sat.getUTCMonth() + 1, sat.getUTCDate(), 10, 0),
    phtIso(sat.getUTCFullYear(), sat.getUTCMonth() + 1, sat.getUTCDate(), 11, 30),
    'Conference Room', '2nd floor', 24, null, 'Monthly planning for ministry leads.');
  const sat2 = addDays(sunday, 19);
  pushEvent('Volunteer Training', 'Training',
    phtIso(sat2.getUTCFullYear(), sat2.getUTCMonth() + 1, sat2.getUTCDate(), 13, 0),
    phtIso(sat2.getUTCFullYear(), sat2.getUTCMonth() + 1, sat2.getUTCDate(), 16, 0),
    'Fellowship Hall', 'Ground floor', 80, null, 'Onboarding for new ushers, media and kids ministry volunteers.');
  const sat3 = addDays(sunday, 26);
  pushEvent('Community Outreach', 'Outreach',
    phtIso(sat3.getUTCFullYear(), sat3.getUTCMonth() + 1, sat3.getUTCDate(), 8, 0),
    phtIso(sat3.getUTCFullYear(), sat3.getUTCMonth() + 1, sat3.getUTCDate(), 12, 0),
    'Barangay Hall', 'Courtyard', 150, null, 'Food packs and a short program with partner barangays.');

  // Volunteer assignments for the next few upcoming events
  const upcoming = conn.prepare(
    'SELECT id, title FROM events WHERE workspace_id = ? AND starts_at > ? ORDER BY starts_at LIMIT 5'
  ).all(workspaceId, now.toISOString());
  const assignRoles = ['Worship', 'Ushers', 'Media', 'Kids'];
  upcoming.forEach((ev, idx) => {
    const chosen = members.filter((m) => m.group === assignRoles[idx % assignRoles.length]).slice(0, 4);
    chosen.forEach((m) => {
      conn.prepare('INSERT OR IGNORE INTO event_volunteers (workspace_id, event_id, member_id, role) VALUES (?,?,?,?)')
        .run(workspaceId, ev.id, m.id, m.group);
    });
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
    ).run(workspaceId, title, body, status, pinned,
      adminName, status === 'published' ? created : null, created);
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

  // Notes for the demo admin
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
    // Only the demo workspace is rebuilt. Registered workspaces are preserved.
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

function createWorkspace({ churchName, name, email, password }) {
  const conn = getDb();
  return tx((c) => {
    const ws = c.prepare('INSERT INTO workspaces (name) VALUES (?)').run(churchName);
    const workspaceId = Number(ws.lastInsertRowid);
    const user = c.prepare('INSERT INTO users (workspace_id, name, email, password_hash, role) VALUES (?,?,?,?,?)')
      .run(workspaceId, name, email, hashPassword(password), 'admin');
    const userId = Number(user.lastInsertRowid);
    seedContent(c, workspaceId, userId, { churchName, adminName: name });
    return { workspaceId, userId };
  });
}

module.exports = { resetDemo, createWorkspace, seedContent };

if (require.main === module) {
  const reset = process.argv.includes('--reset');
  const db = getDb();
  const existing = db.prepare('SELECT workspace_id FROM users WHERE email = ?').get(config.demoEmail);
  if (existing && !reset) {
    // eslint-disable-next-line no-console
    console.log(`Demo workspace already exists (workspace ${existing.workspace_id}). Use "npm run reset" to rebuild it.`);
    process.exit(0);
  }
  const { workspaceId, userId } = resetDemo();
  // eslint-disable-next-line no-console
  console.log(`${existing ? 'Reset' : 'Seeded'} "${config.churchName}" (workspace ${workspaceId}, admin ${userId}).`);
  // eslint-disable-next-line no-console
  console.log(`Demo login: ${config.demoEmail} / ${config.demoPassword}`);
}
