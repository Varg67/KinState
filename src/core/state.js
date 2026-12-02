// The program's two files in its Kindroid folder, shared by the run and the screen:
//   settings.json  written by the screen only: which Kin, the theme, the person's time zone, whether the Kin is told
//                  about its body, and each Kin's profile (what KinState knows about it).
//   status.json    written by the run only: per Kin, the needs and what explains them, health, cycle, the mood read
//                  from the Kin, the day off screen, and the first activation.
// One writer per file, so the screen and a run never overwrite each other. Both are normalized on every read: a
// damaged or hand-edited file can never break the screen or the run, it only falls back to defaults.
import { NEED_IDS, MOODS, MOOD_ABOUT, STAGES, STAGE_FROM, CYCLE_PHASES, clampValue, stageOf, illnessDays, isCondition } from './needs.js';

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
 * @property {number} lastChargedRank highest band rank (0..3) charged in the current downward episode
 * @property {'ok'|'mild'|'moderate'|'strong'} band the band with hysteresis, what the notes go by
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
 * @property {{ lastAt: string|null, readAt: string|null, none: boolean, same?: boolean }|null} contact the last contact
 *   reading (`last_from_person`): when the person last wrote, and when that was read; `none`: no message visible;
 *   `same`: the chat's newest message had not changed since the read before (no new message is possible)
 * @property {RelationshipEntry|null} relationship the bond with the person, for the screen and the note
 * @property {Object<string, NeedState>} needs
 * @property {Health|null} health
 * @property {CycleEntry|null} cycle
 * @property {{ kind: 'pregnancy'|'postpartum', told: boolean }|null} cycleHeld a pregnancy or postpartum under way,
 *   kept even with the cycle off or the dates edited (for the profile's warning)
 * @property {PhysicalEntry|null} physical fitness band and body for the screen and the [physical] note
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
 * @property {string[]} waiting top-level JSON keys waiting to be asked again
 * @property {Object<string, any>} facts what was read from each JSON key (FACT_SCHEMA)
 * @property {(Refill & { need: string })[]} recent the refills the answers tell of, for the need detail
 * @property {Health|null} health initial health read from bootstrap
 * @property {Partial<Engine>} body initial engine state read from bootstrap
 */
/**
 * The engine's own record (spec, section 2: the last value and when, worked out again at every run). Values keep
 * their decimals here; `needs[id].value` is the whole number the screen shows.
 * @typedef {object} Engine
 * @property {string|null} at
 * @property {Object<string, number>} values
 * @property {boolean} asleep
 * @property {boolean} awakeOverride
 * @property {string|null} awakeOverrideUntil the first activation's "awake" inside the sleep window holds only until then
 * @property {string|null} sceneWakeAt a nap from the first activation ends here
 * @property {string|null} sceneMainUntil a main sleep the scene stated ends here (Phase 4b), not before
 * @property {string|null} lastNapEndAt when the last nap ended, and lastNapSince when it began (a nap right after continues it)
 * @property {string|null} lastNapSince
 * @property {string|null} exhaustionWokeAt when the scene last woke a collapse from exhaustion (at most once an hour)
 * @property {number} bedtimeDelayMin a nap past its ceiling pushes the next scheduled bedtime back this long
 * @property {'schedule'|'scene'|'exhaustion'|null} sleepSource
 * @property {number|null} sleepQuality
 * @property {string|null} sleepSince
 * @property {number|null} sleepStartEnergy
 * @property {string|null} awakeSince
 * @property {number|null} lastSleepHours
 * @property {number|null} lastSleepQuality the quality of the last sleep, kept after waking
 * @property {string|null} zeroEnergySince
 * @property {string|null} lastMealAt
 * @property {string} lastFood
 * @property {'sugary'|'balanced'|'rich'|null} mealProfile
 * @property {string|null} mealProfileUntil
 * @property {string|null} stuffedUntil
 * @property {string|null} starvingSince
 * @property {number} dailyIntake
 * @property {number} dayTrackedMin
 * @property {'strong_deficit'|'mild_deficit'|'balanced'|'mild_surplus'|'strong_surplus'|null} lastBalanceStep
 * @property {string|null} lastDrinkAt
 * @property {string} lastDrink
 * @property {string|null} caffeineAt
 * @property {number} caffeineLoan
 * @property {string|null} caffeineCrashAt
 * @property {number} caffeineDosesSinceSleep
 * @property {string|null} alcoholAt
 * @property {number} alcoholUnits
 * @property {number} alcoholPeakUnits
 * @property {string|null} alcoholDehydrateUntil
 * @property {string|null} hungoverUntil
 * @property {string} alcoholTold
 * @property {string|null} dehydratedSince
 * @property {string|null} bladderZeroSince
 * @property {string|null} lastShowerAt
 * @property {'clean'|'sweaty'|'dirty'} soilState
 * @property {string|null} soilSince when the Kin got sweaty or dirty (sweat dries after 4 h, dirt fades after 12 h)
 * @property {string|null} boringUntil
 * @property {string|null} lowFunSince
 * @property {{ credited: number, updatedAt: string|null }|null} funSession
 * @property {string|null} lastSocialAt
 * @property {string|null} lowSocialSince
 * @property {{ credited: number, updatedAt: string|null }|null} socialSession
 * @property {string|null} inSocialSince
 * @property {string|null} lastChatActivityAt
 * @property {'none'|'text'|'call'|'in_person'|'group'} socialMode
 * @property {'none'|'warm'|'casual'|'tense'} socialTone
 * @property {boolean} intimateComfort
 * @property {string|null} lowSolitudeSince
 * @property {'quiet_rest'|'ordinary'|'focused_work'|'intense_strain'} cognitiveMode
 * @property {string|null} lowMentalSince
 * @property {string|null} refractoryUntil
 * @property {string|null} highDesireSince
 * @property {{ at: string, intensity: 'light'|'moderate'|'intense', focus: 'cardio'|'general'|'strength' }|null} lastExercise
 * @property {string|null} postWorkoutThirstUntil Thirst drops × 1.25 until then
 * @property {string|null} postWorkoutHungerUntil Hunger drops × 1.25 until then
 * @property {number|null} lastNightSleepHours the last main sleep on the profile's schedule (not a collapse or a nap)
 * @property {string|null} overtrainedAt the last intense workout started with Energy under 25
 * @property {string|null} day the calendar day the engine last ran in (the daily work runs when it changes)
 * @property {string|null} immuneUntil no daily infection draw before this day (after a cold, the flu or a stomach bug)
 * @property {string|null} headacheDay the day of the last headache check (one a day)
 * @property {string|null} allergyDay the day of the last allergy check (one a day)
 * @property {{ key: string, at: string }|null} healthNote the last [health] note: condition:stage:day, and when
 * @property {{ text: string, at: string }|null} bodyNote
 * @property {string|null} bladderToldAt
 * @property {{ key: string, at: string }|null} cycleNote the last [cycle] note (its text) and when
 * @property {import('./cycle.js').CycleState|null} cycleState the evolving cycle (seeded from the profile)
 * @property {import('./physical.js').Physical|null} physical fitness, the body's two axes and shape, the stiff clock
 *   and the long-term changes (seeded from the profile)
 * @property {{ intensity: 'light'|'moderate'|'intense', strength: boolean }|null} dayExercise today's workouts read
 *   from scenes, for the day's physical accounting (the hardest; strength if any was)
 * @property {string|null} soreFrom sore muscles from then (12 h after an intense workout of a sedentary/normal Kin)
 * @property {string|null} soreUntil until then (30 h)
 * @property {{ key: string, at: string }|null} physicalNote the last [physical] note (its text) and when
 * @property {Relationships|null} relationships the bonds (relationships.js): the person's, and others' from Phase 4
 * @property {{ key: string, at: string }|null} relationshipsNote the last [relationships] note (its text) and when
 * @property {string|null} painkillerUntil a painkiller taken in a scene eases headache, flu and cramps until then
 * @property {import('./scene.js').Scene|null} scene the scene read's cadence (when the Kin was last read, the next read)
 * @property {string|null} lastTurnHash the newest chat message's fingerprint at the last read (8 hex; never its words)
 * @property {{ checkpoint: { at: string, values: Object<string, number>, body: object, health: object|null }|null, stamps: Array<{ k: string, l: string, t: string, s?: string, n?: number }>,
 *   marks: Array<{ at: string, health: object|null }> }|null} sceneLog
 *   Phase 4b: the body at the last read (replayed from when a read brings events), the events' idempotency stamps (a
 *   session's start `s` and count `n`), and the health's changes since that read
 */
/**
 * @typedef {{ summary: string, severity: number, repaired: boolean, lastRepairAt: string|null }} Hurt
 * @typedef {{ id: string, name: string, type: string, duration: string, seedKey: string|null, seededAt: string,
 *   seenAt: string, affection: number, trust: number, ceiling: number|null, lastContactAt: string|null,
 *   contactReadAt: string|null, reading: { readAt: string, hours: number|null, since: string, chain: number, chainFrom: string }|null,
 *   pending: { at: string, readAt: string }|null, noise: number|null, untrusted: boolean, goodReading: { at: string, readAt: string }|null, talk: { creditH: number, stopped: boolean }|null,
 *   lastCool: { at: string, amount: number, ceilingSet: boolean }|null, gainDay: string|null, affectionGain: number, trustGain: number,
 *   unresolvedHurt: Hurt|null }} Target
 * @typedef {{ targets: Object<string, Target>, shock: { until: string, cooldownUntil: string, count: number }|null }} Relationships
 */
/**
 * The cycle on the person's day, for the screen and the notes. `pregnancy` is the body's truth, shown to the person;
 * `told` says whether the Kin knows yet.
 * `cramps`: 0 none, 1 cramps, 2 strong cramps (the heavy days, by the profile's symptoms).
 * @typedef {{ phase: string, day: number, length: number, late: number, flow: 'heavy'|'light'|null, cramps: number,
 *   pregnancy: { week: number, trimester: number, told: boolean }|null, postpartumWeek: number|null }} CycleEntry
 */

/**
 * The bond with the person on the screen (relationships.js relationshipEntry): affection and trust, and their band,
 * are for the person only and never told to the Kin; `quietDays` is the days without a message when it is relevant.
 * @typedef {{ type: string, duration: string, affection: number, trust: number, band: string, quietDays: number|null,
 *   shock: boolean, hurt: boolean }} RelationshipEntry
 */

/**
 * The physical state on the screen: `fitness` 0–100 and its band, the shape now and the profile's (the set-point),
 * stiff and sore now, and the long-term changes still told (looser, tighter, toned, less_toned, fitter, less_fit).
 * @typedef {{ band: string, fitness: number, shape: string, setPoint: string, stiff: boolean, sore: boolean,
 *   trend: string[] }} PhysicalEntry
 */

export const THEMES = { warm: 'Warm (Kindroid)', sage: 'Sage' };

/** The profile's choices. The first of each list is not the default: see PROFILE_DEFAULTS. */
export const CHOICES = {
  socialRoutine: ['low', 'medium', 'high'],
  personality: ['introvert', 'neutral', 'extrovert'],
  boredom: ['easygoing', 'normal', 'restless'],
  workLoad: ['light', 'moderate', 'heavy'],
  cognitiveResilience: ['sensitive', 'normal', 'resilient'],
  appetite: ['light', 'normal', 'big-eater'],
  hydration: ['hydrated', 'normal', 'forgets-to-drink'],
  alcoholTolerance: ['doesnt-drink', 'lightweight', 'average', 'high-tolerance'],
  sleepTrait: ['light-sleeper', 'normal', 'deep-sleeper'],
  neatness: ['relaxed', 'normal', 'neat'],
  immunity: ['weak', 'normal', 'strong'],
  symptoms: ['mild', 'moderate', 'intense'],
  periodLibido: ['drops', 'neutral', 'rises'],
  contraception: ['none', 'pill', 'iud'],
  fertility: ['lower', 'usual', 'higher'],
  libido: ['none', 'low', 'medium', 'high'],
  frame: ['narrow', 'medium', 'broad'],
  bodyShape: ['slender', 'lean', 'average', 'curvy_soft', 'athletic_muscular', 'stocky', 'plus_size'],
  activityLevel: ['sedentary', 'normal', 'active', 'athletic'],
  relationshipType: ['acquaintance', 'friend', 'close_friend', 'crush', 'partner', 'married', 'ex', 'family'],
  loveLanguage: ['quality_time', 'words', 'acts_of_service', 'physical_touch', 'gifts'],
  loveLanguage2: ['none', 'quality_time', 'words', 'acts_of_service', 'physical_touch', 'gifts'],
  jealousy: ['secure', 'normal', 'jealous'],
  forgiveness: ['forgiving', 'normal', 'holds-grudges'],
};

/** 0.7.0 and before: `relation` (friend / partner / family / other) is the relationship type now. */
const LEGACY_RELATION = { friend: 'friend', partner: 'partner', family: 'family', other: 'acquaintance' };

/**
 * What KinState knows about one Kin.
 * @typedef {{ age: number, sleepFrom: string, sleepTo: string, sleepTrait: string, workFrom: string, workTo: string,
 *   workLoad: string, cognitiveResilience: string, socialRoutine: string, personality: string, boredom: string,
 *   appetite: string, hydration: string, alcoholTolerance: string, neatness: string, immunity: string,
 *   allergies: string, cycle: boolean, cycleLength: number, lastPeriod: string|null, symptoms: string,
 *   periodLibido: string, contraception: string, fertility: string, pregnancyEnabled: boolean,
 *   libido: string, bladderAccidents: boolean, frame: string, bodyShape: string, activityLevel: string,
 *   relationshipType: string, relationshipSince: string|null, loveLanguage: string, loveLanguage2: string,
 *   jealousy: string, forgiveness: string }} Profile
 */
/** @type {Profile} */
export const PROFILE_DEFAULTS = {
  age: 28,
  sleepFrom: '23:00', sleepTo: '07:00', sleepTrait: 'normal',
  workFrom: '09:00', workTo: '18:00', workLoad: 'moderate', cognitiveResilience: 'normal',
  socialRoutine: 'medium', personality: 'neutral', boredom: 'normal',
  appetite: 'normal', hydration: 'normal', alcoholTolerance: 'average', neatness: 'normal',
  immunity: 'normal', allergies: '',
  cycle: false, cycleLength: 28, lastPeriod: null,
  symptoms: 'moderate', periodLibido: 'drops', contraception: 'none', fertility: 'usual', pregnancyEnabled: false,
  libido: 'medium', bladderAccidents: false,
  frame: 'medium', bodyShape: 'average', activityLevel: 'normal',
  relationshipType: 'friend', relationshipSince: null, loveLanguage: 'quality_time', loveLanguage2: 'none',
  jealousy: 'normal', forgiveness: 'normal',
};

/**
 * settings.json, as the screen writes it.
 * @typedef {{ v: 1, kinId: string|null, theme: string, tz: string, tellBody: boolean, scenePaused: boolean, profiles: Object<string, Profile> }} Settings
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
const nonNeg = (v, max = 1e6, decimals = 6) => {
  const n = Number(v);
  if (v === null || v === '' || !Number.isFinite(n)) return 0;
  const clamped = Math.min(max, Math.max(0, n));
  const f = 10 ** decimals;
  return Math.round(clamped * f) / f;
};
const clock = (v, def) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : def);
function day(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (!Number.isFinite(dt.getTime())) return null;
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d ? v : null;
}
const list = (v) => (Array.isArray(v) ? v : []);

// ------------------------------------------------------------ settings.json

/** @returns {Profile} */
export function normalizeProfile(raw) {
  const p = isObj(raw) ? raw : {};
  const d = PROFILE_DEFAULTS;
  const legacyTraits = list(p.traits);
  /** @type {any} */
  const out = {
    age: int(p.age, 18, 99, d.age),
    sleepFrom: clock(p.sleepFrom, d.sleepFrom), sleepTo: clock(p.sleepTo, d.sleepTo),
    workFrom: clock(p.workFrom, d.workFrom), workTo: clock(p.workTo, d.workTo),
    allergies: oneLine(p.allergies, 80),
    cycle: p.cycle === true, cycleLength: int(p.cycleLength, 21, 40, d.cycleLength), lastPeriod: day(p.lastPeriod),
    pregnancyEnabled: p.pregnancyEnabled === true, bladderAccidents: p.bladderAccidents === true,
    relationshipSince: day(p.relationshipSince),
  };
  for (const [key, options] of Object.entries(CHOICES)) {
    let def = d[key];
    if (key === 'appetite' && !p.appetite && legacyTraits.includes('big-eater')) def = 'big-eater';
    if (key === 'sleepTrait' && !p.sleepTrait && legacyTraits.includes('light-sleeper')) def = 'light-sleeper';
    // 0.5.0 and before: `pill: true` is the pill as contraception.
    if (key === 'contraception' && p.contraception === undefined && p.pill === true) def = 'pill';
    // 0.7.0 and before: `relation` becomes the relationship type.
    if (key === 'relationshipType' && p.relationshipType === undefined && typeof p.relation === 'string'
      && Object.prototype.hasOwnProperty.call(LEGACY_RELATION, p.relation)) def = LEGACY_RELATION[p.relation];
    out[key] = oneOf(p[key], options, def);
  }
  if (out.loveLanguage2 === out.loveLanguage) out.loveLanguage2 = 'none';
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
    scenePaused: o.scenePaused === true,
    profiles,
  };
}

