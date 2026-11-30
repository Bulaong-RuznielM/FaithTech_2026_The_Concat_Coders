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
  res.render('pages/dashboard', {
    title: 'Dashboard',
    active: 'dashboard',
    stats,
    nextEvents: events.upcoming(ws, 2),
    latestAnnouncements: announcements.latest(ws, 3),
    upcomingList: events.upcoming(ws, 4),
    notes: notes.list(ws, userId).slice(0, 4),
    taskCounts: tasks.counts(ws)
  });
});

module.exports = router;
