// The program's two files in its Kindroid folder, shared by the run and the screen:
//   settings.json  written by the screen only: which Kin, the theme, the person's time zone, whether the Kin is told
//                  about its body, and each Kin's profile (what KinState knows about it).
//   status.json    written by the run only: per Kin, the needs and what explains them, health, cycle, the mood read
//                  from the Kin, the day off screen, and the first activation.
// One writer per file, so the screen and a run never overwrite each other. Both are normalized on every read: a
// damaged or hand-edited file can never break the screen or the run, it only falls back to defaults.
import { NEED_IDS, clampValue } from './needs.js';
import { THEMES, CHOICES, PROFILE_DEFAULTS, RUN_MODES, DISPATCH_INTERVAL_MIN, DISPATCH_INTERVAL_MAX, DISPATCH_INTERVAL_STEP, DEFAULT_DISPATCH_INTERVAL_MIN, isObj, parse, oneLine, isoOrNull, oneOf, int, nonNeg, day, list, normalizeDispatchInterval, normalizeProfile, normalizeSettings, profileOf, refill, normalizeHealth, normalizeReadDiag, normalizeScreenEntry, SHAPES, FIT_BANDS, TREND_DIRS, REL_TYPES, REL_DURATIONS } from './screenState.js';
export { THEMES, CHOICES, PROFILE_DEFAULTS, RUN_MODES, DISPATCH_INTERVAL_MIN, DISPATCH_INTERVAL_MAX, DISPATCH_INTERVAL_STEP, DEFAULT_DISPATCH_INTERVAL_MIN, oneLine, normalizeDispatchInterval, normalizeProfile, normalizeSettings, profileOf, normalizeReadDiag };

/** @typedef {{ label: string, value: string }} Factor */
/** @typedef {{ at: string|null, what: string, where: string, delta: number }} Refill */
/** @typedef {{ value: number, rate: number|null, factors: Factor[], next: { text: string, at: string|null }|null, recent: Refill[], told: { text: string, at: string|null }|null, updatesToday: number, updatesMax: number|null, lastChargedRank: number, band: 'ok'|'mild'|'moderate'|'strong' }} NeedState */
/** @typedef {{ at: string|null, until: string|null, kind: string, what: string, note: string, event: boolean }} AwayItem */
/** @typedef {{ [k: string]: any }} Entry */
/** @typedef {{ v: 1, runVersion: string|null, kins: Object<string, Entry> }} Status */
/** @typedef {{ at: string|null, answers: { need: string, answer: string, start: number|null, retrying: boolean, asked: boolean }[], waiting: string[], facts: Object<string, any>, recent: (Refill & { need: string })[], health: Health|null, body: Partial<Engine> }} Bootstrap */
/** @typedef {{ [k: string]: any }} Engine */
/** @typedef {{ summary: string, severity: number, repaired: boolean, lastRepairAt: string|null }} Hurt */
/** @typedef {{ [k: string]: any }} Target */
/** @typedef {{ targets: Object<string, Target>, shock: { until: string, cooldownUntil: string, count: number }|null }} Relationships */
/** @typedef {{ phase: string, day: number, length: number, late: number, flow: 'heavy'|'light'|null, cramps: number, pregnancy: { week: number, trimester: number, told: boolean }|null, postpartumWeek: number|null }} CycleEntry */
/** @typedef {{ type: string, duration: string, affection: number, trust: number, band: string, quietDays: number|null, shock: boolean, hurt: boolean }} RelationshipEntry */
/** @typedef {{ band: string, fitness: number, shape: string, setPoint: string, stiff: boolean, sore: boolean, trend: string[] }} PhysicalEntry */
/** @typedef {{ [k: string]: any }} Profile */
/** @typedef {{ v: 1, kinId: string|null, theme: string, tz: string, tellBody: boolean, scenePaused: boolean, runMode: 'play'|'pause'|'stop', dispatchIntervalMin: number, profiles: Object<string, Profile> }} Settings */
/** @typedef {{ condition: string, stage: string, progress: number, baseHours: number, onsetAt: string|null, day: number, days: number }} Health */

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
  const lastReadDiag = normalizeReadDiag(raw.lastReadDiag);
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
    pausedAt: isoOrNull(raw.pausedAt),
    revokedAt: isoOrNull(raw.revokedAt),
    lastDispatchAt: isoOrNull(raw.lastDispatchAt),
    sceneLog: normalizeSceneLog(raw.sceneLog),
  };
}

/** @returns {Entry} */
export function normalizeEntry(raw) {
  const e = isObj(raw) ? raw : {};
  return {
    ...normalizeScreenEntry(e),
    bootstrap: normalizeBootstrap(e.bootstrap),
    engine: normalizeEngine(e.engine),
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
