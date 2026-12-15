/*
 * Users service — account lookup by email (case-insensitive) or id.
 * Password verification lives in server/auth/password.js.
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

module.exports = { findUserByEmail, findUserById, emailExists };
