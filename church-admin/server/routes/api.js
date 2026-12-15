/*
 * JSON API (all behind requireAuth): calendar event feed, live conflict
 * check for the event form, free-room slot suggestions, and quick notes.
 * Errors are JSON; invalid ranges/types return 400 or empty results, never 500.
 */
const express = require('express');
const events = require('../services/events');
const notes = require('../services/notes');
const { findConflicts, suggestSlots } = require('../services/conflicts');
const { getDb } = require('../db');
const fmt = require('../lib/format');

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

// Live conflict check for the event form.
router.post('/events/check', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const b = req.body || {};
  if (!b.starts_at || !b.ends_at) return res.status(400).json({ error: 'starts_at and ends_at are required' });
  const draft = {
    title: b.title || 'Untitled event',
    starts_at: b.starts_at,
    ends_at: b.ends_at,
    setup_at: b.setup_at || null,
    teardown_at: b.teardown_at || null,
    room_id: b.room_id ? Number(b.room_id) : null,
    expected_attendance: b.expected_attendance ? Number(b.expected_attendance) : null,
    status: b.status || 'draft'
  };
  let conflicts = [];
  try {
    conflicts = findConflicts(getDb(), { workspaceId: ws, event: draft, excludeId: b.eventId || null });
  } catch (e) {
    conflicts = [];
  }
  return res.json({ conflicts });
});

router.get('/events/suggest-slots', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const roomId = Number(req.query.room_id);
  const durationMin = Number(req.query.duration) || 120;
  if (!roomId) return res.json({ slots: [] });
  let slots = [];
  try {
    slots = suggestSlots(getDb(), {
      workspaceId: ws, roomId, durationMin,
      fromDateKey: req.query.from || fmt.todayKey(), days: Number(req.query.days) || 14
    });
  } catch (e) {
    slots = [];
  }
  return res.json({ slots });
});


// Quick note from the dashboard rail.
router.post('/notes', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  const rawBody = req.body && req.body.body;
  const body = (typeof rawBody === 'string' ? rawBody : '').trim();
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
