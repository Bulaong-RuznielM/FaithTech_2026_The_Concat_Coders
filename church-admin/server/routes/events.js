/*
 * Events routes: planning list with scopes/filters, create/edit form with
 * strict date/time validation and conflict blocking (admin override is
 * recorded in history), recurring-series creation, detail tabs, status
 * actions, and all planning sub-actions (roles/assignments/checklist/
 * schedule/resources). Sub-actions 404 on foreign-workspace events.
 */
const express = require('express');
const events = require('../services/events');
const rooms = require('../services/rooms');
const planning = require('../services/planning');
const series = require('../services/series');
const members = require('../services/members');
const { findConflicts } = require('../services/conflicts');
const { getDb } = require('../db');
const { setFlash } = require('../lib/http');
const { TYPES, templateFor } = require('../lib/event-templates');
const fmt = require('../lib/format');

const router = express.Router();

function pht(dateKey, time) {
  const d = new Date(`${dateKey}T${time || '00:00'}:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Real calendar dates only: the regex alone lets 2026-02-30 / 2026-13-45
// through, which later throws RangeError from toISOString().
function parseDate(value) {
  return fmt.isValidDayKey(value) ? value : null;
}

function parseTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')) ? value : null;
}

function positiveInt(value, max = 100000) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.floor(n)) : null;
}

function buildDraft(body) {
  const errors = [];
  const date = parseDate(body.date);
  const endDate = parseDate(body.end_date) || date;
  const allDay = body.all_day === '1';
  const startTime = parseTime(body.start) || '09:00';
  const endTime = parseTime(body.end) || '11:00';
  if (!String(body.title || '').trim()) errors.push('Give the event a title.');
  if (!date) errors.push('Choose a valid date.');
  if (!endDate || (date && endDate < date)) errors.push('The end date cannot be before the start date.');
  if (!allDay && !parseTime(body.start)) errors.push('Choose a start time.');
  if (!allDay && endDate === date && endTime <= startTime) errors.push('The end time must be after the start time.');

  const eventType = TYPES.includes(body.event_type) ? body.event_type : 'Service';
  const setupMin = Math.min(1440, Math.max(0, Number(body.setup_min) || 0));
  const teardownMin = Math.min(1440, Math.max(0, Number(body.teardown_min) || 0));
  let startsAt = null;
  let endsAt = null;
  if (date && endDate) {
    startsAt = allDay ? pht(date, '00:00') : pht(date, startTime);
    endsAt = allDay ? pht(endDate, '23:59') : pht(endDate, endTime);
  }
  return {
    errors,
    draft: {
      title: String(body.title || '').trim().slice(0, 160),
      description: String(body.description || '').trim().slice(0, 2000),
      event_type: eventType,
      category: eventType,
      starts_at: startsAt,
      ends_at: endsAt,
      all_day: allDay ? 1 : 0,
      setup_at: startsAt ? new Date(new Date(startsAt).getTime() - setupMin * 60000).toISOString() : null,
      teardown_at: endsAt ? new Date(new Date(endsAt).getTime() + teardownMin * 60000).toISOString() : null,
      room_id: body.room_id ? Number(body.room_id) : null,
      location: String(body.location || '').trim().slice(0, 120) || null,
      expected_attendance: positiveInt(body.expected_attendance),
      visibility: body.visibility === 'public' ? 'public' : 'internal',
      notes: String(body.notes || '').trim().slice(0, 2000),
      status: body.status === 'pending' ? 'pending' : (body.status === 'published' ? 'published' : 'draft'),
      registration_required: body.registration_required === '1' ? 1 : 0,
      registration_capacity: positiveInt(body.registration_capacity),
      registration_deadline: parseDate(body.registration_deadline),
      contact_member_id: body.contact_member_id ? Number(body.contact_member_id) : null,
      setup_min: setupMin,
      teardown_min: teardownMin
    }
  };
}

function decorate(draft, workspaceId, excludeId) {
  if (!draft.starts_at || !draft.ends_at) return [];
  try {
    return findConflicts(getDb(), { workspaceId, event: draft, excludeId });
  } catch (e) {
    return [];
  }
}

function renderForm(req, res, { event = null, values = null, errors = [], conflicts = [] }) {
  const ws = res.locals.user.workspace_id;
  res.status(errors.length ? 422 : 200).render('pages/event-form', {
    title: event ? 'Edit event' : 'Plan an event',
    active: 'events',
    event,
    values,
    errors,
    conflicts,
    rooms: rooms.list(ws),
    types: TYPES,
    members: members.list(ws, { status: 'active' }),
    template: templateFor((values && values.event_type) || (event && event.event_type) || 'Service')
  });
}

// ---- list ----------------------------------------------------------------
router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const scope = ['upcoming', 'attention', 'drafts', 'past', 'all'].includes(req.query.scope) ? req.query.scope : 'upcoming';
  const filters = {
    scope,
    type: String(req.query.type || ''),
    room: String(req.query.room || ''),
    status: String(req.query.status || ''),
    q: String(req.query.q || '').trim()
  };
  const db = getDb();
  const list = events.list(ws, filters).map((ev) => {
    let conflicts = [];
    try { conflicts = findConflicts(db, { workspaceId: ws, event: ev, excludeId: ev.id, summaryOnly: true }); } catch (e) { conflicts = []; }
    return { ...ev, conflicts, conflictCount: conflicts.filter((c) => c.severity !== 'info').length };
  });
  res.render('pages/events', {
    title: 'Events',
    active: 'events',
    events: list,
    filters,
    rooms: rooms.list(ws),
    types: TYPES,
    attention: events.attentionCounts(ws),
    today: fmt.todayKey()
  });
});

// ---- create --------------------------------------------------------------
router.get('/new', (req, res) => {
  const type = TYPES.includes(req.query.type) ? req.query.type : 'Service';
  const date = fmt.isValidDayKey(req.query.date) ? req.query.date : fmt.todayKey();
  const tpl = templateFor(type);
  const ws = res.locals.user.workspace_id;
  const defaultRoom = rooms.findByName(ws, tpl.room);
  renderForm(req, res, {
    values: {
      title: '', description: '', event_type: type, date, end_date: date,
      start: '09:00', end: '11:00', all_day: false, room_id: defaultRoom ? defaultRoom.id : '',
      location: tpl.room, setup_min: 30, teardown_min: 15, expected_attendance: '',
      visibility: 'internal', notes: '', status: 'draft', repeat: 'none', repeat_until: '',
      registration_required: false, registration_capacity: '', registration_deadline: '', contact_member_id: ''
    }
  });
});

router.post('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const { errors, draft } = buildDraft(req.body);
  const room = draft.room_id ? rooms.get(ws, draft.room_id) : null;
  if (draft.room_id && !room) errors.push('Choose a valid room.');
  if (room) {
    draft.location = room.name;
    draft.room = room.name;
    draft.capacity = room.capacity;
  }
  const values = { ...req.body, all_day: req.body.all_day === '1' };
  if (errors.length) return renderForm(req, res, { values, errors });

  const conflicts = decorate(draft, ws, null);
  const blocks = conflicts.filter((c) => c.severity === 'block');
  const override = req.body.override === '1' && res.locals.user.role === 'admin';
  if (blocks.length && !override) {
    return renderForm(req, res, { values, errors: ['This event conflicts with an existing booking. Move it, or override as an admin.'], conflicts });
  }

  const repeat = ['weekly', 'monthly'].includes(req.body.repeat) ? req.body.repeat : 'none';
  if (repeat !== 'none') {
    const startTime = parseTime(req.body.start);
    const endTime = parseTime(req.body.end);
    if (!startTime || !endTime) return renderForm(req, res, { values, errors: ['Choose a start and end time for a repeating event.'] });
    const [y, m, d] = req.body.date.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    // Bound materialization to the rolling ~6 months the form promises, so a
    // far-future repeat_until cannot insert thousands of occurrences.
    let until = parseDate(req.body.repeat_until);
    if (!until || until < req.body.date) until = series.addDays(req.body.date, 84);
    const maxUntil = series.addDays(req.body.date, 186);
    if (until > maxUntil) until = maxUntil;
    const seriesId = series.create(ws, res.locals.user.id, {
      title: draft.title,
      description: draft.description,
      event_type: draft.event_type,
      room_id: draft.room_id,
      freq: repeat,
      weekday,
      monthlyNth: repeat === 'monthly' ? Math.min(4, Math.max(1, Number(req.body.monthly_nth) || 1)) : null,
      start_time: startTime,
      end_time: endTime,
      starts_on: req.body.date,
      until,
      setup_min: draft.setup_min,
      teardown_min: draft.teardown_min,
      expected_attendance: draft.expected_attendance
    });
    series.materialize(ws, seriesId, series.addDays(req.body.date, -28), until);
    setFlash(res, 'success', `Recurring series created. ${blocks.length ? 'Admin override recorded.' : ''}`);
    return res.redirect('/app/events?scope=upcoming');
  }

  const id = events.create(ws, res.locals.user.id, { ...draft, room: draft.location });
  if (override && blocks.length) {
    events.addHistory(getDb(), id, res.locals.user.id, 'conflict-override', { conflicts });
  }
  const warn = conflicts.filter((c) => c.severity !== 'info').length;
  setFlash(res, 'success', warn ? `Event saved with ${warn} warning${warn === 1 ? '' : 's'}.` : 'Event created.');
  return res.redirect(`/app/events/${id}`);
});

// ---- detail --------------------------------------------------------------
router.get('/:id', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const event = events.get(ws, Number(req.params.id));
  if (!event) return next();
  const tab = ['overview', 'team', 'planning', 'conflicts', 'history'].includes(req.query.tab) ? req.query.tab : 'overview';
  let conflicts = [];
  try { conflicts = findConflicts(getDb(), { workspaceId: ws, event, excludeId: event.id }); } catch (e) { conflicts = []; }
  const suggestions = {};
  if (tab === 'team') {
    event.roles.forEach((role) => {
      suggestions[role.role_name] = planning.suggestVolunteers(ws, event.id, role.role_name, 4);
    });
  }
  let slots = [];
  if (tab === 'conflicts' && event.room_id) {
    try {
      const { suggestSlots } = require('../services/conflicts');
      slots = suggestSlots(getDb(), { workspaceId: ws, roomId: event.room_id, durationMin: Math.round((new Date(event.ends_at) - new Date(event.starts_at)) / 60000), fromDateKey: fmt.todayKey(), days: 14 });
    } catch (e) { slots = []; }
  }
  res.render('pages/event-detail', {
    title: event.title,
    active: 'events',
    event,
    tab,
    conflicts,
    suggestions,
    slots,
    members: members.list(ws, { status: 'active' }),
    isPast: new Date(event.ends_at).getTime() < Date.now()
  });
});

// ---- edit ----------------------------------------------------------------
router.get('/:id/edit', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const event = events.get(ws, Number(req.params.id));
  if (!event) return next();
  let conflicts = [];
  try { conflicts = findConflicts(getDb(), { workspaceId: ws, event, excludeId: event.id }); } catch (e) { conflicts = []; }
  renderForm(req, res, {
    event,
    values: {
      ...event,
      date: fmt.phtDateKey(event.starts_at),
      end_date: fmt.phtDateKey(new Date(new Date(event.ends_at).getTime() - 1000).toISOString()),
      start: fmt.timeInput(event.starts_at),
      end: fmt.timeInput(event.ends_at),
      all_day: Boolean(event.all_day),
      repeat: 'none'
    },
    conflicts
  });
});

router.post('/:id', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const existing = events.get(ws, Number(req.params.id));
  if (!existing) return next();
  const { errors, draft } = buildDraft(req.body);
  const room = draft.room_id ? rooms.get(ws, draft.room_id) : null;
  if (draft.room_id && !room) errors.push('Choose a valid room.');
  if (room) { draft.location = room.name; draft.room = room.name; draft.capacity = room.capacity; }
  const values = { ...req.body, all_day: req.body.all_day === '1' };
  if (errors.length) return renderForm(req, res, { event: existing, values, errors });

  const conflicts = decorate(draft, ws, existing.id);
  const blocks = conflicts.filter((c) => c.severity === 'block');
  const override = req.body.override === '1' && res.locals.user.role === 'admin';
  if (blocks.length && !override) {
    return renderForm(req, res, { event: existing, values, errors: ['This change conflicts with an existing booking. Move it, or override as an admin.'], conflicts });
  }
  events.update(ws, existing.id, { ...draft, room: draft.location }, res.locals.user.id);
  if (override && blocks.length) events.addHistory(getDb(), existing.id, res.locals.user.id, 'conflict-override', { conflicts });
  setFlash(res, 'success', 'Event updated.');
  res.redirect(`/app/events/${existing.id}`);
});

// ---- status --------------------------------------------------------------
router.post('/:id/status', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const event = events.get(ws, Number(req.params.id));
  if (!event) return next();
  const action = req.body.action;
  if (action === 'approve') events.setStatus(ws, event.id, 'approved', res.locals.user.id);
  else if (action === 'publish') events.setStatus(ws, event.id, 'published', res.locals.user.id);
  else if (action === 'cancel') events.setStatus(ws, event.id, 'cancelled', res.locals.user.id, { reason: req.body.reason });
  else if (action === 'complete') events.setStatus(ws, event.id, 'completed', res.locals.user.id, { attendance: positiveInt(req.body.attendance) });
  else if (action === 'draft') events.setStatus(ws, event.id, 'draft', res.locals.user.id);
  setFlash(res, 'success', 'Event status updated.');
  res.redirect(`/app/events/${event.id}`);
});

// ---- planning ------------------------------------------------------------
router.post('/:id/roles', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.addRole(ws, Number(req.params.id), { roleName: req.body.role_name, needed: req.body.needed_count }, res.locals.user.id);
  res.redirect(`/app/events/${req.params.id}?tab=team`);
});

router.post('/:id/roles/:roleId/delete', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.removeRole(ws, Number(req.params.id), Number(req.params.roleId));
  res.redirect(`/app/events/${req.params.id}?tab=team`);
});

router.post('/:id/assign', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.assign(ws, Number(req.params.id), {
    memberId: req.body.member_id,
    roleName: req.body.role_name,
    isLead: req.body.is_lead ? 1 : 0
  }, res.locals.user.id);
  res.redirect(`/app/events/${req.params.id}?tab=team`);
});

router.post('/:id/assignments/:aid/status', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.setAssignmentStatus(ws, Number(req.params.id), Number(req.params.aid), req.body.status || 'confirmed', res.locals.user.id);
  res.redirect(`/app/events/${req.params.id}?tab=team`);
});

router.post('/:id/assignments/:aid/delete', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.removeAssignment(ws, Number(req.params.id), Number(req.params.aid));
  res.redirect(`/app/events/${req.params.id}?tab=team`);
});

router.post('/:id/checklist', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  const due = parseDate(req.body.due_at) ? pht(req.body.due_at, '09:00') : null;
  planning.addChecklistItem(ws, Number(req.params.id), { title: req.body.title, dueAt: due, assignee: req.body.assignee || null });
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

router.post('/:id/checklist/:cid/toggle', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.toggleChecklist(ws, Number(req.params.id), Number(req.params.cid));
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

router.post('/:id/checklist/:cid/delete', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.removeChecklist(ws, Number(req.params.id), Number(req.params.cid));
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

router.post('/:id/schedule', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const event = events.get(ws, Number(req.params.id));
  if (!event) return next();
  const dateKey = fmt.phtDateKey(event.starts_at);
  const start = parseTime(req.body.start) ? pht(dateKey, req.body.start) : null;
  const end = parseTime(req.body.end) ? pht(dateKey, req.body.end) : null;
  planning.addScheduleItem(ws, event.id, {
    startAt: start, endAt: end, title: req.body.title, owner: req.body.owner || null, notes: req.body.notes
  });
  res.redirect(`/app/events/${event.id}?tab=planning`);
});

router.post('/:id/schedule/:sid/delete', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.removeScheduleItem(ws, Number(req.params.id), Number(req.params.sid));
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

router.post('/:id/resources', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.addResource(ws, Number(req.params.id), { name: req.body.name, quantity: req.body.quantity });
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

router.post('/:id/resources/:rid/status', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.setResourceStatus(ws, Number(req.params.id), Number(req.params.rid), req.body.status || 'needed');
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

router.post('/:id/resources/:rid/delete', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  if (!events.get(ws, Number(req.params.id))) return next();
  planning.removeResource(ws, Number(req.params.id), Number(req.params.rid));
  res.redirect(`/app/events/${req.params.id}?tab=planning`);
});

module.exports = router;