/** A Kin's profile from the settings (the defaults until the person saves one). */
export const profileOf = (settings, kinId) => (kinId && settings.profiles[kinId]) || normalizeProfile(null);

// ------------------------------------------------------------ status.json

/** @returns {Refill} */
const refill = (r) => ({ at: isoOrNull(r.at), what: oneLine(r.what, 80), where: oneLine(r.where, 40), delta: int(r.delta, -100, 100, 0) });

const NEED_BANDS = ['ok', 'mild', 'moderate', 'strong'];

/** @returns {NeedState} */
function normalizeNeed(raw) {
  const n = isObj(raw) ? raw : {};
  const textAt = (x) => (isObj(x) && oneLine(x.text, 80) ? { text: oneLine(x.text, 80), at: isoOrNull(x.at) } : null);
  return {
    value: Math.round(clampValue(n.value)),
    rate: Number.isFinite(Number(n.rate)) && n.rate !== null && n.rate !== '' ? Math.max(0, Number(n.rate)) : null,
    factors: list(n.factors).filter(isObj).map((f) => ({ label: oneLine(f.label, 60), value: oneLine(f.value, 20) })).filter((f) => f.label).slice(0, 16),
    next: textAt(n.next),
    recent: list(n.recent).filter(isObj).map(refill).filter((r) => r.what).slice(0, 5),
    told: textAt(n.told),
    updatesToday: int(n.updatesToday, 0, 999, 0),
    updatesMax: n.updatesMax == null ? null : int(n.updatesMax, 0, 999, 0),
    lastChargedRank: int(n.lastChargedRank, 0, 3, 0),
    band: oneOf(n.band, NEED_BANDS, 'ok'),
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
  })).filter((x) => x.what).slice(-24);
  if (!items.length) return null;
  return { from: isoOrNull(raw.from), to: isoOrNull(raw.to), toldAt: isoOrNull(raw.toldAt), items, alsoSent: list(raw.alsoSent).map((x) => oneLine(x, 60)).filter(Boolean).slice(0, 6) };
}

