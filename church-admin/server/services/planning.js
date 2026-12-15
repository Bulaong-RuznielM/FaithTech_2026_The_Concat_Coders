/*
 * Event-planning mutations: roles, volunteer assignments, checklist items,
 * run-of-show schedule entries, and resources. Every mutation first verifies
 * the event belongs to the caller's workspace (eventOrNull), so child rows
 * can never be written across tenants. Also ranks volunteer suggestions.
 */
const { getDb } = require('../db');
const { addHistory } = require('./events');

function eventOrNull(workspaceId, eventId) {
  return getDb().prepare('SELECT * FROM events WHERE workspace_id = ? AND id = ?').get(workspaceId, eventId) || null;
}

function roles(workspaceId, eventId) {
  return getDb().prepare(
    `SELECT r.*, (SELECT COUNT(*) FROM event_assignments a
       WHERE a.event_id = r.event_id AND a.role_name = r.role_name AND a.status = 'confirmed') AS confirmed
     FROM event_roles r JOIN events e ON e.id = r.event_id
     WHERE e.workspace_id = ? AND r.event_id = ? ORDER BY r.id`
  ).all(workspaceId, eventId);
}

function addRole(workspaceId, eventId, { roleName, needed = 1 }, userId) {
  if (!eventOrNull(workspaceId, eventId) || !roleName) return;
  getDb().prepare('INSERT INTO event_roles (event_id, role_name, needed_count) VALUES (?,?,?) ON CONFLICT(event_id, role_name) DO UPDATE SET needed_count = excluded.needed_count')
    .run(eventId, roleName, Math.max(1, Number(needed) || 1));
  addHistory(getDb(), eventId, userId, 'role-added', { roleName });
}

function removeRole(workspaceId, eventId, roleId) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('DELETE FROM event_roles WHERE id = ? AND event_id = ?').run(roleId, eventId);
}

function assignments(workspaceId, eventId) {
  return getDb().prepare(
    `SELECT a.*, m.name, m.email, m.group_name FROM event_assignments a
       JOIN members m ON m.id = a.member_id
      WHERE a.event_id = ? AND m.workspace_id = ?
      ORDER BY a.is_lead DESC, m.name COLLATE NOCASE`
  ).all(eventId, workspaceId);
}

function assign(workspaceId, eventId, { memberId, roleName, isLead = 0 }, userId) {
  const db = getDb();
  const member = db.prepare('SELECT * FROM members WHERE workspace_id = ? AND id = ?').get(workspaceId, Number(memberId));
  if (!member || !eventOrNull(workspaceId, eventId)) return;
  if (isLead) db.prepare('UPDATE event_assignments SET is_lead = 0 WHERE event_id = ?').run(eventId);
  db.prepare(
    `INSERT INTO event_assignments (event_id, member_id, role_name, status, is_lead)
     VALUES (?,?,?,?,?) ON CONFLICT(event_id, member_id, role_name)
     DO UPDATE SET is_lead = excluded.is_lead`
  ).run(eventId, member.id, roleName || member.group_name, 'invited', isLead ? 1 : 0);
  addHistory(db, eventId, userId, 'assigned', { member: member.name, role: roleName });
}

function setAssignmentStatus(workspaceId, eventId, assignmentId, status, userId) {
  const db = getDb();
  const row = db.prepare('SELECT * FROM event_assignments WHERE id = ? AND event_id = ?').get(assignmentId, eventId);
  if (!row || !eventOrNull(workspaceId, eventId)) return;
  db.prepare('UPDATE event_assignments SET status = ?, responded_at = ? WHERE id = ?')
    .run(status, new Date().toISOString(), assignmentId);
  addHistory(db, eventId, userId, 'assignment-' + status, { memberId: row.member_id });
}

function removeAssignment(workspaceId, eventId, assignmentId) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('DELETE FROM event_assignments WHERE id = ? AND event_id = ?').run(assignmentId, eventId);
}

