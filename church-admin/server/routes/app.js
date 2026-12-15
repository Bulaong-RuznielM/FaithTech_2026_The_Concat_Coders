/* Dashboard (GET /app): greeting stats, next events, rail data. */
const express = require('express');
const { dashboard } = require('../services/stats');
const events = require('../services/events');
const announcements = require('../services/announcements');
const notes = require('../services/notes');
const tasks = require('../services/tasks');

const router = express.Router();

router.get('/', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  const stats = dashboard(ws);
  const upcomingList = events.upcoming(ws, 4);
  res.render('pages/dashboard', {
    title: 'Dashboard',
    active: 'dashboard',
    stats,
    nextEvents: upcomingList.slice(0, 2),
    latestAnnouncements: announcements.latest(ws, 3),
    upcomingList,
    notes: notes.list(ws, userId).slice(0, 4),
    taskCounts: tasks.counts(ws)
  });
});

module.exports = router;