/**
 * An illness: `progress` 0 to 1 over `baseHours` of real time; `stage`, `day` and `days` follow from them.
 * @typedef {{ condition: string, stage: string, progress: number, baseHours: number, onsetAt: string|null, day: number, days: number }} Health
 */
/** Typical length of an illness of hours, for a record without one (the old static health). */
const HOURS_OF = { headache: 8, allergy: 12 };

/**
 * An illness, or null. An old static record ({ condition, day, days, stage }, from 0.4.0 and the first activation)
 * moves to the evolving shape: its length is `days` (hours for a headache or an allergy) and its progress is where
 * `day` and `stage` put it, whichever is further on.
 * @returns {Health|null}
 */
function normalizeHealth(raw) {
  const h = isObj(raw) && isCondition(raw.condition) ? raw : null;
  if (!h) return null;
  const hours = Number(h.baseHours);
  const prog = Number(h.progress);
  let baseHours;
  let progress;
  if (Number.isFinite(hours) && hours > 0 && h.progress !== null && h.progress !== '' && Number.isFinite(prog)) {
    baseHours = Math.min(24 * 30, Math.max(1, hours));
    progress = Math.min(0.999999, Math.max(0, prog));
  } else {
    const days = int(h.days, 1, 60, 1);
    const dayN = int(h.day, 1, days, 1);
    baseHours = Object.prototype.hasOwnProperty.call(HOURS_OF, h.condition) ? HOURS_OF[h.condition] : days * 24;
    const stage = oneOf(h.stage, Object.keys(STAGES), 'peak');
    progress = Math.min(0.999999, Math.max((dayN - 1) / days, STAGE_FROM[stage]));
  }
  return { condition: h.condition, stage: stageOf(progress), progress, baseHours, onsetAt: isoOrNull(h.onsetAt), ...illnessDays(progress, baseHours) };
}

