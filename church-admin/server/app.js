/*
 * Bayanihan Church Admin — Express application entrypoint.
 *
 * Wires middleware (security headers, static assets, session user, template
 * locals, one-time demo seeding), mounts every router, and owns the 404 and
 * error handlers. Exports the app for local `listen`, scripts/host.js, and
 * the Vercel serverless entries (api/index.js re-exports this module).
 * See docs/architecture.md for the full request lifecycle.
 */
const path = require('node:path');
const express = require('express');
const config = require('./config');
const { getDb, closeDb } = require('./db');
const { attachUser, requireAuth } = require('./auth');
const { readFlash } = require('./lib/http');
const { icon } = require('./lib/icons');
const fmt = require('./lib/format');

const app = express();

app.disable('x-powered-by');
// Behind the Vercel proxy the real client IP/host arrive via X-Forwarded-*.
if (process.env.VERCEL) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'"
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// Opt-in per-request logging (always on in production mode): one line per
// dynamic request, static assets and probes excluded.
if (config.production || process.env.LOG_REQUESTS === '1') {
  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/css/') || req.path.startsWith('/js/') || req.path === '/healthz' || req.path === '/readyz' || req.path === '/favicon.ico') return;
      // eslint-disable-next-line no-console
      console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - started}ms`);
    });
    next();
  });
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
if (process.env.NODE_ENV === 'production') app.set('view cache', true);
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));

app.get('/healthz', (req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

app.get('/readyz', (req, res) => {
  try {
    getDb().prepare('SELECT 1').get();
    res.json({ ok: true, database: 'ok' });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[readyz]', err && err.message);
    res.status(503).json({ ok: false, database: 'error' });
  }
});

app.get('/favicon.ico', (req, res) => {
  res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400')
    .send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#EA580C"/><text x="32" y="44" font-family="sans-serif" font-size="36" font-weight="700" fill="#fff" text-anchor="middle">B</text></svg>');
});

// CSRF defense for mutating requests: browsers always send Origin on POST
// (and same-origin fetch sends it too); a present-but-foreign Origin (or a
// foreign Referer when Origin is absent) is rejected. Non-browser clients
// omit both and are unaffected — CSRF only exists in browsers, layered on
// top of the SameSite=Lax session cookie.
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
app.use((req, res, next) => {
  if (!MUTATING_METHODS.has(req.method)) return next();
  const candidate = req.get('origin') || req.get('referer');
  if (!candidate) return next();
  let host = null;
  try { host = new URL(candidate).host; } catch { host = null; }
  if (host !== req.get('host')) {
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Forbidden' });
    return res.status(403).type('text').send('Forbidden');
  }
  return next();
});

// Serverless cold starts never run the require.main block below, so seed /
// extend on the first request of each process instead (no-op after that).
// Runs BEFORE attachUser so a first hit on a fresh instance (including one
// carrying a stateless session cookie from another instance) finds the demo
// workspace and the token's user already seeded.
let booted = false;
app.use((req, res, next) => {
  if (booted) return next();
  try {
    ensureDemoData();
    ensureSeries();
    booted = true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[boot]', err && err.message);
  }
  return next();
});

app.use(attachUser);
app.use((req, res, next) => {
  res.locals.churchName = res.locals.user ? res.locals.user.workspace_name : config.churchName;
  res.locals.icon = icon;
  res.locals.fmt = fmt;
  res.locals.flash = readFlash(req, res);
  res.locals.initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  res.locals.currentPath = req.path;
  res.locals.demoMode = config.demoMode;
  res.locals.production = config.production;
  res.locals.googleConfigured = config.googleConfigured;
  next();
});

// Role enforcement: viewers are read-only. Mutating requests from a viewer
// (other than their own logout) are rejected before any router runs.
app.use((req, res, next) => {
  if (!MUTATING_METHODS.has(req.method)) return next();
  if (req.path === '/logout') return next();
  if (res.locals.user && res.locals.user.role === 'viewer') {
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Viewers have read-only access' });
    return res.status(403).type('text').send('Viewers have read-only access.');
  }
  return next();
});

app.use('/', require('./routes/landing'));
app.use('/', require('./routes/auth'));
app.use('/app', requireAuth, require('./routes/app'));
app.use('/app/calendar', requireAuth, require('./routes/calendar'));
app.use('/app/events', requireAuth, require('./routes/events'));
app.use('/app/members', requireAuth, require('./routes/members'));
app.use('/app/announcements', requireAuth, require('./routes/announcements'));
app.use('/app/tasks', requireAuth, require('./routes/tasks'));
app.use('/app/notes', requireAuth, require('./routes/notes'));
app.use('/app/settings', requireAuth, require('./routes/settings'));
app.use('/api', requireAuth, require('./routes/api'));

app.use((req, res) => {
  res.locals.churchName = res.locals.churchName || config.churchName;
  if (res.locals.user === undefined) res.locals.user = null;
  res.status(404).render('pages/404', { title: 'Page not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const rawStatus = err && (err.status || err.statusCode);
  const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500;
  // eslint-disable-next-line no-console
  console.error('[error]', err && err.message);
  const showMessage = process.env.SHOW_ERRORS === '1' || status < 500;
  const message = showMessage
    ? String((err && err.message) || 'Request failed')
    : 'Please try again. If this keeps happening, contact the workspace admin.';
  if (req.path.startsWith('/api/')) {
    return res.status(status).json({ error: status >= 500 && process.env.SHOW_ERRORS !== '1' ? 'Internal server error' : message });
  }
  // Errors from the body parsers above fire before the locals middleware runs,
  // so the error template's churchName/user locals may legitimately be absent.
  res.locals.churchName = res.locals.churchName || config.churchName;
  if (res.locals.user === undefined) res.locals.user = null;
  return res.status(status).render('pages/error', { title: 'Something went wrong', message }, (renderErr, html) => {
    if (renderErr) return res.type('text').send(message);
    return res.send(html);
  });
});

function ensureDemoData() {
  // Production mode never auto-creates the public demo workspace; an
  // operator can still seed deliberately with `npm run seed`.
  if (!config.demoMode) return;
  const db = getDb();
  const demo = db.prepare('SELECT id FROM users WHERE email = ?').get(config.demoEmail);
  if (!demo) {
    const { resetDemo } = require('./db/seed');
    resetDemo();
    // eslint-disable-next-line no-console
    console.log('[seed] created demo workspace and content on first run');
  }
}

function ensureSeries() {
  const { extendUpcoming } = require('./services/series');
  const db = getDb();
  db.prepare('SELECT id FROM workspaces').all().forEach((ws) => {
    try {
      extendUpcoming(ws.id, 84);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('[series] extend failed for workspace', ws.id, err && err.message);
    }
  });
}

if (require.main === module) {
  if (config.production) {
    const problems = config.productionProblems();
    if (problems.length) {
      // eslint-disable-next-line no-console
      console.error(`[config] refusing to start in production mode:\n${problems.map((p) => ` - ${p}`).join('\n')}`);
      process.exit(1);
    }
  }
  ensureDemoData();
  ensureSeries();
  const server = app.listen(config.port, config.host, () => {
    // eslint-disable-next-line no-console
    console.log(`Bayanihan Church Admin running on http://localhost:${config.port}`);
  });
  const shutdown = (signal) => {
    // eslint-disable-next-line no-console
    console.log(`[shutdown] ${signal} received, closing server`);
    server.close(() => {
      try { closeDb(); } catch { /* already closed */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
module.exports.ensureDemoData = ensureDemoData;
module.exports.ensureSeries = ensureSeries;
