/*
 * SQLite connection lifecycle (built-in node:sqlite): opens the configured
 * DB file (falling back to the OS temp dir when the filesystem is read-only,
 * e.g. Vercel without DB_FILE), enables WAL + foreign keys, runs column/data
 * migrations, applies schema.sql, and backfills default rooms. `tx()` wraps
 * a callback in a transaction with rollback on error. See docs/database.md.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
let db = null;

const EVENT_COLUMNS = [
  ['event_type', "TEXT NOT NULL DEFAULT 'Service'"],
  ['all_day', 'INTEGER NOT NULL DEFAULT 0'],
  ['setup_at', 'TEXT'],
  ['teardown_at', 'TEXT'],
  ['room_id', 'INTEGER'],
  ['expected_attendance', 'INTEGER'],
  ['series_id', 'INTEGER'],
  ['occurrence_date', 'TEXT'],
  ['registration_required', 'INTEGER NOT NULL DEFAULT 0'],
  ['registration_capacity', 'INTEGER'],
  ['registration_deadline', 'TEXT'],
  ['contact_member_id', 'INTEGER'],
  ['visibility', "TEXT NOT NULL DEFAULT 'internal'"],
  ['notes', 'TEXT'],
  ['budget_estimate', 'REAL'],
  ['actual_cost', 'REAL'],
  ['approved_by', 'INTEGER'],
  ['approved_at', 'TEXT'],
  ['cancel_reason', 'TEXT'],
  ['created_by', 'INTEGER'],
  ['updated_at', 'TEXT']
];

function tableExists(conn, name) {
  return Boolean(conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

const USER_COLUMNS = [
  ['email_verified', 'INTEGER NOT NULL DEFAULT 1'],
  ['token_version', 'INTEGER NOT NULL DEFAULT 0']
];

// Runs before the schema so indexes on new columns can be created on an older DB.
function preMigrate(conn) {
  if (tableExists(conn, 'users')) {
    const userCols = new Set(conn.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    USER_COLUMNS.forEach(([name, ddl]) => {
      if (!userCols.has(name)) conn.exec(`ALTER TABLE users ADD COLUMN ${name} ${ddl}`);
    });
  }
  if (!tableExists(conn, 'events')) return;
  const cols = new Set(conn.prepare('PRAGMA table_info(events)').all().map((c) => c.name));
  EVENT_COLUMNS.forEach(([name, ddl]) => {
    if (!cols.has(name)) conn.exec(`ALTER TABLE events ADD COLUMN ${name} ${ddl}`);
  });
}

// Backfills for databases created before the event planning overhaul.
function postMigrate(conn) {
  // Default rooms for every workspace that has none.
  const workspaces = conn.prepare('SELECT id FROM workspaces').all();
  const roomDefaults = [
    ['Main Auditorium', 700, 30], ['Youth Hall', 120, 30], ['Fellowship Hall', 80, 30],
    ['Prayer Room', 60, 15], ['Conference Room', 24, 15]
  ];
  workspaces.forEach((ws) => {
    const count = conn.prepare('SELECT COUNT(*) AS n FROM rooms WHERE workspace_id = ?').get(ws.id);
    if (count.n === 0) {
      roomDefaults.forEach(([name, capacity, buffer]) => {
        conn.prepare('INSERT OR IGNORE INTO rooms (workspace_id, name, capacity, buffer_min) VALUES (?,?,?,?)')
          .run(ws.id, name, capacity, buffer);
      });
    }
  });

  conn.exec(`UPDATE events SET room_id = (
      SELECT id FROM rooms WHERE rooms.workspace_id = events.workspace_id AND rooms.name = events.room
    ) WHERE room_id IS NULL AND room IS NOT NULL`);
  conn.exec("UPDATE events SET event_type = category WHERE event_type = 'Service' AND category != 'Service'");
  conn.exec("UPDATE events SET status = 'published' WHERE status = 'upcoming'");
  conn.exec("UPDATE events SET status = 'completed' WHERE status = 'past'");
  conn.exec('UPDATE events SET updated_at = created_at WHERE updated_at IS NULL');

  if (tableExists(conn, 'event_volunteers')) {
    conn.exec(`INSERT OR IGNORE INTO event_assignments (event_id, member_id, role_name, status)
      SELECT ev.event_id, ev.member_id, ev.role, 'confirmed'
        FROM event_volunteers ev
        JOIN events e ON e.id = ev.event_id
       WHERE NOT EXISTS (
         SELECT 1 FROM event_assignments a WHERE a.event_id = ev.event_id AND a.member_id = ev.member_id
       )`);
  }
}

function openDb(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  return new DatabaseSync(file);
}

function getDb() {
  if (db) return db;
  try {
    db = openDb(config.dbFile);
  } catch (err) {
    // Read-only deployment filesystem (e.g. Vercel without DB_FILE set):
    // fall back to an ephemeral database in the OS temp dir.
    const fallback = path.join(os.tmpdir(), 'bayanihan-church.db');
    if (path.resolve(fallback) === path.resolve(config.dbFile)) throw err;
    db = openDb(fallback);
  }
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  preMigrate(db);
  db.exec(schema);
  postMigrate(db);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString());
  return db;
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