/** What each top-level key of the first activation JSON holds: 'text', 'hours' (0 to 336), or a list of options. */
export const FACT_SCHEMA = {
  full_meal: { h: 'hours', portion: ['light', 'normal', 'heavy'] },
  food: { name: 'text', h: 'hours', portion: ['snack', 'light', 'normal', 'heavy'], profile: ['sugary', 'balanced', 'rich'] },
  drink: { name: 'text', h: 'hours', amount: ['sip', 'glass', 'bottle', 'large'], type: ['regular', 'caffeinated', 'alcoholic'], alcohol: ['none', 'light', 'medium', 'strong'] },
  sleep: { state: ['awake', 'main_sleep', 'napping'], slept_h: 'hours', ended_h: 'hours', quality: ['poor', 'okay', 'great'], naps_h: 'hours' },
  bathroom_h: 'hours',
  hygiene: { shower_h: 'hours', since: ['resting', 'ordinary', 'sweaty', 'dirty'] },
  social: { state: ['alone', 'interacting'], h: 'hours', mode: ['none', 'text', 'call', 'in_person', 'group'], tone: ['none', 'warm', 'casual', 'tense'] },
  fun: ['engaged', 'okay', 'restless', 'bored'],
  mental: ['fresh', 'okay', 'foggy', 'drained'],
  desire: ['none', 'low', 'moderate', 'high'],
  health: ['healthy', 'cold', 'flu', 'stomach', 'headache', 'allergy'],
};

const validHours = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 336;

/** One key's validated facts, or null when anything in it is missing or out of place. */
function normalizeFacts(key, raw) {
  const schema = FACT_SCHEMA[key];
  if (!schema) return null;
  if (schema === 'hours') return validHours(raw) ? raw : null;
  if (Array.isArray(schema)) return schema.indexOf(raw) >= 0 ? raw : null;
  if (!isObj(raw)) return null;
  const out = {};
  for (const [field, kind] of Object.entries(schema)) {
    const v = raw[field];
    if (kind === 'text') out[field] = oneLine(v, 40);
    else if (kind === 'hours') { if (!validHours(v)) return null; out[field] = v; }
    else if (kind.indexOf(v) >= 0) out[field] = v;
    else return null;
  }
  return out;
}

const exact = (v) => Math.round(clampValue(v) * 1e6) / 1e6;
const sessionOrNull = (raw) => (isObj(raw) && Number.isFinite(Number(raw.credited))
  ? { credited: nonNeg(raw.credited, 100, 2), updatedAt: isoOrNull(raw.updatedAt) }
  : null);

const SLEEP_SOURCES = ['schedule', 'scene', 'exhaustion'];
const MEAL_PROFILES = ['sugary', 'balanced', 'rich'];
const BALANCE_STEPS = ['strong_deficit', 'mild_deficit', 'balanced', 'mild_surplus', 'strong_surplus'];
const ALCOHOL_STATES = ['Fine', 'Buzzed', 'Tipsy', 'Drunk', 'Very drunk', 'Hungover'];
const SOIL_STATES = ['clean', 'sweaty', 'dirty'];
const SOCIAL_MODES = ['none', 'text', 'call', 'in_person', 'group'];
const SOCIAL_TONES = ['none', 'warm', 'casual', 'tense'];
const COGNITIVE_MODES = ['quiet_rest', 'ordinary', 'focused_work', 'intense_strain'];
const EXERCISE_INTENSITIES = ['light', 'moderate', 'intense'];
const EXERCISE_FOCUSES = ['cardio', 'general', 'strength'];
/** The last workout, or null when any part of it is unreadable. */
const exerciseOrNull = (raw) => (isObj(raw) && isoOrNull(raw.at) && EXERCISE_INTENSITIES.indexOf(raw.intensity) >= 0
  ? { at: raw.at, intensity: raw.intensity, focus: oneOf(raw.focus, EXERCISE_FOCUSES, 'general') }
  : null);

