// Day arithmetic on local "day keys" (YYYY-MM-DD).
// A training day rolls over at 3am local time, so a session at 00:40 still
// counts for the evening it belongs to.

export const ROLLOVER_HOURS = 3;

const pad = (n) => String(n).padStart(2, '0');

function fmt(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The training-day key for a moment in time. */
export function dayKey(date = new Date()) {
  const d = new Date(date.getTime());
  d.setHours(d.getHours() - ROLLOVER_HOURS);
  return fmt(d);
}

export function isDayKey(k) {
  return typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
}

/** A day key as a Date at local noon (noon keeps daylight-saving shifts harmless). */
export function parseKey(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDays(k, n) {
  const d = parseKey(k);
  d.setDate(d.getDate() + n);
  return fmt(d);
}

/** Whole days from a to b (positive when b is later). */
export function diffDays(a, b) {
  return Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 864e5);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(k) {
  return parseKey(k).getDay();
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function weekdayShort(k) {
  return WD[weekday(k)];
}

/** "Mon, Dec 28" */
export function prettyDay(k) {
  const d = parseKey(k);
  return `${WD[d.getDay()]}, ${MO[d.getMonth()]} ${d.getDate()}`;
}

/** "Dec 28" */
export function shortDay(k) {
  const d = parseKey(k);
  return `${MO[d.getMonth()]} ${d.getDate()}`;
}

/** "today", "yesterday", "3 days ago", or a short date for anything older than a week. */
export function relativeDay(k, today) {
  const n = diffDays(k, today);
  if (n === 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n === -1) return 'tomorrow';
  if (n > 1 && n < 7) return `${n} days ago`;
  return shortDay(k);
}

/** The n day keys ending at `end`, oldest first. */
export function lastDays(end, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(end, -i));
  return out;
}

/** Greeting word for the current clock time. */
export function partOfDay(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return 'night';
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}
