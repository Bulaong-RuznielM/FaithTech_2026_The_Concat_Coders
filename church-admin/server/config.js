/*
 * Runtime configuration: loads church-admin/.env (if present; existing
 * process env always wins), then exports typed settings. The database path
 * resolves as DB_FILE, else /tmp on Vercel, else data/church.db locally.
 * See docs/configuration.md for every variable.
 */
const os = require('node:os');
const path = require('node:path');

function loadEnv() {
  try {
    const fs = require('node:fs');
    const file = path.join(__dirname, '..', '.env');
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      let value = m[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      } else {
        value = value.replace(/\s+#.*$/, '').trim();
      }
      process.env[m[1]] = value;
    }
  } catch {
    // .env is optional
  }
}
loadEnv();

const port = Number(process.env.PORT || 3000);
const sessionHours = Number(process.env.SESSION_HOURS || 12);

// On Vercel the project filesystem is read-only except /tmp, so the SQLite
// file (ephemeral demo data) lives in the OS temp dir there. Locally it stays
// in church-admin/data/church.db. DB_FILE always wins when set.
const onVercel = Boolean(process.env.VERCEL);
const defaultDbFile = onVercel
  ? path.join(os.tmpdir(), 'bayanihan-church.db')
  : path.join(__dirname, '..', 'data', 'church.db');

const appEnv = process.env.APP_ENV || 'development';
const production = appEnv === 'production';
// DEMO_MODE: explicit "1"/"0" (or true/false) wins; empty/unset defaults to
// demo-on everywhere except production mode.
const demoModeRaw = String(process.env.DEMO_MODE || '').trim().toLowerCase();
const demoMode = demoModeRaw === '1' || demoModeRaw === 'true'
  ? true
  : demoModeRaw === '0' || demoModeRaw === 'false'
    ? false
    : !production;
const dbFile = process.env.DB_FILE || defaultDbFile;

// Production-mode misconfiguration is reported (and refused at startup in
// app.js `main`) instead of silently degrading to demo/ephemeral behavior.
function productionProblems(dbPath = dbFile, secret = process.env.SESSION_SECRET || '', demo = demoMode) {
  const problems = [];
  if (!secret || secret.length < 32) {
    problems.push('SESSION_SECRET must be set to a random value of at least 32 characters');
  }
  const resolved = path.resolve(dbPath).toLowerCase();
  const tmp = path.resolve(os.tmpdir()).toLowerCase();
  if (resolved === tmp || resolved.startsWith(tmp + path.sep)) {
    problems.push('DB_FILE points into the OS temp directory, which is ephemeral — use a persistent path/volume');
  }
  if (demo) {
    problems.push('DEMO_MODE is enabled in production — demo seeding and the public demo login must stay off');
  }
  return problems;
}

module.exports = {
  host: process.env.HOST || '0.0.0.0',
  port: Number.isFinite(port) && port > 0 && port < 65536 ? port : 3000,
  churchName: process.env.CHURCH_NAME || 'Bayanihan Bible Church',
  sessionHours: Number.isFinite(sessionHours) && sessionHours > 0 ? sessionHours : 12,
  // When set, sessions are signed stateless tokens (consistent across
  // serverless instances); when empty, DB-backed sessions are used.
  sessionSecret: process.env.SESSION_SECRET || '',
  dbFile,
  onVercel,
  appEnv,
  production,
  demoMode,
  productionProblems,
  // Google OAuth (optional): both values required; the button stays hidden
  // and /auth/google 404s until a Google OAuth client is configured.
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  get googleConfigured() { return Boolean(this.googleClientId && this.googleClientSecret); },
  demoEmail: 'sarah@bayanihan.church',
  demoPassword: 'demo1234',
  timezone: 'Asia/Manila',
};