/** Normalizes the engine fields shared by Engine and Bootstrap.body (and a scene checkpoint's body, Phase 4b). */
export function normalizeEngineBody(raw) {
  const o = isObj(raw) ? raw : {};
  const q = Number(o.sleepQuality);
  const ls = Number(o.lastSleepHours);
  return {
    asleep: o.asleep === true,
    awakeOverride: o.awakeOverride === true,
    awakeOverrideUntil: isoOrNull(o.awakeOverrideUntil),
    sceneWakeAt: isoOrNull(o.sceneWakeAt),
    sceneMainUntil: isoOrNull(o.sceneMainUntil),
    lastNapEndAt: isoOrNull(o.lastNapEndAt),
    lastNapSince: isoOrNull(o.lastNapSince),
    exhaustionWokeAt: isoOrNull(o.exhaustionWokeAt),
    bedtimeDelayMin: int(o.bedtimeDelayMin, 0, 120, 0),
    sleepSource: o.sleepSource == null ? null : oneOf(o.sleepSource, SLEEP_SOURCES, null),
    sleepQuality: o.sleepQuality != null && Number.isFinite(q) ? Math.min(1.15, Math.max(0.6, q)) : null,
    sleepSince: isoOrNull(o.sleepSince),
    sleepStartEnergy: o.sleepStartEnergy == null || !Number.isFinite(Number(o.sleepStartEnergy)) ? null : exact(o.sleepStartEnergy),
    awakeSince: isoOrNull(o.awakeSince),
    lastSleepHours: o.lastSleepHours != null && Number.isFinite(ls) && ls >= 0 ? nonNeg(ls, 48, 2) : null,
    lastSleepQuality: o.lastSleepQuality != null && Number.isFinite(Number(o.lastSleepQuality)) ? Math.min(1.15, Math.max(0.6, Number(o.lastSleepQuality))) : null,
    zeroEnergySince: isoOrNull(o.zeroEnergySince),
    lastMealAt: isoOrNull(o.lastMealAt),
    lastFood: oneLine(o.lastFood, 40),
    mealProfile: o.mealProfile == null ? null : oneOf(o.mealProfile, MEAL_PROFILES, null),
    mealProfileUntil: isoOrNull(o.mealProfileUntil),
    stuffedUntil: isoOrNull(o.stuffedUntil),
    starvingSince: isoOrNull(o.starvingSince),
    dailyIntake: nonNeg(o.dailyIntake, 100, 2),
    dayTrackedMin: int(Number(o.dayTrackedMin) * 60000, 0, 10000 * 60000, 0) / 60000,
    lastBalanceStep: o.lastBalanceStep == null ? null : oneOf(o.lastBalanceStep, BALANCE_STEPS, null),
    lastDrinkAt: isoOrNull(o.lastDrinkAt),
    lastDrink: oneLine(o.lastDrink, 40),
    caffeineAt: isoOrNull(o.caffeineAt),
    caffeineLoan: nonNeg(o.caffeineLoan, 50, 6),
    caffeineCrashAt: isoOrNull(o.caffeineCrashAt),
    caffeineDosesSinceSleep: nonNeg(o.caffeineDosesSinceSleep, 50, 2),
    alcoholAt: isoOrNull(o.alcoholAt),
    alcoholUnits: nonNeg(o.alcoholUnits, 50, 6),
    alcoholPeakUnits: nonNeg(o.alcoholPeakUnits, 50, 6),
    alcoholDehydrateUntil: isoOrNull(o.alcoholDehydrateUntil),
    hungoverUntil: isoOrNull(o.hungoverUntil),
    alcoholTold: oneOf(o.alcoholTold, ALCOHOL_STATES, 'Fine'),
    dehydratedSince: isoOrNull(o.dehydratedSince),
    bladderZeroSince: isoOrNull(o.bladderZeroSince),
    lastShowerAt: isoOrNull(o.lastShowerAt),
    soilState: oneOf(o.soilState, SOIL_STATES, 'clean'),
    soilSince: isoOrNull(o.soilSince),
    boringUntil: isoOrNull(o.boringUntil),
    lowFunSince: isoOrNull(o.lowFunSince),
    funSession: sessionOrNull(o.funSession),
    lastSocialAt: isoOrNull(o.lastSocialAt),
    lowSocialSince: isoOrNull(o.lowSocialSince),
    socialSession: sessionOrNull(o.socialSession),
    inSocialSince: isoOrNull(o.inSocialSince),
    lastChatActivityAt: isoOrNull(o.lastChatActivityAt),
    socialMode: oneOf(o.socialMode, SOCIAL_MODES, 'none'),
    socialTone: oneOf(o.socialTone, SOCIAL_TONES, 'none'),
    intimateComfort: o.intimateComfort === true,
    lowSolitudeSince: isoOrNull(o.lowSolitudeSince),
    cognitiveMode: oneOf(o.cognitiveMode, COGNITIVE_MODES, 'ordinary'),
    lowMentalSince: isoOrNull(o.lowMentalSince),
    refractoryUntil: isoOrNull(o.refractoryUntil),
    highDesireSince: isoOrNull(o.highDesireSince),
    lastExercise: exerciseOrNull(o.lastExercise),
    postWorkoutThirstUntil: isoOrNull(o.postWorkoutThirstUntil),
    postWorkoutHungerUntil: isoOrNull(o.postWorkoutHungerUntil),
    lastNightSleepHours: o.lastNightSleepHours != null && Number.isFinite(Number(o.lastNightSleepHours)) && Number(o.lastNightSleepHours) >= 0 ? nonNeg(o.lastNightSleepHours, 48, 2) : null,
    overtrainedAt: isoOrNull(o.overtrainedAt),
    dayExercise: isObj(o.dayExercise) && EXERCISE_INTENSITIES.indexOf(o.dayExercise.intensity) >= 0
      ? { intensity: o.dayExercise.intensity, strength: o.dayExercise.strength === true } : null,
    soreFrom: isoOrNull(o.soreFrom) && isoOrNull(o.soreUntil) ? o.soreFrom : null,
    soreUntil: isoOrNull(o.soreFrom) && isoOrNull(o.soreUntil) ? o.soreUntil : null,
  };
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
  const schemaKeys = Object.keys(FACT_SCHEMA);
  /** @type {Object<string, any>} */
  const facts = {};
  if (isObj(raw.facts)) {
    for (const k of schemaKeys) {
      const f = normalizeFacts(k, raw.facts[k]);
      if (f !== null) facts[k] = f;
    }
  }
  const waiting = list(raw.waiting).filter((k, i, arr) => schemaKeys.indexOf(k) >= 0 && arr.indexOf(k) === i);
  return {
    at: isoOrNull(raw.at),
    answers,
    waiting,
    facts,
    recent: list(raw.recent).filter((r) => isObj(r) && NEED_IDS.indexOf(r.need) >= 0).map((r) => ({ need: r.need, ...refill(r) })).filter((r) => r.what).slice(0, 24),
    health: normalizeHealth(raw.health),
    body: normalizeEngineBody(raw.body),
  };
}

