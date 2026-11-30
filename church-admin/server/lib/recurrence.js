/*
 * Recurrence expansion for church events.
 *
 * All calendar math is done on PHT date keys (Asia/Manila, fixed UTC+8, no DST)
 * using UTC arithmetic so the host machine's timezone can never leak in.
 * Instants are emitted as ISO UTC strings.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const PHT_OFFSET_MIN = 8 * 60;
const MAX_OCCURRENCES = 5000;

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatDateKey(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function parseDateKey(key) {
  const raw = String(key == null ? '' : key);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) throw new TypeError(`Invalid date key: ${raw}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    throw new TypeError(`Invalid date key: ${raw}`);
  }
  return { year, month, day, ms };
}

function normalizeTime(value) {
  const t = String(value == null ? '' : value).slice(0, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) throw new TypeError(`Invalid time: ${value}`);
  return t;
}

// PHT wall clock -> epoch ms. The explicit +08:00 keeps parsing absolute.
function phtWallToMs(dateKey, time) {
  return new Date(`${dateKey}T${time}:00+08:00`).getTime();
}

function phtDateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return formatDateKey(d.getTime() + PHT_OFFSET_MIN * 60 * 1000);
}

function occurrence(dateKey, startTime, endTime) {
  const startsMs = phtWallToMs(dateKey, startTime);
  let endsMs = phtWallToMs(dateKey, endTime);
  if (endsMs < startsMs) endsMs += DAY_MS; // overnight service
  return {
    occurrenceDate: dateKey,
    startsAt: new Date(startsMs).toISOString(),
    endsAt: new Date(endsMs).toISOString()
  };
}

function weekdayOf(ms) {
  return new Date(ms).getUTCDay();
}

function firstMatchingDayOfMonth(year, month, weekday, nth) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const day = 1 + ((weekday - firstDow + 7) % 7) + 7 * (nth - 1);
  return day <= daysInMonth ? day : null;
}

function occurrencesBetween(series, fromDateKey, toDateKey) {
  if (!series || typeof series !== 'object') throw new TypeError('series is required');
  const from = parseDateKey(fromDateKey);
  const to = parseDateKey(toDateKey);
  if (from.ms > to.ms) return [];

  const start = parseDateKey(series.starts_on);
  const until = series.until ? parseDateKey(series.until) : null;
  const startTime = normalizeTime(series.start_time);
  const endTime = normalizeTime(series.end_time);
  const freq = series.freq === 'monthly' ? 'monthly' : 'weekly';

  const results = [];
  const push = (ms) => {
    const key = formatDateKey(ms);
    results.push(occurrence(key, startTime, endTime));
  };

  if (freq === 'weekly') {
    const weekday = series.weekday == null ? weekdayOf(start.ms) : Number(series.weekday);
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      throw new TypeError(`Invalid weekday: ${series.weekday}`);
    }
    const offset = (weekday - weekdayOf(start.ms) + 7) % 7;
    let cursor = start.ms + offset * DAY_MS;
    if (cursor < from.ms) {
      const steps = Math.ceil((from.ms - cursor) / (7 * DAY_MS));
      cursor += steps * 7 * DAY_MS;
    }
    while (cursor <= to.ms && results.length < MAX_OCCURRENCES) {
      if (until && cursor > until.ms) break;
      push(cursor);
      cursor += 7 * DAY_MS;
    }
    return results;
  }

  const nth = series.monthlyNth == null ? 1 : Number(series.monthlyNth);
  if (!Number.isInteger(nth) || nth < 1 || nth > 4) {
    throw new TypeError(`Invalid monthlyNth: ${series.monthlyNth}`);
  }
  const weekday = series.weekday == null ? weekdayOf(start.ms) : Number(series.weekday);
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
    throw new TypeError(`Invalid weekday: ${series.weekday}`);
  }

  const fromMonth = from.year * 12 + (from.month - 1);
  const toMonth = to.year * 12 + (to.month - 1);
  let index = start.year * 12 + (start.month - 1);
  if (index < fromMonth) index = fromMonth;

  for (; index <= toMonth && results.length < MAX_OCCURRENCES; index++) {
    const year = Math.floor(index / 12);
    const month = (index % 12) + 1;
    const day = firstMatchingDayOfMonth(year, month, weekday, nth);
    if (day == null) continue;
    const ms = Date.UTC(year, month - 1, day);
    if (ms < start.ms) continue;
    if (ms < from.ms) continue;
    if (until && ms > until.ms) break;
    push(ms);
  }
  return results;
}

function occurrenceDateSet(series, fromDateKey, toDateKey) {
  return new Set(occurrencesBetween(series, fromDateKey, toDateKey).map((o) => o.occurrenceDate));
}

module.exports = { occurrencesBetween, occurrenceDateSet, phtDateKey };
