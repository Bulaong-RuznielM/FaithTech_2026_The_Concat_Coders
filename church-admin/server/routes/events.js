const express = require('express');
const events = require('../services/events');
const { setFlash } = require('../lib/http');

const router = express.Router();

router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const listScope = req.query.scope === 'past' ? 'past' : 'upcoming';
  const q = String(req.query.q || '').trim();
  res.render('pages/events', {
    title: 'Events',
    active: 'events',
    events: events.search(ws, { q, scope: listScope }),
    listScope, q
  });
});

router.post('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const title = String(req.body.title || '').trim().slice(0, 160);
  const date = String(req.body.date || '');
  const start = String(req.body.start || '');
  const end = String(req.body.end || '');
  const category = ['Service', 'Youth', 'Prayer', 'Meeting', 'Training', 'Outreach'].includes(req.body.category)
    ? req.body.category : 'Service';

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const validTime = /^\d{2}:\d{2}$/.test(start);
  const startDate = validDate && validTime ? new Date(`${date}T${start}:00+08:00`) : null;
  if (!title || !startDate || Number.isNaN(startDate.getTime())) {
    setFlash(res, 'error', 'Events need a title, a valid date and a start time.');
    return res.redirect('/app/events#new');
  }
  let endDate = /^\d{2}:\d{2}$/.test(end) ? new Date(`${date}T${end}:00+08:00`) : null;
  if (!endDate || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
    endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
  }

  events.create(ws, {
    title,
    description: String(req.body.description || '').trim().slice(0, 2000),
    category,
    startsAt: startDate.toISOString(),
    endsAt: endDate.toISOString(),
    location: String(req.body.location || 'Main Auditorium').trim().slice(0, 120) || 'Main Auditorium',
    room: String(req.body.room || '').trim().slice(0, 80),
    capacity: Number(req.body.capacity) || 0
  });
  setFlash(res, 'success', `${title} added to the calendar.`);
  return res.redirect('/app/events');
});

router.get('/:id', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const event = events.get(ws, Number(req.params.id));
  if (!event) return next();
  res.render('pages/event-detail', {
    title: event.title,
    active: 'events',
    event,
    isPast: new Date(event.starts_at).getTime() < Date.now()
  });
});

module.exports = router;