/** The evolving cycle (cycle.js), or null when anything essential is unreadable (the cycle then re-seeds). */
export function normalizeCycleState(raw) {
  if (!isObj(raw) || !day(raw.start) || typeof raw.seed !== 'string') return null;
  const p = isObj(raw.pregnancy) && day(raw.pregnancy.conceivedOn) && day(raw.pregnancy.lmp) && raw.pregnancy.lmp <= raw.pregnancy.conceivedOn ? raw.pregnancy : null;
  const stress = Number(raw.stress);
  return {
    seed: oneLine(raw.seed, 40),
    start: raw.start,
    fluct: int(raw.fluct, -2, 2, 0),
    stress: Number.isFinite(stress) ? Math.round(Math.min(3, Math.max(0, stress)) * 2) / 2 : 0,
    fertileFrom: raw.fertileFrom == null ? null : int(raw.fertileFrom, 1, 60, null),
    viable: raw.viable === true,
    lastDay: day(raw.lastDay),
    nauseaDay: day(raw.nauseaDay),
    pregnancy: p ? {
      conceivedOn: p.conceivedOn, lmp: p.lmp, expected: p.expected == null ? null : int(p.expected, 21, 40, null), told: p.told === true,
      toldBy: p.told === true ? oneOf(p.toldBy, ['test', 'late'], null) : null,
      toldOn: p.told === true ? day(p.toldOn) : null,
    } : null,
    // Labor and the end of postpartum only as a pair 42 days apart; anything else is dropped (it would read as a
    // period weeks late).
    ...(birthPair(day(raw.laborDay), day(raw.postpartumUntil)) ? { laborDay: raw.laborDay, postpartumUntil: raw.postpartumUntil } : { laborDay: null, postpartumUntil: null }),
  };
}

/** Whether `until` is 42 days after `labor` (the postpartum of cycle.js). */
function birthPair(labor, until) {
  if (!labor || !until) return false;
  const ms = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((ms(until) - ms(labor)) / 864e5) === 42;
}

const SHAPES = CHOICES.bodyShape;
const FIT_BANDS = CHOICES.activityLevel; // the fitness bands have the activity levels' names
const TREND_DIRS = { shape: ['looser', 'tighter', 'toned', 'less_toned'], band: ['fitter', 'less_fit'] };
const axis = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.round(Math.min(100, Math.max(0, Number(v))) * 1e6) / 1e6 : null);

/** The physical state (physical.js), or null when anything essential is unreadable (it then re-seeds from the profile). */
export function normalizePhysical(raw) {
  if (!isObj(raw)) return null;
  const A = axis(raw.A);
  const M = axis(raw.M);
  const F = axis(raw.F);
  if (A === null || M === null || F === null || SHAPES.indexOf(raw.seedShape) < 0 || FIT_BANDS.indexOf(raw.seedActivity) < 0) return null;
  const t = isObj(raw.trend) ? raw.trend : {};
  const trendOf = (k) => (isObj(t[k]) && TREND_DIRS[k].indexOf(t[k].dir) >= 0 && isoOrNull(t[k].at) ? { dir: t[k].dir, at: t[k].at } : null);
  return {
    A, M, F,
    band: oneOf(raw.band, FIT_BANDS, F < 25 ? 'sedentary' : F < 55 ? 'normal' : F < 80 ? 'active' : 'athletic'),
    shape: oneOf(raw.shape, SHAPES, raw.seedShape),
    seedShape: raw.seedShape,
    seedActivity: raw.seedActivity,
    movedAt: isoOrNull(raw.movedAt),
    trend: { shape: trendOf('shape'), band: trendOf('band') },
  };
}

/** @returns {PhysicalEntry|null} */
function normalizePhysicalEntry(raw) {
  if (!isObj(raw) || FIT_BANDS.indexOf(raw.band) < 0) return null;
  const dirs = [...TREND_DIRS.shape, ...TREND_DIRS.band];
  return {
    band: raw.band,
    fitness: int(raw.fitness, 0, 100, 0),
    shape: oneOf(raw.shape, SHAPES, 'average'),
    setPoint: oneOf(raw.setPoint, SHAPES, 'average'),
    stiff: raw.stiff === true,
    sore: raw.sore === true,
    trend: list(raw.trend).filter((d, i, arr) => dirs.indexOf(d) >= 0 && arr.indexOf(d) === i).slice(0, 2),
  };
}

const FLOWS = ['heavy', 'light'];
/** @returns {CycleEntry|null} */
function normalizeCycleEntry(raw) {
  if (!isObj(raw) || !Object.prototype.hasOwnProperty.call(CYCLE_PHASES, raw.phase)) return null;
  const p = isObj(raw.pregnancy) ? raw.pregnancy : null;
  return {
    phase: raw.phase,
    day: int(raw.day, 1, 400, 1),
    length: int(raw.length, 21, 40, 28),
    late: int(raw.late, 0, 400, 0),
    flow: raw.flow == null ? null : oneOf(raw.flow, FLOWS, null),
    cramps: int(raw.cramps, 0, 2, 0),
    pregnancy: p ? { week: int(p.week, 0, 45, 0), trimester: int(p.trimester, 1, 3, 1), told: p.told === true } : null,
    postpartumWeek: raw.postpartumWeek == null ? null : int(raw.postpartumWeek, 1, 6, 1),
  };
}

const REL_TYPES = CHOICES.relationshipType;
const REL_DURATIONS = ['new', 'established', 'long_term', 'deep_history'];
const TARGET_ID = /^(user|kin:.{1,80}|npc:.{1,80})$/;
const score = (v, def) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Math.round(Math.min(100, Math.max(0, Number(v))) * 1e4) / 1e4 : def);

