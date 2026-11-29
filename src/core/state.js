// The program's two files in its Kindroid folder, shared by the run and the screen:
//   settings.json  written by the screen only: which Kin, the theme, the person's time zone, whether the Kin is told
//                  about its body, and each Kin's profile (what KinState knows about it).
//   status.json    written by the run only: per Kin, the needs and what explains them, health, cycle, the mood read
//                  from the Kin, the day off screen, and the first activation.
// One writer per file, so the screen and a run never overwrite each other. Both are normalized on every read: a
// damaged or hand-edited file can never break the screen or the run, it only falls back to defaults.
import { NEED_IDS, MOODS, MOOD_ABOUT, CONDITIONS, STAGES, CYCLE_PHASES, clampValue } from './needs.js';

/** @typedef {{ label: string, value: string }} Factor  one line of "why it drops at this rate" */
/** @typedef {{ at: string|null, what: string, where: string, delta: number }} Refill  something that refilled a need */
/**
 * One need of one Kin, as the run writes it.
 * @typedef {object} NeedState
 * @property {number} value 0 to 100
 * @property {number|null} rate how much it drops per hour now
 * @property {Factor[]} factors why: the base rate and each multiplier, then the total
 * @property {{ text: string, at: string|null }|null} next the next band change if nothing refills it ("Starving")
 * @property {Refill[]} recent the last refills, newest first
 * @property {{ text: string, at: string|null }|null} told what the Kin was last told about this need, and when
 * @property {number} updatesToday how many times the Kin was told about this need today
 * @property {number|null} updatesMax the daily cap for this need
 */
/** @typedef {{ at: string|null, until: string|null, kind: string, what: string, note: string, event: boolean }} AwayItem */
/**
 * One Kin's entry in status.json.
 * @typedef {object} Entry
 * @property {string|null} name
 * @property {'new'|'bootstrap'|'tracking'} phase new: never asked; bootstrap: the first question is being read
 * @property {string|null} lastReadAt
 * @property {string|null} nextCheckAt
 * @property {string|null} inChatSince when the person came back to the chat (null: unknown, or away)
 * @property {Object<string, NeedState>} needs
 * @property {{ condition: string, day: number, days: number, stage: string }|null} health
 * @property {{ phase: string, day: number, length: number }|null} cycle
 * @property {{ mood: string, intensity: number, about: string, cause: string, at: string|null }|null} mood
 * @property {{ from: string|null, to: string|null, toldAt: string|null, items: AwayItem[], alsoSent: string[] }|null} away
 * @property {number} tellsToday notes told to the Kin today (kin tell)
 * @property {Bootstrap|null} bootstrap
 * @property {string|null} error the last run's problem, in plain words
 * @property {Engine|null} engine what the run keeps to go on from where it stopped (the screen does not use it)
 * @property {number} rev how many times the run saved this entry: a run that finds another run's save gives way
 * @typedef {{ v: 1, runVersion: string|null, kins: Object<string, Entry> }} Status
 */
/**
 * The first activation while it is read.
 * @typedef {object} Bootstrap
 * @property {string|null} at when the first question was answered: every "hours ago" counts from it
 * @property {{ need: string, answer: string, start: number|null, retrying: boolean, asked: boolean }[]} answers what the screen shows
 * @property {Object<string, object>} facts what was read from each line (FACT_SCHEMA)
 * @property {(Refill & { need: string })[]} recent the refills the answers tell of, for the need detail
 * @property {{ caffeineAt: string|null, alcoholAt: string|null }} body
 */
/**
 * The engine's own record (spec, section 2: the last value and when, worked out again at every run). Values keep
 * their decimals here; `needs[id].value` is the whole number the screen shows.
 * @typedef {object} Engine
 * @property {string|null} at when the values were worked out
 * @property {Object<string, number>} values
 * @property {boolean} asleep
 * @property {number|null} sleepQuality of the night in progress, worked out at bedtime
 * @property {string|null} sleepSince
 * @property {number|null} sleepStartEnergy
 * @property {string|null} bladderZeroSince
 * @property {string|null} caffeineAt the last caffeinated drink known (it makes the night worse for 6 hours)
 * @property {string|null} alcoholAt
 * @property {string|null} day the person's calendar day of the daily counts ("2026-11-28")
 * @property {{ text: string, at: string }|null} bodyNote the last body note told to the Kin
 * @property {string|null} bladderToldAt the last note that spoke of the bladder
 * @property {{ phase: string, at: string }|null} cycleNote the last cycle note told to the Kin
 */

export const THEMES = { warm: 'Warm (Kindroid)', sage: 'Sage' };

