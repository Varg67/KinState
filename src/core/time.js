// Wall-clock time in the person's time zone, for the run. The run executes in Kindroid's container, whose clock zone
// is not the person's, so every wall time (bedtime at 23:00, "today" for the daily counts) goes through the IANA zone
// the screen saved in settings.json. Plain Intl: no dependency, the same code in Node and in the browser.

const LOCALE = 'en-US';
const partFormats = new Map();

/** A valid IANA zone, or 'UTC' (never the container's own zone). */
export function zoneOrUtc(tz) {
  if (typeof tz !== 'string' || !tz) return 'UTC';
  try { new Intl.DateTimeFormat(LOCALE, { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

/** { y, m, d, h, min, weekday } of a moment on the wall clock of a zone (an unknown zone is UTC). */
export function zonedParts(date, tz) {
  let f = partFormats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE, { timeZone: zoneOrUtc(tz), hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'long' });
    partFormats.set(tz, f);
  }
  const p = {};
  for (const { type, value } of f.formatToParts(date)) p[type] = value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, min: Number(p.minute), weekday: p.weekday };
}

const pad = (n) => String(n).padStart(2, '0');

/** "2026-11-28": the person's calendar day of a moment. */
export function dayKey(date, tz) {
  const p = zonedParts(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/**
 * The first minute of the person's calendar day of `date` (its midnight, or 01:00 where the clocks skip midnight).
 * Robust to an offset change since midnight: a first guess from the offset now, then a search by the minute for the
 * first moment whose day is `date`'s day (zones with whole-minute offsets).
 */
export function startOfDay(date, tz) {
  const t = date.getTime();
  const day = dayKey(date, tz);
  const p = zonedParts(date, tz);
  const offset = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) - (t - (((t % 60000) + 60000) % 60000));
  const guess = Date.UTC(p.y, p.m - 1, p.d) - offset;
  let lo = guess - 3 * 3600e3; // a moment of the day before
  while (dayKey(new Date(lo), tz) >= day) lo -= 3 * 3600e3;
  let hi = Math.min(t - (((t % 60000) + 60000) % 60000), guess + 3 * 3600e3); // a minute of the day itself
  if (dayKey(new Date(hi), tz) < day) hi = t - (((t % 60000) + 60000) % 60000);
  while (hi - lo > 60000) {
    const mid = lo + Math.floor((hi - lo) / 120000) * 60000;
    if (dayKey(new Date(mid), tz) >= day) hi = mid; else lo = mid;
  }
  return new Date(hi);
}

/** Minutes since the person's midnight (0 to 1439). */
export function minutesOfDay(date, tz) {
  const p = zonedParts(date, tz);
  return p.h * 60 + p.min;
}

/** "23:00" -> 1380. */
export const clockMinutes = (hhmm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm));
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};

/** Whole days from one "YYYY-MM-DD" to another (negative when `to` is earlier). */
export function daysBetween(from, to) {
  const ms = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((ms(to) - ms(from)) / 864e5);
}

/** "9:05 PM" on the person's clock, for the notes to the Kin. */
export function clockText(date, tz) {
  const p = zonedParts(date, tz);
  return `${p.h % 12 || 12}:${pad(p.min)} ${p.h < 12 ? 'AM' : 'PM'}`;
}

const QUARTER_MS = 15 * 60000;

/** The next start of the program after `now`: Kindroid starts it at every quarter hour (00, 15, 30, 45). */
export function nextQuarter(now) {
  return new Date((Math.floor(now.getTime() / QUARTER_MS) + 1) * QUARTER_MS);
}