/** One target, or null when it cannot be read (a damaged person's bond then re-seeds from the profile). */
function normalizeTarget(id, raw) {
  if (!isObj(raw) || REL_TYPES.indexOf(raw.type) < 0 || !isoOrNull(raw.seededAt)) return null;
  const affection = score(raw.affection, null);
  const trust = score(raw.trust, null);
  if (affection === null || trust === null) return null;
  const ceiling = score(raw.ceiling, null);
  const h = raw.unresolvedHurt;
  const sev = isObj(h) ? score(h.severity, null) : null;
  return {
    id,
    name: oneLine(raw.name, 60),
    type: raw.type,
    duration: oneOf(raw.duration, REL_DURATIONS, 'established'),
    seedKey: typeof raw.seedKey === 'string' ? oneLine(raw.seedKey, 80) : null,
    seededAt: raw.seededAt,
    seenAt: isoOrNull(raw.seenAt) || raw.seededAt,
    affection,
    trust,
    // A ceiling is only a level above affection that talk can restore to.
    ceiling: ceiling !== null && ceiling > affection ? ceiling : null,
    lastContactAt: isoOrNull(raw.lastContactAt),
    contactReadAt: isoOrNull(raw.contactReadAt),
    gainDay: day(raw.gainDay),
    affectionGain: nonNeg(raw.affectionGain, 14, 4),
    trustGain: nonNeg(raw.trustGain, 4, 4),
    reading: isObj(raw.reading) && isoOrNull(raw.reading.readAt) && isoOrNull(raw.reading.since)
      ? {
        readAt: raw.reading.readAt, hours: raw.reading.hours == null || !Number.isFinite(Number(raw.reading.hours)) ? null : nonNeg(raw.reading.hours, 48, 4), since: raw.reading.since,
        chain: int(raw.reading.chain, 1, 1e6, 1), chainFrom: isoOrNull(raw.reading.chainFrom) || raw.reading.readAt,
      }
      : null,
    pending: isObj(raw.pending) && isoOrNull(raw.pending.at) && isoOrNull(raw.pending.readAt) ? { at: raw.pending.at, readAt: raw.pending.readAt } : null,
    // Unknown or unreadable: null, which the reading logic takes as "on the limit" (unproven).
    untrusted: raw.untrusted === true,
    goodReading: isObj(raw.goodReading) && isoOrNull(raw.goodReading.at) && isoOrNull(raw.goodReading.readAt) ? { at: raw.goodReading.at, readAt: raw.goodReading.readAt } : null,
    noise: raw.noise == null || raw.noise === '' || !Number.isFinite(Number(raw.noise)) ? null : Math.min(1, Math.max(0, Number(raw.noise))),
    talk: isObj(raw.talk) ? { creditH: nonNeg(raw.talk.creditH, 2, 4), stopped: raw.talk.stopped === true } : null,
    hashDoubt: int(raw.hashDoubt, 0, 4, 0),
    hashConflictAt: isoOrNull(raw.hashConflictAt),
    lastCool: isObj(raw.lastCool) && isoOrNull(raw.lastCool.at) ? { at: raw.lastCool.at, amount: nonNeg(raw.lastCool.amount, 10, 4), ceilingSet: raw.lastCool.ceilingSet === true } : null,
    unresolvedHurt: sev !== null && sev >= 15 ? { summary: oneLine(h.summary, 60), severity: sev, repaired: h.repaired === true, lastRepairAt: isoOrNull(h.lastRepairAt) } : null,
  };
}

/** The relationships record (relationships.js), or null. At most 12 targets; unreadable ones are dropped. */
export function normalizeRelationships(raw) {
  if (!isObj(raw)) return null;
  /** @type {Object<string, any>} */
  const targets = {};
  if (isObj(raw.targets)) {
    for (const id of Object.keys(raw.targets)) {
      if (!TARGET_ID.test(id) || Object.keys(targets).length >= 12) continue;
      const t = normalizeTarget(id, raw.targets[id]);
      if (t) targets[id] = t;
    }
  }
  const s = raw.shock;
  const shock = isObj(s) && isoOrNull(s.until) && isoOrNull(s.cooldownUntil) ? { until: s.until, cooldownUntil: s.cooldownUntil, count: int(s.count, 0, 1e6, 1) } : null;
  return { targets, shock };
}

const DURATION_WORDS = REL_DURATIONS;
const BOND_BANDS = ['solid', 'cooling', 'strained', 'breaking'];
/** @returns {RelationshipEntry|null} */
function normalizeRelationshipEntry(raw) {
  if (!isObj(raw) || REL_TYPES.indexOf(raw.type) < 0) return null;
  return {
    type: raw.type,
    duration: oneOf(raw.duration, DURATION_WORDS, 'established'),
    affection: int(raw.affection, 0, 100, 0),
    trust: int(raw.trust, 0, 100, 0),
    band: oneOf(raw.band, BOND_BANDS, 'solid'),
    quietDays: raw.quietDays == null ? null : int(raw.quietDays, 1, 10000, null),
    shock: raw.shock === true,
    hurt: raw.hurt === true,
  };
}

/** The last contact reading, or null. `same`: the chat's newest message was unchanged since the read before. */
function normalizeContact(raw) {
  if (!isObj(raw) || !isoOrNull(raw.readAt)) return null;
  return { lastAt: isoOrNull(raw.lastAt), readAt: raw.readAt, none: raw.none === true, same: raw.same === true };
}

/** The scene read's cadence (scene.js), or null. Times ahead of the clock are healed by the run (saneScene). */
function normalizeScene(raw) {
  if (!isObj(raw)) return null;
  return {
    lastReadAt: isoOrNull(raw.lastReadAt),
    nextReadAt: isoOrNull(raw.nextReadAt),
    idleSteps: int(raw.idleSteps, 0, 3, 0),
    mode: oneOf(raw.mode, ['active', 'idle', 'asleep', 'paused'], 'active'),
    readsToday: int(raw.readsToday, 0, 9999, 0),
    readsDay: day(raw.readsDay),
    ring: list(raw.ring).filter((h) => typeof h === 'string' && /^[0-9a-f]{8}$/.test(h)).slice(0, 3),
    driftRun: int(raw.driftRun, 0, 8, 0),
    contactRun: int(raw.contactRun, 0, 1e6, 0),
    liveRun: int(raw.liveRun, 0, 1e6, 0),
    badRun: int(raw.badRun, 0, 1e6, 0),
    owed: ['body', 'relationships'].filter((k) => list(raw.owed).indexOf(k) >= 0),
  };
}

/** The kinds of event a scene read can record (events.js); `nap` is a sleep with a wake time. */
export const EVENT_KINDS = ['meal', 'drink', 'bathroom', 'hygiene', 'sleep', 'nap', 'exercise', 'fun', 'social', 'intimacy'];
/** At most this many idempotency stamps are kept (the newest). */
export const STAMPS_MAX = 64;
/** At most this many health changes are kept between two reads. */
export const HEALTH_MARKS_MAX = 16;
let bodyDefaults = null;
/** A checkpoint's body as saved: only the fields that differ from a fresh engine's (status.json stays small). */
function compactBody(body) {
  if (!bodyDefaults) bodyDefaults = normalizeEngineBody({});
  const out = {};
  for (const k of Object.keys(body)) if (JSON.stringify(body[k]) !== JSON.stringify(bodyDefaults[k])) out[k] = body[k];
  return out;
}

/**
 * Phase 4b, the events read from the scene (events.js): the checkpoint of the body at the last read (its time, the
 * exact values and the body's fields, compact) that a read with events replays from, and the idempotency stamps of
 * the events applied (kind, short label, stated time), kept for the visible chat window. Null when absent.
 */
