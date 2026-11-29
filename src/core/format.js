// Dates and numbers as the screen shows them: English, in the person's own time zone, whatever the browser's locale.
// A broken date (a damaged file) is "unknown time", never a crash.

const LOCALE = 'en-US';

/** The device's IANA time zone ("UTC" when the browser does not say). */
export function deviceTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

/** `tz` if the browser knows it, else the device's. */
export function safeTimeZone(tz) {
  if (typeof tz !== 'string' || !tz) return deviceTimeZone();
  try { new Intl.DateTimeFormat(LOCALE, { timeZone: tz }); return tz; } catch { return deviceTimeZone(); }
}

// Making an Intl formatter is slow next to using one: they are made once per time zone and kind, then reused.
const cache = new Map();
function fmt(kind, timeZone, options) {
  const key = `${kind}|${timeZone}`;
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat(LOCALE, { ...options, timeZone }));
  return cache.get(key);
}
let rtf = null;

const valid = (iso) => typeof iso === 'string' && Number.isFinite(Date.parse(iso));
const dayKey = (d, timeZone) => fmt('day', timeZone, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** "10:05 PM" today, "Nov 20, 10:05 PM" another day. */
export function formatClock(iso, { timeZone = deviceTimeZone(), now = new Date() } = {}) {
  if (!valid(iso)) return 'unknown time';
  const d = new Date(iso);
  const time = fmt('time', timeZone, { hour: 'numeric', minute: '2-digit' }).format(d);
  if (dayKey(d, timeZone) === dayKey(now, timeZone)) return time;
  return `${fmt('date', timeZone, { month: 'short', day: 'numeric' }).format(d)}, ${time}`;
}

/** "10:05 PM", without the day (where the day is already given, as in the day off screen). */
export function formatTime(iso, { timeZone = deviceTimeZone() } = {}) {
  if (!valid(iso)) return '';
  return fmt('time', timeZone, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

/** "just now", "40 minutes ago", "in 15 minutes", "3 hours ago", "yesterday". */
export function formatRelative(iso, now = new Date()) {
  if (!valid(iso)) return 'at an unknown time';
  const diff = (new Date(iso).getTime() - now.getTime()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'just now';
  if (!rtf) rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

/** "18 h 30 min", "45 min", "2 h" between two ISO times ("" when either is broken). */
export function formatDuration(fromIso, toIso) {
  if (!valid(fromIso) || !valid(toIso)) return '';
  const min = Math.max(0, Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60000));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "in about 20 min", "in about 3 h" until an ISO time ("" when it is broken or past). */
export function formatUntil(iso, now = new Date()) {
  if (!valid(iso)) return '';
  const min = Math.round((Date.parse(iso) - now.getTime()) / 60000);
  if (min <= 0) return 'now';
  if (min < 60) return `in about ${Math.max(5, Math.round(min / 5) * 5)} min`;
  return `in about ${Math.round(min / 60)} h`;
}

/** 12 -> "12 / h", 4.5 -> "4.5 / h". */
export function formatRate(n) {
  const r = Math.round(n * 10) / 10;
  return `${r} / h`;
}
