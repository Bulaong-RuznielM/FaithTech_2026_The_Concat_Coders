PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS workspaces (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id  INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'member',
  email_verified INTEGER NOT NULL DEFAULT 1,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS login_attempts (
  key_hash   TEXT PRIMARY KEY,
  count      INTEGER NOT NULL DEFAULT 0,
  since      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  email        TEXT,
  phone        TEXT,
  role         TEXT NOT NULL DEFAULT 'Member',
  group_name   TEXT NOT NULL DEFAULT 'General',
  joined_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  status       TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS rooms (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  capacity     INTEGER NOT NULL DEFAULT 0,
  buffer_min   INTEGER NOT NULL DEFAULT 30,
  notes        TEXT,
  active       INTEGER NOT NULL DEFAULT 1,
  UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS event_series (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id        INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  description         TEXT,
  event_type          TEXT NOT NULL DEFAULT 'Service',
  room_id             INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  freq                TEXT NOT NULL DEFAULT 'weekly',
  weekday             INTEGER,
  monthly_nth         INTEGER,
  start_time          TEXT NOT NULL,
  end_time            TEXT NOT NULL,
  starts_on           TEXT NOT NULL,
  until               TEXT,
  setup_min           INTEGER NOT NULL DEFAULT 30,
  teardown_min        INTEGER NOT NULL DEFAULT 15,
  expected_attendance INTEGER,
  created_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS events (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id          INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title                 TEXT NOT NULL,
  description           TEXT,
  event_type            TEXT NOT NULL DEFAULT 'Service',
  category              TEXT NOT NULL DEFAULT 'Service',
  starts_at             TEXT NOT NULL,
  ends_at               TEXT NOT NULL,
  all_day               INTEGER NOT NULL DEFAULT 0,
  setup_at              TEXT,
  teardown_at           TEXT,
  location              TEXT NOT NULL DEFAULT 'Main Auditorium',
  room                  TEXT,
  room_id               INTEGER REFERENCES rooms(id) ON DELETE SET NULL,
  capacity              INTEGER NOT NULL DEFAULT 0,
  expected_attendance   INTEGER,
  attendance            INTEGER,
  status                TEXT NOT NULL DEFAULT 'draft',
  series_id             INTEGER REFERENCES event_series(id) ON DELETE SET NULL,
  occurrence_date       TEXT,
  registration_required INTEGER NOT NULL DEFAULT 0,
  registration_capacity INTEGER,
  registration_deadline TEXT,
  contact_member_id     INTEGER REFERENCES members(id) ON DELETE SET NULL,
  visibility            TEXT NOT NULL DEFAULT 'internal',
  notes                 TEXT,
  budget_estimate       REAL,
  actual_cost           REAL,
  approved_by           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_at           TEXT,
  cancel_reason         TEXT,
  created_by            INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS event_roles (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  role_name    TEXT NOT NULL,
  needed_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE (event_id, role_name)
);

CREATE TABLE IF NOT EXISTS event_assignments (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id    INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  role_name    TEXT NOT NULL DEFAULT 'Volunteer',
  status       TEXT NOT NULL DEFAULT 'invited',
  is_lead      INTEGER NOT NULL DEFAULT 0,
  responded_at TEXT,
  UNIQUE (event_id, member_id, role_name)
);

CREATE TABLE IF NOT EXISTS event_checklist (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id           INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title              TEXT NOT NULL,
  due_at             TEXT,
  assignee_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  done               INTEGER NOT NULL DEFAULT 0,
  template_key       TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS event_schedule (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id        INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  start_at        TEXT NOT NULL,
  end_at          TEXT,
  title           TEXT NOT NULL,
  owner_member_id INTEGER REFERENCES members(id) ON DELETE SET NULL,
  notes           TEXT
);

CREATE TABLE IF NOT EXISTS event_resources (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  status   TEXT NOT NULL DEFAULT 'needed'
);

CREATE TABLE IF NOT EXISTS event_history (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id   INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  meta_json  TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS event_volunteers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  event_id     INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  member_id    INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  role         TEXT NOT NULL DEFAULT 'Volunteer',
  UNIQUE (event_id, member_id)
);

CREATE TABLE IF NOT EXISTS announcements (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  body         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'draft',
  pinned       INTEGER NOT NULL DEFAULT 0,
  author_name  TEXT NOT NULL DEFAULT 'Church Admin',
  published_at TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id  INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  assignee_name TEXT,
  due_at        TEXT,
  done          INTEGER NOT NULL DEFAULT 0,
  priority      TEXT NOT NULL DEFAULT 'normal',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS notes (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body         TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_members_ws      ON members (workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_rooms_ws        ON rooms (workspace_id, active);
CREATE INDEX IF NOT EXISTS idx_events_ws_start ON events (workspace_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_ws_status ON events (workspace_id, status, starts_at);
CREATE INDEX IF NOT EXISTS idx_events_room     ON events (room_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_assign_event    ON event_assignments (event_id);
CREATE INDEX IF NOT EXISTS idx_assign_member   ON event_assignments (member_id);
CREATE INDEX IF NOT EXISTS idx_check_event     ON event_checklist (event_id, done);
CREATE INDEX IF NOT EXISTS idx_schedule_event  ON event_schedule (event_id, start_at);
CREATE INDEX IF NOT EXISTS idx_history_event   ON event_history (event_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_events_series_occurrence
  ON events (series_id, occurrence_date) WHERE series_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ann_ws          ON announcements (workspace_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_tasks_ws        ON tasks (workspace_id, done, due_at);
CREATE INDEX IF NOT EXISTS idx_notes_ws_user   ON notes (workspace_id, user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_exp    ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens (user_id, kind, used_at);
CREATE INDEX IF NOT EXISTS idx_users_ws_role   ON users (workspace_id, role);
