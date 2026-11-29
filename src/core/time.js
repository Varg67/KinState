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
