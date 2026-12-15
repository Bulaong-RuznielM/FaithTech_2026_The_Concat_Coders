/*
 * Users service — account lookup by email (case-insensitive) or id, plus
 * workspace user administration (list/create-for-invite/role/remove) used by
 * the settings page. Password verification lives in
 * server/auth/password.js; token/version fields back the auth lifecycle.
 */
const { getDb } = require('../db');

function findUserByEmail(email) {
  return getDb().prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(String(email || '').trim()) || null;
}

function findUserById(id) {
  return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
}

function emailExists(email) {
  return Boolean(findUserByEmail(email));
}

function listWorkspaceUsers(workspaceId) {
  return getDb().prepare(
    'SELECT id, name, email, role, email_verified, created_at FROM users WHERE workspace_id = ? ORDER BY CASE role WHEN \'admin\' THEN 0 WHEN \'member\' THEN 1 ELSE 2 END, name COLLATE NOCASE'
  ).all(workspaceId);
}

function getWorkspaceUser(workspaceId, id) {
  return getDb().prepare('SELECT * FROM users WHERE workspace_id = ? AND id = ?').get(workspaceId, id) || null;
}

function countAdmins(workspaceId) {
  return getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE workspace_id = ? AND role = 'admin'").get(workspaceId).n;
}

function createUser({ workspaceId, name, email, passwordHash, role = 'member', emailVerified = 0 }) {
  const res = getDb().prepare(
    'INSERT INTO users (workspace_id, name, email, password_hash, role, email_verified) VALUES (?,?,?,?,?,?)'
  ).run(workspaceId, name, email, passwordHash, role, emailVerified ? 1 : 0);
  return Number(res.lastInsertRowid);
}

function setRole(workspaceId, id, role) {
  getDb().prepare('UPDATE users SET role = ? WHERE workspace_id = ? AND id = ?').run(role, workspaceId, id);
}

function removeUser(workspaceId, id) {
  // Sessions and auth tokens cascade via their FKs.
  getDb().prepare('DELETE FROM users WHERE workspace_id = ? AND id = ?').run(workspaceId, id);
}

function setEmailVerified(id) {
  getDb().prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(id);
}

function updatePassword(id, passwordHash) {
  // Bumping token_version invalidates every stateless session token and
  // (with deleteUserSessions) every DB-backed session for this user.
  getDb().prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?')
    .run(passwordHash, id);
}

function deleteUserSessions(userId) {
  getDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

function setName(id, name) {
  getDb().prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
}

module.exports = {
  findUserByEmail, findUserById, emailExists,
  listWorkspaceUsers, getWorkspaceUser, countAdmins, createUser,
  setRole, removeUser, setEmailVerified, updatePassword, deleteUserSessions, setName
};
