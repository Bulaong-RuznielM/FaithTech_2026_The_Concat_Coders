/*
 * Manual SQLite backup via VACUUM INTO (consistent snapshot, WAL-safe).
 * Usage: npm run backup
 * Destination: $BACKUP_DIR or church-admin/backups/, named by timestamp.
 * Intended for local/Docker production hosts with a persistent DB file;
 * on Vercel the DB is ephemeral /tmp data with nothing durable to back up.
 */
const fs = require('node:fs');
const path = require('node:path');
const config = require('../server/config');
const { getDb, closeDb } = require('../server/db');

const dir = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = path.join(dir, `church-${stamp}.db`);
const escaped = target.replace(/'/g, "''");
getDb().exec(`VACUUM INTO '${escaped}'`);
closeDb();
const { size } = fs.statSync(target);
// eslint-disable-next-line no-console
console.log(`Backup written: ${target} (${size} bytes)`);