/** The profile's choices (spec, section 11). The first of each list is not the default: see PROFILE_DEFAULTS. */
export const CHOICES = {
  socialRoutine: ['low', 'medium', 'high'],
  personality: ['introvert', 'neutral', 'extrovert'],
  immunity: ['weak', 'normal', 'strong'],
  fertility: ['lower', 'usual', 'higher'],
  libido: ['none', 'low', 'medium', 'high'],
  relation: ['friend', 'partner', 'family', 'other'],
  away: ['faithful', 'open', 'single'],
};
export const TRAITS = {
  'big-eater': 'Big eater · hunger drops × 1.25',
  'light-sleeper': 'Light sleeper · sleep counts × 0.85',
  neat: 'Neat · cleaning counts as fun',
};

/**
 * What KinState knows about one Kin.
 * @typedef {{ sleepFrom: string, sleepTo: string, workFrom: string, workTo: string, socialRoutine: string,
 *   personality: string, hobbies: string[], traits: string[], immunity: string, allergies: string, cycle: boolean,
 *   cycleLength: number, lastPeriod: string|null, pill: boolean, fertility: string, libido: string, relation: string,
 *   away: string, bladderAccidents: boolean }} Profile
 */
/** @type {Profile} */
export const PROFILE_DEFAULTS = {
  sleepFrom: '23:00', sleepTo: '07:00', workFrom: '09:00', workTo: '18:00',
  socialRoutine: 'medium', personality: 'neutral', hobbies: [], traits: [], immunity: 'normal', allergies: '',
  cycle: false, cycleLength: 28, lastPeriod: null, pill: false, fertility: 'usual',
  libido: 'medium', relation: 'friend', away: 'faithful', bladderAccidents: false,
};

/**
 * settings.json, as the screen writes it.
 * @typedef {{ v: 1, kinId: string|null, theme: string, tz: string, tellBody: boolean, profiles: Object<string, Profile> }} Settings
 */

// ------------------------------------------------------------ small readers: anything unexpected becomes the default

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const parse = (v) => {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return null; }
};
/** One line of text, at most `max` characters. */
export function oneLine(v, max = 200) {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}
const isoOrNull = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null);
const oneOf = (v, list, def) => (list.indexOf(v) >= 0 ? v : def);
const int = (v, min, max, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};
const clock = (v, def) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : def);
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) ? v : null);
const list = (v) => (Array.isArray(v) ? v : []);

// ------------------------------------------------------------ settings.json

/** @returns {Profile} */
export function normalizeProfile(raw) {
  const p = isObj(raw) ? raw : {};
  const d = PROFILE_DEFAULTS;
  /** @type {any} */
  const out = {
    sleepFrom: clock(p.sleepFrom, d.sleepFrom), sleepTo: clock(p.sleepTo, d.sleepTo),
    workFrom: clock(p.workFrom, d.workFrom), workTo: clock(p.workTo, d.workTo),
    hobbies: list(p.hobbies).map((x) => oneLine(x, 40)).filter(Boolean).slice(0, 8),
    traits: list(p.traits).filter((t, i, a) => TRAITS[t] && a.indexOf(t) === i),
    allergies: oneLine(p.allergies, 80),
    cycle: p.cycle === true, cycleLength: int(p.cycleLength, 21, 40, d.cycleLength), lastPeriod: day(p.lastPeriod),
    pill: p.pill === true, bladderAccidents: p.bladderAccidents === true,
  };
  for (const [key, options] of Object.entries(CHOICES)) out[key] = oneOf(p[key], options, d[key]);
  return out;
}

/** @returns {Settings} */
export function normalizeSettings(raw) {
  const s = parse(raw);
  const o = isObj(s) ? s : {};
  /** @type {Object<string, Profile>} */
  const profiles = {};
  if (isObj(o.profiles)) for (const [id, p] of Object.entries(o.profiles)) if (id) profiles[id] = normalizeProfile(p);
  return {
    v: 1,
    kinId: typeof o.kinId === 'string' && o.kinId ? o.kinId : null,
    theme: THEMES[o.theme] ? o.theme : 'warm',
    tz: typeof o.tz === 'string' && o.tz ? o.tz : 'UTC',
    tellBody: o.tellBody !== false,
    profiles,
  };
}

/** A Kin's profile from the settings (the defaults until the person saves one). */
export const profileOf = (settings, kinId) => (kinId && settings.profiles[kinId]) || normalizeProfile(null);

// ------------------------------------------------------------ status.json

/** @returns {Refill} */
const refill = (r) => ({ at: isoOrNull(r.at), what: oneLine(r.what, 80), where: oneLine(r.where, 40), delta: int(r.delta, -100, 100, 0) });

