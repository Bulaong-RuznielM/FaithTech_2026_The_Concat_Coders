/*
 * Calendar (GET /app/calendar): month/week/day/agenda views in Manila time
 * with type/room/status/conflict filters and week-view lane layout.
 * Invalid `date` query values fall back to the next event (never 500).
 */
const express = require('express');
const events = require('../services/events');
const rooms = require('../services/rooms');
const { findConflicts } = require('../services/conflicts');
const { getDb } = require('../db');
const fmt = require('../lib/format');
const { TYPES } = require('../lib/event-templates');

const router = express.Router();
const TOP_HOUR = 6;
const BOTTOM_HOUR = 22;
const DAY_MINUTES = (BOTTOM_HOUR - TOP_HOUR) * 60;

function pad(n) { return String(n).padStart(2, '0'); }

function addDaysKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function startOfWeekKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDaysKey(key, -((dow + 6) % 7));
}

function dayStartIso(key) { return new Date(`${key}T00:00:00+08:00`).toISOString(); }

function touchesDay(ev, key) {
  const start = new Date(`${key}T00:00:00+08:00`).getTime();
  const end = start + 86400000;
  return new Date(ev.starts_at).getTime() < end && new Date(ev.ends_at).getTime() > start;
}

function minutesFromTop(iso, key) {
  const t = new Date(iso).getTime() - new Date(`${key}T00:00:00+08:00`).getTime();
  return t / 60000;
}

function decorate(ev, workspaceId) {
  let conflicts = [];
  try {
    conflicts = findConflicts(getDb(), { workspaceId, event: ev, excludeId: ev.id, summaryOnly: true });
  } catch (e) {
    conflicts = [];
  }
  return { ...ev, conflicts, conflictCount: conflicts.filter((c) => c.severity !== 'info').length };
}

function assignLanes(items) {
  const lanes = [];
  const sorted = items.slice().sort((a, b) => a.startMin - b.startMin);
  sorted.forEach((item) => {
    let lane = lanes.findIndex((lastEnd) => lastEnd <= item.startMin);
    if (lane === -1) { lane = lanes.length; lanes.push(0); }
    item.lane = lane;
    lanes[lane] = item.endMin;
  });
  const laneCount = Math.max(1, lanes.length);
  sorted.forEach((item) => { item.laneCount = laneCount; });
  return sorted;
}

