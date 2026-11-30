// Verification of quarter-hour wall-clock cache (`wallAt`) vs raw `zonedParts` across extreme IANA DST transitions:
// - America/New_York (spring forward 02:00->03:00, fall back 02:00->01:00)
// - America/Havana (midnight DST transition 00:00->01:00 and 01:00->00:00)
// - Australia/Lord_Howe (30-minute DST shift!)
// - Pacific/Chatham (45-minute offset + DST transition at 02:45 -> 03:45!)

const LOCALE = 'en-US';
const partFormats = new Map();
const pad = (n) => String(n).padStart(2, '0');

function zoneOrUtc(tz) {
  try { new Intl.DateTimeFormat(LOCALE, { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

function zonedParts(date, tz) {
  let f = partFormats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE, {
      timeZone: zoneOrUtc(tz), hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', weekday: 'long',
    });
    partFormats.set(tz, f);
  }
  const p = {};
  for (const { type, value } of f.formatToParts(date)) p[type] = value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, min: Number(p.minute), weekday: p.weekday };
}

function testZoneAcrossYear(tz) {
  let cachedQuarter = -1;
  let qDay = '';
  let qBaseMin = 0;
  function wallAt(ms) {
    const q = Math.floor(ms / (15 * 60000));
    if (q !== cachedQuarter) {
      cachedQuarter = q;
      const p = zonedParts(new Date(q * 15 * 60000), tz);
      qDay = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
      qBaseMin = p.h * 60 + p.min;
    }
    const offsetMin = Math.floor((ms - q * 15 * 60000) / 60000);
    return { day: qDay, min: qBaseMin + offsetMin };
  }

  // Step every 5 minutes (+2.5 min midpoint, just like engine.js!) across all 365 days of 2026 (105,120 steps!)
  const startMs = Date.UTC(2026, 0, 1, 0, 0, 0);
  const endMs = Date.UTC(2027, 0, 1, 0, 0, 0);
  const STEP_MS = 5 * 60000;
  let mismatches = 0;
  for (let t = startMs; t < endMs; t += STEP_MS) {
    const mid = t + STEP_MS / 2;
    const fast = wallAt(mid);
    const exactP = zonedParts(new Date(mid), tz);
    const exactDay = `${exactP.y}-${pad(exactP.m)}-${pad(exactP.d)}`;
    const exactMin = exactP.h * 60 + exactP.min;
    if (fast.day !== exactDay || fast.min !== exactMin) {
      mismatches += 1;
    }
  }
  return { tz, stepsChecked: 105120, mismatches };
}

const results = [
  'America/New_York',
  'America/Havana',
  'Australia/Lord_Howe',
  'Pacific/Chatham',
  'Asia/Kathmandu',
].map(testZoneAcrossYear);

console.log(JSON.stringify(results, null, 2));