/** @returns {NeedState} */
function normalizeNeed(raw) {
  const n = isObj(raw) ? raw : {};
  const textAt = (x) => (isObj(x) && oneLine(x.text, 80) ? { text: oneLine(x.text, 80), at: isoOrNull(x.at) } : null);
  return {
    value: Math.round(clampValue(n.value)),
    rate: Number.isFinite(Number(n.rate)) && n.rate !== null && n.rate !== '' ? Math.max(0, Number(n.rate)) : null,
    factors: list(n.factors).filter(isObj).map((f) => ({ label: oneLine(f.label, 60), value: oneLine(f.value, 20) })).filter((f) => f.label).slice(0, 8),
    next: textAt(n.next),
    recent: list(n.recent).filter(isObj).map(refill).filter((r) => r.what).slice(0, 5),
    told: textAt(n.told),
    updatesToday: int(n.updatesToday, 0, 999, 0),
    updatesMax: n.updatesMax == null ? null : int(n.updatesMax, 0, 999, 0),
  };
}

function normalizeMood(raw) {
  if (!isObj(raw)) return null;
  const mood = typeof raw.mood === 'string' ? raw.mood.trim().toLowerCase() : '';
  if (MOODS.indexOf(mood) < 0) return null;
  return {
    mood,
    intensity: int(raw.intensity, 1, 10, 1),
    about: oneOf(typeof raw.about === 'string' ? raw.about.trim().toLowerCase() : '', MOOD_ABOUT, 'nothing in particular'),
    cause: oneLine(raw.cause, 120),
    at: isoOrNull(raw.at),
  };
}

function normalizeAway(raw) {
  if (!isObj(raw)) return null;
  const items = list(raw.items).filter(isObj).map((x) => ({
    at: isoOrNull(x.at), until: isoOrNull(x.until), kind: oneLine(x.kind, 20) || 'other',
    what: oneLine(x.what, 80), note: oneLine(x.note, 100), event: x.event === true,
  })).filter((x) => x.what).slice(0, 24);
  if (!items.length) return null;
  return { from: isoOrNull(raw.from), to: isoOrNull(raw.to), toldAt: isoOrNull(raw.toldAt), items, alsoSent: list(raw.alsoSent).map((x) => oneLine(x, 60)).filter(Boolean).slice(0, 6) };
}

/** What each line of the first activation may hold: 'text', 'hours' (0 to 336), 'bool', or a list of options. */
export const FACT_SCHEMA = {
  hunger: { food: 'text', hoursAgo: 'hours', portion: ['snack', 'light', 'normal', 'heavy'] },
  thirst: { drink: 'text', hoursAgo: 'hours', amount: ['sip', 'glass', 'bottle', 'large'], type: ['regular', 'caffeinated', 'alcoholic'] },
  energy: { slept: 'hours', endedAgo: 'hours', still: 'bool', quality: ['poor', 'okay', 'great'], naps: 'hours' },
  bladder: { hoursAgo: 'hours' },
  hygiene: { hoursAgo: 'hours', since: ['resting', 'ordinary', 'sweaty'] },
  social: { hoursAgo: 'hours', spent: ['short', 'medium', 'long'] },
  desire: { level: ['none', 'low', 'moderate', 'high'] },
};

/** One line's facts, or null when anything in it is missing or out of place. */
function normalizeFacts(need, raw) {
  const schema = FACT_SCHEMA[need];
  if (!schema || !isObj(raw)) return null;
  const out = {};
  for (const [key, kind] of Object.entries(schema)) {
    const v = raw[key];
    if (kind === 'text') out[key] = oneLine(v, 40);
    else if (kind === 'bool') out[key] = v === true;
    else if (kind === 'hours') { if (!(typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 336)) return null; out[key] = v; }
    else if (kind.indexOf(v) >= 0) out[key] = v;
    else return null;
  }
  return out;
}

function normalizeBootstrap(raw) {
  if (!isObj(raw)) return null;
  const answers = list(raw.answers).filter(isObj).filter((a) => NEED_IDS.indexOf(a.need) >= 0).map((a) => ({
    need: a.need,
    answer: oneLine(a.answer, 120),
    start: a.start == null ? null : Math.round(clampValue(a.start)),
    retrying: a.retrying === true,
    asked: a.asked !== false,
  }));
  if (!answers.length) return null;
  /** @type {Object<string, object>} */
  const facts = {};
  if (isObj(raw.facts)) for (const need of Object.keys(FACT_SCHEMA)) { const f = normalizeFacts(need, raw.facts[need]); if (f) facts[need] = f; }
  const body = isObj(raw.body) ? raw.body : {};
  return {
    at: isoOrNull(raw.at),
    answers,
    facts,
    recent: list(raw.recent).filter((r) => isObj(r) && NEED_IDS.indexOf(r.need) >= 0).map((r) => ({ need: r.need, ...refill(r) })).filter((r) => r.what).slice(0, 16),
    body: { caffeineAt: isoOrNull(body.caffeineAt), alcoholAt: isoOrNull(body.alcoholAt) },
  };
}

