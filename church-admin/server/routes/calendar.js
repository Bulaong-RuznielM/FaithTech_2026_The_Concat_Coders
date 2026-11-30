const express = require('express');
const events = require('../services/events');
const fmt = require('../lib/format');

const router = express.Router();

function parseMonth(value) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  return { year, month };
}

router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const today = fmt.todayKey();
  const [ty, tm] = today.split('-').map(Number);
  const parsed = parseMonth(req.query.month) || { year: ty, month: tm };

  // Default the calendar to the month of the next upcoming event.
  if (!req.query.month) {
    const nextEvent = events.upcoming(ws, 1)[0];
    if (nextEvent) {
      const key = fmt.phtDateKey(nextEvent.starts_at);
      const [y, m] = key.split('-').map(Number);
      parsed.year = y;
      parsed.month = m;
    }
  }
  const resolvedEvents = events.byMonth(ws, parsed.year, parsed.month);

  const weeks = fmt.monthMatrix(parsed.year, parsed.month).map((week) => week.map((day) => {
    if (!day) return null;
    const key = `${parsed.year}-${String(parsed.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { day, key, isToday: key === today, count: (resolvedEvents.get(key) || []).length };
  }));

  const firstEventDay = [...resolvedEvents.keys()].sort()[0] || null;
  const selectedDay = fmt.isValidDayKey(req.query.day)
    ? req.query.day
    : (resolvedEvents.has(today) ? today : firstEventDay);
  const agenda = selectedDay ? events.forDay(ws, selectedDay) : [];

  const prev = parsed.month === 1 ? { year: parsed.year - 1, month: 12 } : { year: parsed.year, month: parsed.month - 1 };
  const next = parsed.month === 12 ? { year: parsed.year + 1, month: 1 } : { year: parsed.year, month: parsed.month + 1 };

  res.render('pages/calendar', {
    title: 'Calendar',
    active: 'calendar',
    weeks,
    monthLabel: fmt.monthLabel(parsed.year, parsed.month),
    monthKey: `${parsed.year}-${String(parsed.month).padStart(2, '0')}`,
    prevMonth: `${prev.year}-${String(prev.month).padStart(2, '0')}`,
    nextMonth: `${next.year}-${String(next.month).padStart(2, '0')}`,
    selectedDay,
    selectedLabel: selectedDay ? fmt.keyToLabel(selectedDay) : null,
    agenda,
    weekdayNames: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
  });
});

module.exports = router;
