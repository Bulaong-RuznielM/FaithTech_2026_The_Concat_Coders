/*
 * Route smoke test. Run against a running server:
 *   npm start          (in one terminal)
 *   npm run smoke      (in another)
 */
const config = require('../server/config');
const { getDb } = require('../server/db');

const BASE = process.env.SMOKE_BASE || `http://localhost:${config.port}`;
const results = [];
let cookies = '';

function setCookies(res) {
  const list = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  list.forEach((line) => {
    const pair = line.split(';')[0];
    const [name] = pair.split('=');
    const kept = cookies.split('; ').filter((c) => c && !c.startsWith(name + '='));
    kept.push(pair);
    cookies = kept.join('; ');
  });
}

async function req(path, { method = 'GET', body, json, expect = 200, follow = false } = {}) {
  const headers = {};
  if (cookies) headers.cookie = cookies;
  let payload;
  if (json !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(json);
  } else if (body !== undefined) {
    headers['content-type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(body).toString();
  }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: follow ? 'follow' : 'manual' });
  setCookies(res);
  const ok = Array.isArray(expect) ? expect.includes(res.status) : res.status === expect;
  results.push({ path, method, status: res.status, ok });
  return { res, text: await res.text() };
}

(async () => {
  const email = `smoke.${Date.now()}@example.com`;
  const seedDb = getDb();
  const demo = seedDb.prepare('SELECT workspace_id FROM users WHERE email = ?').get(config.demoEmail);
  const sampleEvent = demo && seedDb.prepare('SELECT id FROM events WHERE workspace_id = ? ORDER BY starts_at LIMIT 1').get(demo.workspace_id);
  const sampleMember = demo && seedDb.prepare('SELECT id FROM members WHERE workspace_id = ? ORDER BY name LIMIT 1').get(demo.workspace_id);
  const eventId = sampleEvent ? sampleEvent.id : 1;
  const memberId = sampleMember ? sampleMember.id : 1;

  await req('/');
  await req('/login');
  await req('/signup');
  await req('/app', { expect: 302 });
  await req('/login', { method: 'POST', body: { email: config.demoEmail, password: config.demoPassword }, expect: 302 });
  await req('/app');
  await req('/app/calendar');
  await req('/app/calendar?month=2026-12&day=2026-12-06');
  await req('/app/events');
  await req('/app/events?scope=past');
  await req(`/app/events/${eventId}`);
  const future = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  await req('/app/events', {
    method: 'POST',
    body: { title: 'Smoke test event', category: 'Service', date: future, start: '09:00', end: '10:00', location: 'Main Auditorium' },
    expect: 302
  });
  await req('/app/events', { method: 'POST', body: { title: '', date: 'bad', start: 'bad' }, expect: 422 });
  await req('/app/members');
  await req('/app/members?group=Worship&status=active');
  await req(`/app/members/${memberId}`);
  await req('/app/announcements');
  await req('/app/announcements?status=draft');
  await req('/app/announcements', { method: 'POST', body: { title: 'Smoke test', body: 'Created by smoke test', status: 'draft' }, expect: 302 });
  await req('/app/tasks');
  await req('/app/tasks', { method: 'POST', body: { title: 'Smoke task', priority: 'normal' }, expect: 302 });
  await req('/app/tasks', { method: 'POST', body: { title: 'Smoke task with bad date', due: 'not-a-date' }, expect: 302 });
  await req('/app/notes');
  await req('/api/events', { expect: 200 });
  await req('/api/notes', { method: 'POST', json: { body: 'Smoke note' }, expect: 201 });
  await req('/app/members', { method: 'POST', body: { name: 'Smoke Member', group: 'General', role: 'Member' }, expect: 302 });
  await req('/missing-route', { expect: 404 });

  // New account flow, then clean up the workspace it creates.
  cookies = '';
  await req('/signup', {
    method: 'POST',
    body: { church: 'Smoke Test Church', name: 'Smoke Admin', email, password: 'password123', confirm: 'password123' },
    expect: 302
  });
  await req('/app');
  await req('/app/calendar');

  const db = getDb();
  const demoUser = db.prepare('SELECT workspace_id FROM users WHERE email = ?').get(config.demoEmail);
  if (demoUser) {
    const ws = demoUser.workspace_id;
    db.prepare("DELETE FROM members WHERE workspace_id = ? AND name = 'Smoke Member'").run(ws);
    db.prepare("DELETE FROM announcements WHERE workspace_id = ? AND title = 'Smoke test'").run(ws);
    db.prepare("DELETE FROM tasks WHERE workspace_id = ? AND title IN ('Smoke task', 'Smoke task with bad date')").run(ws);
    db.prepare("DELETE FROM notes WHERE workspace_id = ? AND body = 'Smoke note'").run(ws);
    db.prepare("DELETE FROM events WHERE workspace_id = ? AND title = 'Smoke test event'").run(ws);
  }

  const user = db.prepare('SELECT workspace_id FROM users WHERE email = ?').get(email);
  if (user) db.prepare('DELETE FROM workspaces WHERE id = ?').run(user.workspace_id);

  cookies = '';
  await req('/app', { expect: 302 });

  const failed = results.filter((r) => !r.ok);
  results.forEach((r) => {
    // eslint-disable-next-line no-console
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${String(r.status).padEnd(3)} ${r.method.padEnd(4)} ${r.path}`);
  });
  // eslint-disable-next-line no-console
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Smoke run crashed:', err);
  process.exit(1);
});
