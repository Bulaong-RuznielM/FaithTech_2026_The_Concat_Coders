/*
 * Date/time formatting in Asia/Manila (the stored instants are UTC).
 * Formatters are cached per timezone — Intl construction is expensive and
 * these helpers run for every timestamp on a page. `isValidDayKey` is the
 * single source of truth for real-calendar-date validation.
 */
const config = require('../config');

const TZ = config.timezone;
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Intl.DateTimeFormat construction is expensive and these helpers run for
// every timestamp on a page; cache one formatter per timezone.
const formatterCache = new Map();
function formatterFor(tz) {
  let fmt = formatterCache.get(tz);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: true, weekday: 'short'
    });
    formatterCache.set(tz, fmt);
  }
  return fmt;
}

function parts(iso, tz = TZ) {
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const fmt = formatterFor(tz);
  const o = {};
  for (const p of fmt.formatToParts(d)) o[p.type] = p.value;
  return o;
}

function fmtDate(iso) {
  const p = parts(iso);
  return p ? `${p.weekday}, ${MONTHS[Number(p.month) - 1]} ${Number(p.day)}` : '—';
}

function fmtDateShort(iso) {
  const p = parts(iso);
  return p ? `${MONTHS[Number(p.month) - 1]} ${Number(p.day)}` : '—';
}

function fmtTime(iso) {
  const p = parts(iso);
  if (!p) return '—';
  return `${String(Number(p.hour)).padStart(2, '0')}:${p.minute} ${p.dayPeriod}`;
}

function fmtDateYear(iso) {
  const p = parts(iso);
  return p ? `${MONTHS[Number(p.month) - 1]} ${Number(p.day)}, ${p.year}` : '—';
}

function fmtStamp(iso) {
  const p = parts(iso);
  return p ? `${p.weekday}, ${MONTHS[Number(p.month) - 1]} ${Number(p.day)}` : '—';
}

function timeInput(iso) {
  const p = parts(iso);
  if (!p) return '';
  let hour = Number(p.hour) % 12;
  if (p.dayPeriod === 'PM') hour += 12;
  if (hour === 12 && p.dayPeriod === 'AM') hour = 0;
  return `${String(hour).padStart(2, '0')}:${p.minute}`;
}

function fmtDateTime(iso) {
  return `${fmtDate(iso)} · ${fmtTime(iso)}`;
}

function fmtDayNum(iso) {
  const p = parts(iso);
  return p ? Number(p.day) : null;
}

function fmtWeekday(iso) {
  const p = parts(iso);
  return p ? p.weekday.toUpperCase() : '—';
}

// Calendar helpers. All "calendar days" are computed in Manila time.
function phtDateKey(iso) {
  const p = parts(iso);
  return p ? `${p.year}-${p.month}-${p.day}` : null;
}

function todayKey(now = new Date()) {
  return phtDateKey(now.toISOString());
}

function keyToLabel(key) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 4, 0, 0)); // 12:00 PHT
  return `${DAYS[dt.getUTCDay()] ? dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }) : ''}, ${MONTHS[m - 1]} ${d}`;
}

function monthMatrix(year, month) {
  // month is 1-based. Week starts Monday.
  const first = new Date(Date.UTC(year, month - 1, 1));
  const startOffset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

function monthLabel(year, month) {
  return `${MONTHS[month - 1]} ${year}`;
}

function relative(iso, now = new Date()) {
  const d = new Date(iso);
  const diff = d.getTime() - now.getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  if (mins < 60) return diff >= 0 ? `in ${mins} min` : `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return diff >= 0 ? `in ${hours} h` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  return diff >= 0 ? `in ${days} d` : `${days} d ago`;
}

function greeting(now = new Date()) {
  const p = parts(now.toISOString());
  if (!p) return 'Hello';
  let hour = Number(p.hour) % 12;
  if (p.dayPeriod === 'PM') hour += 12;
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function isValidDayKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!m) return false;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

module.exports = {
  TZ, DAYS, MONTHS, fmtDate, fmtDateShort, fmtDateYear, fmtStamp, timeInput, fmtTime, fmtDateTime, fmtDayNum,
  fmtWeekday, phtDateKey, todayKey, keyToLabel, monthMatrix, monthLabel, relative, isValidDayKey, greeting
};