function checklist(workspaceId, eventId) {
  return getDb().prepare(
    `SELECT c.*, m.name AS assignee_name FROM event_checklist c
       LEFT JOIN members m ON m.id = c.assignee_member_id
      WHERE c.event_id = ? ORDER BY c.done ASC, c.due_at IS NULL, c.due_at ASC`
  ).all(eventId);
}

function addChecklistItem(workspaceId, eventId, { title, dueAt = null, assignee = null }) {
  if (!title || !eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('INSERT INTO event_checklist (event_id, title, due_at, assignee_member_id) VALUES (?,?,?,?)')
    .run(eventId, title, dueAt, assignee || null);
}

function toggleChecklist(workspaceId, eventId, itemId) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('UPDATE event_checklist SET done = CASE done WHEN 1 THEN 0 ELSE 1 END WHERE id = ? AND event_id = ?')
    .run(itemId, eventId);
}

function removeChecklist(workspaceId, eventId, itemId) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('DELETE FROM event_checklist WHERE id = ? AND event_id = ?').run(itemId, eventId);
}

function schedule(workspaceId, eventId) {
  return getDb().prepare(
    `SELECT s.*, m.name AS owner_name FROM event_schedule s
       LEFT JOIN members m ON m.id = s.owner_member_id
      WHERE s.event_id = ? ORDER BY s.start_at`
  ).all(eventId);
}

function addScheduleItem(workspaceId, eventId, { startAt, endAt = null, title, owner = null, notes = null }) {
  if (!title || !startAt || !eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('INSERT INTO event_schedule (event_id, start_at, end_at, title, owner_member_id, notes) VALUES (?,?,?,?,?,?)')
    .run(eventId, startAt, endAt, title, owner || null, notes);
}

function removeScheduleItem(workspaceId, eventId, itemId) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('DELETE FROM event_schedule WHERE id = ? AND event_id = ?').run(itemId, eventId);
}

function resources(workspaceId, eventId) {
  return getDb().prepare('SELECT * FROM event_resources WHERE event_id = ? ORDER BY name').all(eventId);
}

function addResource(workspaceId, eventId, { name, quantity = 1 }) {
  if (!name || !eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('INSERT INTO event_resources (event_id, name, quantity) VALUES (?,?,?)')
    .run(eventId, name, Math.max(1, Number(quantity) || 1));
}

function setResourceStatus(workspaceId, eventId, resourceId, status) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('UPDATE event_resources SET status = ? WHERE id = ? AND event_id = ?').run(status, resourceId, eventId);
}

function removeResource(workspaceId, eventId, resourceId) {
  if (!eventOrNull(workspaceId, eventId)) return;
  getDb().prepare('DELETE FROM event_resources WHERE id = ? AND event_id = ?').run(resourceId, eventId);
}

// Rank free, active members who usually serve in the role's group.
function suggestVolunteers(workspaceId, eventId, roleName, limit = 8) {
  const db = getDb();
  const event = eventOrNull(workspaceId, eventId);
  if (!event) return [];
  const rows = db.prepare(
    `SELECT m.id, m.name, m.group_name, m.role,
            (SELECT MAX(e2.starts_at) FROM event_assignments a2 JOIN events e2 ON e2.id = a2.event_id
              WHERE a2.member_id = m.id) AS last_served
       FROM members m
      WHERE m.workspace_id = ? AND m.status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM event_assignments a JOIN events e ON e.id = a.event_id
           WHERE a.member_id = m.id AND e.workspace_id = m.workspace_id
             AND e.starts_at < ? AND e.ends_at > ? AND e.id != ?
        )
      ORDER BY (m.group_name = ?) DESC, last_served IS NOT NULL, last_served ASC, m.name COLLATE NOCASE
      LIMIT ?`
  ).all(workspaceId, event.ends_at, event.starts_at, eventId, roleName || '', limit);
  return rows;
}

module.exports = {
  roles, addRole, removeRole, assignments, assign, setAssignmentStatus, removeAssignment,
  checklist, addChecklistItem, toggleChecklist, removeChecklist,
  schedule, addScheduleItem, removeScheduleItem,
  resources, addResource, setResourceStatus, removeResource,
  suggestVolunteers
};