function normalizeSceneLog(raw) {
  if (!isObj(raw)) return null;
  const cp = raw.checkpoint;
  let checkpoint = null;
  if (isObj(cp) && isoOrNull(cp.at) && isObj(cp.values)) {
    /** @type {Object<string, number>} */
    const values = {};
    for (const id of NEED_IDS) if (cp.values[id] !== null && cp.values[id] !== '' && Number.isFinite(Number(cp.values[id]))) values[id] = exact(cp.values[id]);
    checkpoint = { at: cp.at, values, body: compactBody(normalizeEngineBody(cp.body)), health: normalizeHealth(cp.health) };
  }
  const marks = list(raw.marks).filter((m) => isObj(m) && isoOrNull(m.at)).map((m) => ({ at: m.at, health: normalizeHealth(m.health) })).slice(-HEALTH_MARKS_MAX);
  const stamps = list(raw.stamps).filter((x) => isObj(x) && EVENT_KINDS.indexOf(x.k) >= 0 && isoOrNull(x.t))
    .map((x) => ({
      k: x.k, l: String(typeof x.l === 'string' ? x.l : '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40), t: x.t,
      ...(isoOrNull(x.s) ? { s: x.s } : {}), ...(x.n > 1 ? { n: int(x.n, 1, 999, 1) } : {}), ...(x.p ? { p: oneLine(x.p, 16) } : {}),
    }))
    .slice(-STAMPS_MAX);
  const pending = list(raw.pending).filter((x) => isObj(x) && EVENT_KINDS.indexOf(x.kind) >= 0 && isoOrNull(x.confirmAt))
    .map((x) => ({
      id: oneLine(x.id, 60) || `${x.kind}:${oneLine(x.label, 40).toLowerCase()}`,
      kind: x.kind,
      label: oneLine(x.label, 40).toLowerCase(),
      event: isObj(x.event) ? { ...x.event } : { kind: x.kind },
      firstSeenAt: isoOrNull(x.firstSeenAt) || x.confirmAt,
      lastSeenAt: isoOrNull(x.lastSeenAt) || x.confirmAt,
      confirmAt: x.confirmAt,
    }))
    .slice(-8);
  const am = raw.activeMeal;
  const activeMeal = isObj(am) && isoOrNull(am.lastAt) && ['snack', 'light', 'normal', 'heavy'].indexOf(am.appliedPortion) >= 0
    ? {
      startedAt: isoOrNull(am.startedAt) || am.lastAt,
      lastAt: am.lastAt,
      label: oneLine(am.label, 40).toLowerCase(),
      appliedPortion: am.appliedPortion,
      appliedPts: nonNeg(am.appliedPts, 10, 2),
      food: oneLine(am.food, 40),
    }
    : null;
  const d = raw.lastReadDiag;
  const lastReadDiag = isObj(d) && isoOrNull(d.at)
    ? {
      at: d.at,
      turnChanged: d.turnChanged === true,
      rawCount: int(d.rawCount, 0, 99, 0),
      appliedCount: int(d.appliedCount, 0, 99, 0),
      droppedCount: int(d.droppedCount, 0, 99, 0),
      pendingCount: int(d.pendingCount, 0, 99, 0),
      reason: oneLine(d.reason, 32) || 'ok',
    }
    : null;
  return { checkpoint, stamps, marks, pending, activeMeal, lastReadDiag };
}

/** @returns {Engine|null} */
function normalizeEngine(raw) {
  if (!isObj(raw)) return null;
  /** @type {Object<string, number>} */
  const values = {};
  if (isObj(raw.values)) {
    for (const id of NEED_IDS) {
      if (Number.isFinite(Number(raw.values[id])) && raw.values[id] !== null && raw.values[id] !== '') {
        values[id] = exact(raw.values[id]);
      }
    }
  }
  const note = (x, key) => (isObj(x) && oneLine(x[key], 400) && isoOrNull(x.at) ? { [key]: oneLine(x[key], 400), at: isoOrNull(x.at) } : null);
  return {
    at: isoOrNull(raw.at),
    values,
    ...normalizeEngineBody(raw),
    day: day(raw.day),
    bodyNote: /** @type {any} */ (note(raw.bodyNote, 'text')),
    bladderToldAt: isoOrNull(raw.bladderToldAt),
    // 0.5.0 kept { phase, at }: read as a key that matches no note, so the new note goes out once.
    cycleNote: /** @type {any} */ (note(raw.cycleNote, 'key') || (isObj(raw.cycleNote) && typeof raw.cycleNote.phase === 'string' && isoOrNull(raw.cycleNote.at) ? { key: oneLine(raw.cycleNote.phase, 40), at: raw.cycleNote.at } : null)),
    cycleState: normalizeCycleState(raw.cycleState),
    immuneUntil: day(raw.immuneUntil),
    headacheDay: day(raw.headacheDay),
    allergyDay: day(raw.allergyDay),
    healthNote: /** @type {any} */ (note(raw.healthNote, 'key')),
    physical: normalizePhysical(raw.physical),
    physicalNote: /** @type {any} */ (note(raw.physicalNote, 'key')),
    relationships: normalizeRelationships(raw.relationships),
    relationshipsNote: /** @type {any} */ (note(raw.relationshipsNote, 'key')),
    painkillerUntil: isoOrNull(raw.painkillerUntil),
    scene: normalizeScene(raw.scene),
    lastTurnHash: typeof raw.lastTurnHash === 'string' && /^[0-9a-f]{8}$/.test(raw.lastTurnHash) ? raw.lastTurnHash : null,
    lastUserActivityAt: isoOrNull(raw.lastUserActivityAt),
    awaySince: isoOrNull(raw.awaySince),
    sceneLog: normalizeSceneLog(raw.sceneLog),
  };
}

/** @returns {Entry} */
export function normalizeEntry(raw) {
  const e = isObj(raw) ? raw : {};
  /** @type {Object<string, NeedState>} */
  const needs = {};
  if (isObj(e.needs)) for (const id of NEED_IDS) if (isObj(e.needs[id])) needs[id] = normalizeNeed(e.needs[id]);
  return {
    name: oneLine(e.name, 60) || null,
    phase: oneOf(e.phase, ['new', 'bootstrap', 'tracking'], Object.keys(needs).length ? 'tracking' : 'new'),
    lastReadAt: isoOrNull(e.lastReadAt),
    nextCheckAt: isoOrNull(e.nextCheckAt),
    inChatSince: isoOrNull(e.inChatSince),
    contact: normalizeContact(e.contact),
    needs,
    health: normalizeHealth(e.health),
    cycle: normalizeCycleEntry(e.cycle),
    physical: normalizePhysicalEntry(e.physical),
    relationship: normalizeRelationshipEntry(e.relationship),
    cycleHeld: isObj(e.cycleHeld) && ['pregnancy', 'postpartum'].indexOf(e.cycleHeld.kind) >= 0 ? { kind: e.cycleHeld.kind, told: e.cycleHeld.told === true } : null,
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