const exact = (v) => Math.round(clampValue(v) * 10000) / 10000;

/** @returns {Engine|null} */
function normalizeEngine(raw) {
  if (!isObj(raw)) return null;
  /** @type {Object<string, number>} */
  const values = {};
  if (isObj(raw.values)) for (const id of NEED_IDS) if (Number.isFinite(Number(raw.values[id])) && raw.values[id] !== null && raw.values[id] !== '') values[id] = exact(raw.values[id]);
  const q = Number(raw.sleepQuality);
  const note = (x, key) => (isObj(x) && oneLine(x[key], 400) && isoOrNull(x.at) ? { [key]: oneLine(x[key], 400), at: isoOrNull(x.at) } : null);
  return {
    at: isoOrNull(raw.at),
    values,
    asleep: raw.asleep === true,
    sleepQuality: raw.sleepQuality != null && Number.isFinite(q) ? Math.min(1.15, Math.max(0.6, q)) : null,
    sleepSince: isoOrNull(raw.sleepSince),
    sleepStartEnergy: raw.sleepStartEnergy == null || !Number.isFinite(Number(raw.sleepStartEnergy)) ? null : exact(raw.sleepStartEnergy),
    bladderZeroSince: isoOrNull(raw.bladderZeroSince),
    caffeineAt: isoOrNull(raw.caffeineAt),
    alcoholAt: isoOrNull(raw.alcoholAt),
    day: day(raw.day),
    bodyNote: /** @type {any} */ (note(raw.bodyNote, 'text')),
    bladderToldAt: isoOrNull(raw.bladderToldAt),
    cycleNote: isObj(raw.cycleNote) && Object.prototype.hasOwnProperty.call(CYCLE_PHASES, raw.cycleNote.phase) && isoOrNull(raw.cycleNote.at) ? { phase: raw.cycleNote.phase, at: isoOrNull(raw.cycleNote.at) } : null,
  };
}

/** @returns {Entry} */
export function normalizeEntry(raw) {
  const e = isObj(raw) ? raw : {};
  /** @type {Object<string, NeedState>} */
  const needs = {};
  if (isObj(e.needs)) for (const id of NEED_IDS) if (isObj(e.needs[id])) needs[id] = normalizeNeed(e.needs[id]);
  const h = isObj(e.health) && CONDITIONS[e.health.condition] ? e.health : null;
  const c = isObj(e.cycle) && Object.prototype.hasOwnProperty.call(CYCLE_PHASES, e.cycle.phase) ? e.cycle : null;
  return {
    name: oneLine(e.name, 60) || null,
    phase: oneOf(e.phase, ['new', 'bootstrap', 'tracking'], Object.keys(needs).length ? 'tracking' : 'new'),
    lastReadAt: isoOrNull(e.lastReadAt),
    nextCheckAt: isoOrNull(e.nextCheckAt),
    inChatSince: isoOrNull(e.inChatSince),
    needs,
    health: h ? { condition: h.condition, day: int(h.day, 1, 60, 1), days: int(h.days, 1, 60, 1), stage: oneOf(h.stage, Object.keys(STAGES), 'peak') } : null,
    cycle: c ? { phase: c.phase, day: int(c.day, 1, 60, 1), length: int(c.length, 21, 40, 28) } : null,
    mood: normalizeMood(e.mood),
    away: normalizeAway(e.away),
    tellsToday: int(e.tellsToday, 0, 999, 0),
    bootstrap: normalizeBootstrap(e.bootstrap),
    error: oneLine(e.error, 300) || null,
    engine: normalizeEngine(e.engine),
    rev: int(e.rev, 0, 1e9, 0),
  };
}

/** @returns {Status} */
export function normalizeStatus(raw) {
  const s = parse(raw);
  const o = isObj(s) ? s : {};
  /** @type {Object<string, Entry>} */
  const kins = {};
  if (isObj(o.kins)) for (const [id, e] of Object.entries(o.kins)) if (id) kins[id] = normalizeEntry(e);
  return { v: 1, runVersion: typeof o.runVersion === 'string' ? o.runVersion : null, kins };
}
