/*
 * Dashboard statistics: workspace totals (members, upcoming events,
 * scheduled volunteers, average Sunday attendance) for /app, and the
 * public landing-page counters (`overview`).
 */
const { getDb } = require('../db');

function dashboard(workspaceId) {
  const db = getDb();
  const members = db.prepare(
    "SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active FROM members WHERE workspace_id = ?"
  ).get(workspaceId);
  const now = new Date().toISOString();
  const next = db.prepare('SELECT * FROM events WHERE workspace_id = ? AND starts_at >= ? ORDER BY starts_at LIMIT 2').all(workspaceId, now);
  const upcoming = db.prepare('SELECT COUNT(*) AS n FROM events WHERE workspace_id = ? AND starts_at >= ?').get(workspaceId, now);
  const volunteers = db.prepare(
    `SELECT COUNT(*) AS n FROM event_volunteers ev JOIN events e ON e.id = ev.event_id
      WHERE e.workspace_id = ? AND e.starts_at >= ?`
  ).get(workspaceId, now);
  const attendance = db.prepare(
    `SELECT AVG(attendance) AS avg FROM (SELECT attendance FROM events
       WHERE workspace_id = ? AND attendance IS NOT NULL AND category = 'Service'
       ORDER BY starts_at DESC LIMIT 4)`
  ).get(workspaceId);
  return {
    members: members.total || 0,
    activeMembers: members.active || 0,
    upcomingEvents: upcoming.n || 0,
    volunteers: volunteers.n || 0,
    attendance: attendance.avg ? Math.round(attendance.avg) : 0,
    nextEvents: next
  };
}

function overview(workspaceId) {
  const db = getDb();
  const members = db.prepare('SELECT COUNT(*) AS n FROM members WHERE workspace_id = ?').get(workspaceId).n;
  const events = db.prepare('SELECT COUNT(*) AS n FROM events WHERE workspace_id = ?').get(workspaceId).n;
  const draft = db.prepare("SELECT COUNT(*) AS n FROM announcements WHERE workspace_id = ? AND status = 'draft'").get(workspaceId).n;
  const open = db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE workspace_id = ? AND done = 0').get(workspaceId).n;
  return { members, events, draft, open };
}

module.exports = { dashboard, overview };
