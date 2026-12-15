/* Public landing page (GET /) with live counters from the demo workspace. */
const express = require('express');
const config = require('../config');
const { findUserByEmail } = require('../services/users');
const { overview } = require('../services/stats');
const events = require('../services/events');

const router = express.Router();

router.get('/', (req, res) => {
  let publicStats = null;
  const demo = findUserByEmail(config.demoEmail);
  if (demo) {
    const counts = overview(demo.workspace_id);
    publicStats = {
      members: counts.members,
      upcoming: events.upcomingCount(demo.workspace_id),
      volunteers: events.volunteersScheduled(demo.workspace_id)
    };
  }
  res.render('pages/landing', {
    title: 'Church admin, simplified',
    churchName: config.churchName,
    user: res.locals.user || null,
    publicStats
  });
});

module.exports = router;
