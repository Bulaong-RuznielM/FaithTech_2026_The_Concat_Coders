const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
let db = null;

function getDb() {
  if (db) return db;
  fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });
  db = new DatabaseSync(config.dbFile);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schema);
  migrate(db);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  return db;
}

// Small forward-compatible migration for a DB created before workspace scoping.
function migrate(conn) {
  const cols = conn.prepare('PRAGMA table_info(event_volunteers)').all();
  if (cols.length && !cols.some((c) => c.name === 'workspace_id')) {
    conn.exec('ALTER TABLE event_volunteers ADD COLUMN workspace_id INTEGER');
    conn.exec(`UPDATE event_volunteers
                  SET workspace_id = (SELECT workspace_id FROM events WHERE events.id = event_volunteers.event_id)
                WHERE workspace_id IS NULL`);
  }
}

function closeDb() {
  if (db) { db.close(); db = null; }
}

function tx(fn) {
  const conn = getDb();
  conn.exec('BEGIN');
  try {
    const result = fn(conn);
    conn.exec('COMMIT');
    return result;
  } catch (err) {
    conn.exec('ROLLBACK');
    throw err;
  }
}

module.exports = { getDb, closeDb, tx };
