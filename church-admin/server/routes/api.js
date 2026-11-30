const express = require('express');
const events = require('../services/events');
const notes = require('../services/notes');

const router = express.Router();

// Calendar feed: GET /api/events?from=ISO&to=ISO
router.get('/events', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const from = new Date(req.query.from || Date.now());
  const to = new Date(req.query.to || new Date(Date.now() + 6 * 7 * 86400000));
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return res.status(400).json({ error: 'from and to must be valid dates' });
  }
  const rows = events.between(ws, from.toISOString(), to.toISOString());
  res.json({ count: rows.length, events: rows });
});

// Quick note from the dashboard rail.
router.post('/notes', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  const body = String((req.body && req.body.body) || '').trim();
  if (!body) return res.status(400).json({ error: 'Note is empty' });
  const id = notes.add(ws, userId, body);
  return res.status(201).json({ id, body: body.slice(0, 500) });
});

router.delete('/notes/:id', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  notes.remove(ws, userId, Number(req.params.id));
  res.json({ ok: true });
});

module.exports = router;
