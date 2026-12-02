// Screen-side normalization and settings/profile schemas for KinState. Shared by src/core/state.js (run) and
// src/screen/ (bundled into screen/app.js), keeping heavy engine/replay normalizers out of screen/app.js.
// Pure, Safari 14 compatible, single-line imports/exports only.
import { NEED_IDS, MOODS, MOOD_ABOUT, STAGES, STAGE_FROM, CYCLE_PHASES, clampValue, stageOf, illnessDays, isCondition } from './needs.js';

export const THEMES = { warm: 'Warm (Kindroid)', sage: 'Sage' };

export const RUN_MODES = ['play', 'pause', 'stop'];
export const DISPATCH_INTERVAL_MIN = 15;
export const DISPATCH_INTERVAL_MAX = 120;
export const DISPATCH_INTERVAL_STEP = 15;
export const DEFAULT_DISPATCH_INTERVAL_MIN = 15;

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

// ------------------------------------------------------------ small readers: anything unexpected becomes the default

export const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
export const parse = (v) => {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return null; }
};
/** One line of text, at most `max` characters. */
export function oneLine(v, max = 200) {
  if (typeof v !== 'string') return '';
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}
export const isoOrNull = (v) => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null);
export const oneOf = (v, list, def) => (list.indexOf(v) >= 0 ? v : def);
export const int = (v, min, max, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
};
export const nonNeg = (v, max = 1e6, decimals = 6) => {
  const n = Number(v);
  if (v === null || v === '' || !Number.isFinite(n)) return 0;
  const clamped = Math.min(max, Math.max(0, n));
  const f = 10 ** decimals;
  return Math.round(clamped * f) / f;
};
export const clock = (v, def) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : def);
export function day(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (!Number.isFinite(dt.getTime())) return null;
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d ? v : null;
}
export const list = (v) => (Array.isArray(v) ? v : []);

// ------------------------------------------------------------ settings.json

export function normalizeDispatchInterval(v) {
  if (v === null || v === '' || !Number.isFinite(Number(v))) return DEFAULT_DISPATCH_INTERVAL_MIN;
  const clamped = Math.min(DISPATCH_INTERVAL_MAX, Math.max(DISPATCH_INTERVAL_MIN, Number(v)));
  return Math.round(clamped / DISPATCH_INTERVAL_STEP) * DISPATCH_INTERVAL_STEP;
}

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

export function normalizeSettings(raw) {
  const s = parse(raw);
  const o = isObj(s) ? s : {};
  /** @type {Record<string, any>} */
  const profiles = {};
  if (isObj(o.profiles)) for (const [id, p] of Object.entries(o.profiles)) if (id) profiles[id] = normalizeProfile(p);
  const runMode = oneOf(o.runMode, RUN_MODES, 'play');
  return {
    v: 1,
    kinId: typeof o.kinId === 'string' && o.kinId ? o.kinId : null,
    theme: THEMES[o.theme] ? o.theme : 'warm',
    tz: typeof o.tz === 'string' && o.tz ? o.tz : 'UTC',
    tellBody: o.tellBody !== false,
    scenePaused: runMode !== 'play' ? true : o.scenePaused === true,
    runMode,
    dispatchIntervalMin: normalizeDispatchInterval(o.dispatchIntervalMin),
    profiles,
  };
}

/** A Kin's profile from the settings (the defaults until the person saves one). */
export const profileOf = (settings, kinId) => (kinId && settings.profiles[kinId]) || normalizeProfile(null);

// ------------------------------------------------------------ screen-visible status.json fields

export const refill = (r) => ({ at: isoOrNull(r.at), what: oneLine(r.what, 80), where: oneLine(r.where, 40), delta: int(r.delta, -100, 100, 0) });

const NEED_BANDS = ['ok', 'mild', 'moderate', 'strong'];