router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const today = fmt.todayKey();
  const view = ['month', 'week', 'day', 'agenda'].includes(req.query.view) ? req.query.view : 'month';
  // isValidDayKey rejects impossible dates (2026-13-45, 2026-02-30) that the
  // shape regex alone accepts and that crash dayStartIso below.
  let dateKey = today;
  if (fmt.isValidDayKey(req.query.date)) {
    dateKey = req.query.date;
  } else {
    const nextEvent = events.upcoming(ws, 1)[0];
    if (nextEvent) dateKey = fmt.phtDateKey(nextEvent.starts_at);
  }
  const [year, month] = dateKey.split('-').map(Number);

  let fromKey;
  let toKey;
  if (view === 'month' || view === 'agenda') {
    fromKey = `${year}-${pad(month)}-01`;
    const nextMonth = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
    toKey = `${nextMonth.y}-${pad(nextMonth.m)}-01`;
  } else if (view === 'week') {
    fromKey = startOfWeekKey(dateKey);
    toKey = addDaysKey(fromKey, 7);
  } else {
    fromKey = dateKey;
    toKey = addDaysKey(dateKey, 1);
  }

  let list = events.between(ws, dayStartIso(fromKey), dayStartIso(toKey), { includeDrafts: true })
    .map((ev) => decorate(ev, ws));

  const filters = {
    type: String(req.query.type || ''),
    room: String(req.query.room || ''),
    status: String(req.query.status || ''),
    conflicts: req.query.conflicts === '1'
  };
  if (!filters.status) list = list.filter((ev) => ev.status !== 'draft' && ev.status !== 'pending');
  if (filters.type) list = list.filter((ev) => ev.event_type === filters.type);
  if (filters.room) list = list.filter((ev) => String(ev.room_id || '') === filters.room);
  if (filters.status) list = list.filter((ev) => ev.status === filters.status);
  if (filters.conflicts) list = list.filter((ev) => ev.conflictCount > 0);

  // Month grid
  let weeks = [];
  if (view === 'month') {
    weeks = fmt.monthMatrix(year, month).map((week) => week.map((day) => {
      if (!day) return null;
      const key = `${year}-${pad(month)}-${pad(day)}`;
      const dayEvents = list.filter((ev) => touchesDay(ev, key));
      const allDay = dayEvents.filter((ev) => ev.all_day);
      const timed = dayEvents.filter((ev) => !ev.all_day).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
      const shown = allDay.concat(timed).slice(0, 3);
      return {
        day, key, isToday: key === today,
        events: shown,
        extra: Math.max(0, dayEvents.length - shown.length),
        conflict: dayEvents.some((ev) => ev.conflictCount > 0)
      };
    }));
  }

  // Week/day columns
  const weekKeys = view === 'week'
    ? Array.from({ length: 7 }, (_, i) => addDaysKey(fromKey, i))
    : [dateKey];
  const columns = weekKeys.map((key) => {
    const dayEvents = list.filter((ev) => touchesDay(ev, key));
    const allDay = dayEvents.filter((ev) => ev.all_day || fmt.phtDateKey(ev.starts_at) !== fmt.phtDateKey(new Date(new Date(ev.ends_at).getTime() - 1000).toISOString()));
    const timed = dayEvents.filter((ev) => !allDay.includes(ev)).map((ev) => {
      const startMin = Math.max(0, Math.min(DAY_MINUTES, minutesFromTop(ev.starts_at, key) - TOP_HOUR * 60));
      const rawEnd = minutesFromTop(ev.ends_at, key) - TOP_HOUR * 60;
      const endMin = Math.max(startMin + 20, Math.min(DAY_MINUTES, rawEnd));
      return {
        ...ev,
        startMin,
        endMin,
        topPct: (startMin / DAY_MINUTES) * 100,
        heightPct: Math.max(2.5, ((endMin - startMin) / DAY_MINUTES) * 100)
      };
    });
    const [y, m, d] = key.split('-').map(Number);
    const label = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    return {
      key, label, dayNum: d, isToday: key === today,
      allDay, timed: assignLanes(timed)
    };
  });

  // Agenda grouped by day
  const agenda = [];
  list.forEach((ev) => {
    const key = fmt.phtDateKey(ev.starts_at);
    let group = agenda.find((g) => g.key === key);
    if (!group) { group = { key, label: fmt.keyToLabel(key), events: [] }; agenda.push(group); }
    group.events.push(ev);
  });
  agenda.sort((a, b) => a.key.localeCompare(b.key));

  const [y2, m2, d2] = dateKey.split('-').map(Number);
  const longLabel = new Date(Date.UTC(y2, m2 - 1, d2)).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC'
  });

  let prevDate;
  let nextDate;
  if (view === 'month' || view === 'agenda') {
    prevDate = month === 1 ? `${year - 1}-12-01` : `${year}-${pad(month - 1)}-01`;
    nextDate = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  } else if (view === 'week') {
    prevDate = addDaysKey(fromKey, -7);
    nextDate = addDaysKey(fromKey, 7);
  } else {
    prevDate = addDaysKey(dateKey, -1);
    nextDate = addDaysKey(dateKey, 1);
  }

  const queryString = (overrides = {}) => {
    const params = new URLSearchParams();
    const values = { view, date: dateKey, type: filters.type, room: filters.room, status: filters.status, conflicts: filters.conflicts ? '1' : '', ...overrides };
    Object.entries(values).forEach(([k, v]) => { if (v) params.set(k, v); });
    return params.toString();
  };

  res.render('pages/calendar', {
    title: 'Calendar',
    active: 'calendar',
    view,
    dateKey,
    longLabel,
    fromKey,
    toKey,
    weeks,
    columns,
    agenda,
    list,
    filters,
    rooms: rooms.list(ws),
    types: TYPES,
    monthLabel: fmt.monthLabel(year, month),
    prevDate,
    nextDate,
    queryString,
    topHour: TOP_HOUR,
    bottomHour: BOTTOM_HOUR,
    hours: Array.from({ length: BOTTOM_HOUR - TOP_HOUR }, (_, i) => TOP_HOUR + i),
    weekdays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
  });
});

module.exports = router;
