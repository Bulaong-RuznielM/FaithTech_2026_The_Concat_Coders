const path = require('node:path');
const express = require('express');
const config = require('./config');
const { getDb } = require('./db');
const { attachUser, requireAuth } = require('./auth');
const { readFlash } = require('./lib/http');
const { icon } = require('./lib/icons');
const fmt = require('./lib/format');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), {
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));

app.use(attachUser);
app.use((req, res, next) => {
  res.locals.churchName = res.locals.user ? res.locals.user.workspace_name : config.churchName;
  res.locals.icon = icon;
  res.locals.fmt = fmt;
  res.locals.flash = readFlash(req, res);
  res.locals.initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  res.locals.currentPath = req.path;
  next();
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
app.use('/api', requireAuth, require('./routes/api'));

app.use((req, res) => {
  res.status(404).render('pages/404', { title: 'Page not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // eslint-disable-next-line no-console
  console.error('[error]', err && err.message);
  res.status(500).render('pages/error', {
    title: 'Something went wrong',
    message: process.env.SHOW_ERRORS === '1'
      ? String(err && err.message)
      : 'Please try again. If this keeps happening, restart the demo with npm run reset.'
  });
});

function ensureDemoData() {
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
  ensureDemoData();
  ensureSeries();
  app.listen(config.port, config.host, () => {
    // eslint-disable-next-line no-console
    console.log(`Bayanihan Church Admin running on http://localhost:${config.port}`);
  });
}

module.exports = app;
module.exports.ensureDemoData = ensureDemoData;
module.exports.ensureSeries = ensureSeries;