export function normalizeNeed(raw) {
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

export function normalizeMood(raw) {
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

export function normalizeAway(raw) {
  if (!isObj(raw)) return null;
  const items = list(raw.items).filter(isObj).map((x) => ({
    at: isoOrNull(x.at), until: isoOrNull(x.until), kind: oneLine(x.kind, 20) || 'other',
    what: oneLine(x.what, 80), note: oneLine(x.note, 100), event: x.event === true,
  })).filter((x) => x.what).slice(-24);
  if (!items.length) return null;
  return { from: isoOrNull(raw.from), to: isoOrNull(raw.to), toldAt: isoOrNull(raw.toldAt), items, alsoSent: list(raw.alsoSent).map((x) => oneLine(x, 60)).filter(Boolean).slice(0, 6) };
}

/** Typical length of an illness of hours, for a record without one (the old static health). */
const HOURS_OF = { headache: 8, allergy: 12 };

/**
 * An illness, or null. An old static record ({ condition, day, days, stage }, from 0.4.0 and the first activation)
 * moves to the evolving shape.
 */
export function normalizeHealth(raw) {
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

export const SHAPES = CHOICES.bodyShape;
export const FIT_BANDS = CHOICES.activityLevel;
export const TREND_DIRS = { shape: ['looser', 'tighter', 'toned', 'less_toned'], band: ['fitter', 'less_fit'] };

export function normalizePhysicalEntry(raw) {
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
export function normalizeCycleEntry(raw) {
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

export const REL_TYPES = CHOICES.relationshipType;
export const REL_DURATIONS = ['new', 'established', 'long_term', 'deep_history'];
const BOND_BANDS = ['solid', 'cooling', 'strained', 'breaking'];

export function normalizeRelationshipEntry(raw) {
  if (!isObj(raw) || REL_TYPES.indexOf(raw.type) < 0) return null;
  return {
    type: raw.type,
    duration: oneOf(raw.duration, REL_DURATIONS, 'established'),
    affection: int(raw.affection, 0, 100, 0),
    trust: int(raw.trust, 0, 100, 0),
    band: oneOf(raw.band, BOND_BANDS, 'solid'),
    quietDays: raw.quietDays == null ? null : int(raw.quietDays, 1, 10000, null),
    shock: raw.shock === true,
    hurt: raw.hurt === true,
  };
}

/** The last contact reading, or null. `same`: the chat's newest message was unchanged since the read before. */
export function normalizeContact(raw) {
  if (!isObj(raw) || !isoOrNull(raw.readAt)) return null;
  return { lastAt: isoOrNull(raw.lastAt), readAt: raw.readAt, none: raw.none === true, same: raw.same === true };
}

export function normalizeReadDiag(raw) {
  if (!isObj(raw) || !isoOrNull(raw.at)) return null;
  return {
    at: raw.at,
    turnChanged: raw.turnChanged === true,
    rawCount: int(raw.rawCount, 0, 99, 0),
    appliedCount: int(raw.appliedCount, 0, 99, 0),
    droppedCount: int(raw.droppedCount, 0, 99, 0),
    pendingCount: int(raw.pendingCount, 0, 99, 0),
    reason: oneLine(raw.reason, 32) || 'ok',
  };
}

function normalizeScreenBootstrap(raw) {
  if (!isObj(raw)) return null;
  const answers = list(raw.answers).filter(isObj).filter((a) => NEED_IDS.indexOf(a.need) >= 0).map((a) => ({
    need: a.need,
    answer: oneLine(a.answer, 120),
    start: a.start == null ? null : Math.round(clampValue(a.start)),
    retrying: a.retrying === true,
    asked: a.asked !== false,
  }));
  if (!answers.length) return null;
  const waiting = list(raw.waiting).filter((k, i, arr) => typeof k === 'string' && k && arr.indexOf(k) === i);
  return { at: isoOrNull(raw.at), answers, waiting };
}

/** Normalizes all Entry fields visible to the screen (no heavy engine/bootstrap replay state). */
export function normalizeScreenEntry(raw) {
  const e = isObj(raw) ? raw : {};
  /** @type {Record<string, any>} */
  const needs = {};
  if (isObj(e.needs)) for (const id of NEED_IDS) if (isObj(e.needs[id])) needs[id] = normalizeNeed(e.needs[id]);
  const sceneReads = isObj(e.engine) && isObj(e.engine.scene) && e.engine.scene.readsToday != null && e.engine.scene.readsToday !== '' && Number.isFinite(Number(e.engine.scene.readsToday))
    ? int(e.engine.scene.readsToday, 0, 9999, 0) : null;
  const logDiag = isObj(e.engine) && isObj(e.engine.sceneLog) ? normalizeReadDiag(e.engine.sceneLog.lastReadDiag) : null;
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
    readsToday: sceneReads !== null ? sceneReads : int(e.readsToday, 0, 9999, 0),
    readDiag: logDiag || normalizeReadDiag(e.readDiag),
    runState: oneOf(e.runState, RUN_MODES, 'play'),
    bootstrap: normalizeScreenBootstrap(e.bootstrap),
    error: oneLine(e.error, 300) || null,
    engine: null,
    rev: int(e.rev, 0, 1e9, 0),
  };
}

export function normalizeScreenStatus(raw) {
  const s = parse(raw);
  const o = isObj(s) ? s : {};
  /** @type {Record<string, any>} */
  const kins = {};
  if (isObj(o.kins)) for (const [id, e] of Object.entries(o.kins)) if (id) kins[id] = normalizeScreenEntry(e);
  return { v: 1, runVersion: typeof o.runVersion === 'string' ? o.runVersion : null, kins };
}
