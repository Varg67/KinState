// One Kin's entry, brought up to now: time passes in the engine since the last run, the daily counts start again on a
// new day, and each need gets what the screen shows (value, rate and why, next band change, last refills). Also the
// first-activation steps: the JSON keys read so far, and the start of tracking. Pure: no Node, no kin calls.
import { PAINKILLER_HOURS, NEED_RULES, simulate, nextChanges, describeRate, isAsleep, isWorking, bedtimeQuality, needIdsFor } from './engine.js';
import { stepCycle, cycleView, saneCycle, cycleEffects, isHeld } from './cycle.js';
import { seedPhysical, physicalEntry, bodyHeld, bandWithHysteresis as fitBandWithHysteresis, resolveShapeWithHysteresis, SORE_DELAY_H, SORE_HOURS } from './physical.js';
import { INFECTIONS } from './health.js';
import { ensureRelationships, absorbContact, relationshipEntry, shockActive, SHOCK_HOURS, SHOCK_COOLDOWN_DAYS } from './relationships.js';
import { startingValues, NOT_READ_START } from './bootstrap.js';
import { askedKeys } from './prompts.js';
import { factRank, FINE } from './notes.js';
import { dayKey, nextQuarter, daysBetween } from './time.js';
import { normalizeEntry, HEALTH_MARKS_MAX } from './state.js';
import { uiVal, bandWithHysteresis } from './needs.js';

/** @import { Entry, Engine, Profile, NeedState, Bootstrap } from './state.js' */

const START_VALUE = 70;
const DESIRE_START = 100; // a Desire that appears later (the libido was none) starts satisfied

/** An engine record that knows nothing yet. @returns {Engine} */
export function emptyEngine() {
  return {
    at: null, values: {}, asleep: false, awakeOverride: false, awakeOverrideUntil: null, sceneWakeAt: null, sceneMainUntil: null, lastNapEndAt: null, lastNapSince: null, exhaustionWokeAt: null, bedtimeDelayMin: 0, sleepSource: null, sleepQuality: null, sleepSince: null, sleepStartEnergy: null,
    awakeSince: null, lastSleepHours: null, lastNightSleepHours: null, lastSleepQuality: null, zeroEnergySince: null,
    lastMealAt: null, lastFood: '', mealProfile: null, mealProfileUntil: null, stuffedUntil: null, starvingSince: null,
    dailyIntake: 0, dayTrackedMin: 0, lastBalanceStep: null,
    lastDrinkAt: null, lastDrink: '', caffeineAt: null, caffeineLoan: 0, caffeineCrashAt: null, caffeineDosesSinceSleep: 0,
    alcoholAt: null, alcoholUnits: 0, alcoholPeakUnits: 0, alcoholDehydrateUntil: null, hungoverUntil: null, alcoholTold: FINE,
    dehydratedSince: null, bladderZeroSince: null,
    lastShowerAt: null, soilState: 'clean', soilSince: null,
    boringUntil: null, lowFunSince: null, funSession: null,
    lastSocialAt: null, lowSocialSince: null, socialSession: null,
    inSocialSince: null, lastChatActivityAt: null, socialMode: 'none', socialTone: 'none', intimateComfort: false, lowSolitudeSince: null,
    cognitiveMode: 'ordinary', lowMentalSince: null,
    refractoryUntil: null, highDesireSince: null,
    lastExercise: null, postWorkoutThirstUntil: null, postWorkoutHungerUntil: null, overtrainedAt: null,
    day: null, bodyNote: null, bladderToldAt: null, cycleNote: null, cycleState: null,
    immuneUntil: null, headacheDay: null, allergyDay: null, healthNote: null,
    physical: null, dayExercise: null, soreFrom: null, soreUntil: null, physicalNote: null,
    relationships: null, relationshipsNote: null, painkillerUntil: null, scene: null, lastTurnHash: null,
    lastUserActivityAt: null, awaySince: null, pausedAt: null, revokedAt: null, lastDispatchAt: null, sceneLog: null,
  };
}

/**
 * The entry at `now`: the needs moved on by the time passed since the engine last ran. An entry without an engine
 * record (a hand-made file, the harness's scenes) starts from the values it shows, at `now`.
 * @param {Entry} entry
 * Health moves on with the time passed (and, with `kinId`, the daily draws run): the entry carries the new health.
 * @param {{ profile: Profile, tz: string, now: Date, kinId?: string|null }} options
 * @returns {Entry}
 */
export function advance(entry, { profile, tz, now, kinId = null }) {
  const today = dayKey(now, tz);
  const savedMs = entry.engine ? Date.parse(entry.engine.at) : NaN;
  const savedAt = Number.isFinite(savedMs) ? new Date(savedMs) : null;
  const futureDay = savedAt && daysBetween(today, dayKey(savedAt, tz)) > 1;
  // A temporary rollback must not rewind the simulation cursor or reset counters. A checkpoint
  // far in the future uses the same recovery rule as an implausible saved day.
  if (savedAt && savedAt > now && !futureDay) {
    return { ...entry, nextCheckAt: nextQuarter(now).toISOString() };
  }
  const ids = needIdsFor(profile);
  const hadEngine = Boolean(entry.engine);
  const engine = entry.engine ? { ...emptyEngine(), ...entry.engine } : { ...emptyEngine(), at: now.toISOString(), asleep: isAsleep(now, profile, tz) };
  const values = {};
  for (const id of ids) {
    const known = engine.values[id] ?? (entry.needs[id] ? entry.needs[id].value : undefined);
    values[id] = known ?? (id === 'desire' ? DESIRE_START : START_VALUE);
  }
  // A stored day more than a day ahead of now (a damaged file, or a clock that once jumped forward) is not believed:
  // the forward-only day turns would otherwise never run again. The same for an immunity far past its 21 days.
  if (engine.day && daysBetween(today, engine.day) > 1) engine.day = null;
  if (engine.immuneUntil && daysBetween(today, engine.immuneUntil) > 22) engine.immuneUntil = null;
  engine.cycleState = saneCycle(engine.cycleState || null, profile, today);
  sanePhysical(engine, now);
  // Physical: seeded from the profile on the first run with a Kin, and re-seeded (shape or activity level on its own)
  // when the person edits either; before the time passes, so the days run with the profile as it is now.
  if (kinId) engine.physical = seedPhysical(engine.physical || null, profile, now);
  // Relationships: the bond with the person seeded (or re-seeded after an edit of its type or date), then the last
  // contact reading taken in (forward only, idempotent). Before the time passes, so the days see the contact.
  saneRelationships(engine, now);
  if (kinId) {
    const contact = saneContact(entry.contact, now);
    engine.relationships = absorbContact(ensureRelationships(engine.relationships, profile, now, tz), contact, { profile, tz });
  }
  const from = savedAt && savedAt < now ? savedAt : now;
  const run = simulate({ values, state: engine, from, to: now, profile, tz, health: entry.health, kinId });
  const health = run.health;
  const state = { ...engine, ...run.state };
  // Phase 4b: the health's changes since the last read, with their times, so a scene replay follows them (events.js).
  if (state.sceneLog && run.healthMarks.length) {
    state.sceneLog = { ...state.sceneLog, marks: [...(state.sceneLog.marks || []), ...run.healthMarks].slice(-HEALTH_MARKS_MAX) };
  }
  const asleep = from.getTime() < now.getTime() || hadEngine ? Boolean(state.asleep) : isAsleep(now, profile, tz);
  // The cycle brought to today (seeded on the first run, re-seeded when the profile's seed changed, caught up after
  // a long gap); only a real run (with a Kin) keeps it. The day's stress delay ran at the rollover inside simulate.
  const cycleDay = run.state.day && run.state.day > today ? run.state.day : today;
  // This step is the run's own day: the profile is read now (a pregnancy turned off ends here, not on a replayed day).
  if (kinId) state.cycleState = stepCycle(state.cycleState || null, { profile, kinId, day: cycleDay, seen: true });
  const cyc = cycleView(state.cycleState || null, profile, cycleDay);
  const cycle = cyc ? cycleEntry(cyc, profile) : null;
  const held = isHeld(state.cycleState) ? state.cycleState : null;
  const cycleHeld = held ? { kind: held.pregnancy ? 'pregnancy' : 'postpartum', told: Boolean(held.pregnancy && held.pregnancy.told) } : null;
  // Stiffness is not told while ill (an infection) nor during any condition at its peak (a headache, an allergy
  // flare): spec 12.2 rule 6. The stiff clock itself only restarts for infections (physical.js).
  // An acute rupture (the somatic shock of a hard blow in a bond) silences it too.
  const quiet = Boolean(health && (INFECTIONS.indexOf(health.condition) >= 0 || health.stage === 'peak')) || shockActive(state.relationships, now.getTime());
  const physical = physicalEntry(state, now.getTime(), { ill: quiet, held: bodyHeld(state.cycleState) });
  if (asleep && state.sleepQuality === null) {
    state.sleepQuality = bedtimeQuality({
      values: run.values, health, phase: cyc && cyc.fx, profile,
      caffeineAt: state.caffeineAt, alcoholAt: state.alcoholAt, alcoholUnits: state.alcoholUnits,
      shock: shockActive(state.relationships, now.getTime()), at: now,
    });
  }

  // Only forward: a clock that went back does not start the day's counts again.
  const newDay = !engine.day || today > engine.day;
  const day = run.state.day && run.state.day > today ? run.state.day : today;
  const inWorkSchedule = !asleep && isWorking(now, profile, tz);
  const moment = {
    asleep, sleepQuality: state.sleepQuality ?? 1, values: run.values, health,
    phase: cyc && cyc.fx, nausea: Boolean(cyc && cyc.nausea), profile, state, at: now, tz, inWorkSchedule,
  };
  const next = nextChanges({ values: run.values, state, now, profile, tz, health });

  /** @type {Object<string, NeedState>} */
  const needs = {};
  for (const id of ids) {
    const before = entry.needs[id];
    const events = run.events.filter((e) => e.need === id).reverse();
    const val = uiVal(run.values[id]);
    const prevTold = before ? before.told : null;
    const resetRank = prevTold && prevTold.text !== FINE ? factRank(id, prevTold.text, val) : 0;
    needs[id] = {
      value: val,
      ...describeRate(id, moment),
      next: next[id],
      recent: [...events, ...(before ? before.recent : [])].slice(0, 5),
      told: prevTold,
      updatesToday: before && !newDay ? before.updatesToday : 0,
      updatesMax: NEED_RULES[id].cap,
      lastChargedRank: before && !newDay ? (before.lastChargedRank || 0) : resetRank,
      // Kept on every run, told or not, so the deadband follows the value and not only what was sent.
      band: bandWithHysteresis(val, before && before.band ? before.band : 'ok'),
    };
  }
  return {
    ...entry,
    phase: 'tracking',
    needs,
    health,
    cycle,
    cycleHeld,
    physical,
    relationship: state.relationships ? relationshipEntry(state.relationships, profile, now, tz) : null,
    tellsToday: newDay ? 0 : entry.tellsToday,
    nextCheckAt: nextQuarter(now).toISOString(),
    engine: { ...state, at: now.toISOString(), values: run.values, asleep, day },
  };
}

/**
 * What the physical state cannot be (a damaged or hand-edited file, or a clock that once jumped forward) is not
 * believed: a band or shape that F, A and M do not support is read again from them (with the same hysteresis, and
 * without a long-term note: the body did not change, the file did); a movement in the future would keep the Kin from
 * ever getting stiff, a sore window far ahead would hold for days, and a long-term change dated ahead would be told
 * for days. Mutates `engine`.
 */
function sanePhysical(engine, now) {
  const t = now.getTime();
  const p = engine.physical;
  if (p) {
    const trend = { ...p.trend };
    for (const k of ['shape', 'band']) if (trend[k] && Date.parse(trend[k].at) > t) trend[k] = null;
    engine.physical = {
      ...p,
      band: fitBandWithHysteresis(p.F, p.band),
      shape: resolveShapeWithHysteresis(p.A, p.M, p.shape),
      movedAt: p.movedAt && Date.parse(p.movedAt) <= t ? p.movedAt : now.toISOString(),
      trend,
    };
  }
  if (engine.soreFrom && (Date.parse(engine.soreFrom) > t + SORE_DELAY_H * 3600e3
    || Date.parse(engine.soreUntil) - Date.parse(engine.soreFrom) !== SORE_HOURS * 3600e3)) {
    engine.soreFrom = null;
    engine.soreUntil = null;
  }
  if (engine.lastExercise && Date.parse(engine.lastExercise.at) > t) engine.lastExercise = null;
}

/**
 * What the relationships record cannot be (a damaged file, or a clock that once jumped forward) is not believed: a
 * contact, a reading, a repair or a gain day in the future, a (re-)seed in the future, a shock or its cooldown longer
 * than they can be from now. Unknown is the safe side: an unbelieved contact becomes unknown (never cools), never a
 * contact now (never warms). Mutates `engine`.
 */
function saneRelationships(engine, now) {
  const t = now.getTime();
  const iso = now.toISOString();
  const future = (x) => Boolean(x) && Date.parse(x) > t;
  if (engine.painkillerUntil && Date.parse(engine.painkillerUntil) > t + PAINKILLER_HOURS * 3600e3) engine.painkillerUntil = null;
  const rel = engine.relationships;
  if (!rel) return;
  const targets = {};
  for (const id of Object.keys(rel.targets)) {
    const x = { ...rel.targets[id] };
    if (future(x.lastContactAt) || future(x.contactReadAt)) { x.lastContactAt = null; x.contactReadAt = null; }
    if (x.reading && future(x.reading.readAt)) x.reading = null;
    if (x.pending && (future(x.pending.at) || future(x.pending.readAt))) x.pending = null;
    if (x.reading && future(x.reading.chainFrom)) x.reading = null;
    if (x.goodReading && (future(x.goodReading.at) || future(x.goodReading.readAt))) x.goodReading = null;
    if (x.lastCool && future(x.lastCool.at)) x.lastCool = null;
    if (future(x.hashConflictAt)) x.hashConflictAt = null;
    if (future(x.seededAt)) x.seededAt = iso;
    if (future(x.seenAt)) x.seenAt = iso;
    if (x.gainDay && x.gainDay > dayKey(now, 'UTC') && daysBetween(dayKey(now, 'UTC'), x.gainDay) > 1) { x.gainDay = null; x.affectionGain = 0; x.trustGain = 0; }
    if (x.unresolvedHurt && future(x.unresolvedHurt.lastRepairAt)) x.unresolvedHurt = { ...x.unresolvedHurt, lastRepairAt: null };
    targets[id] = x;
  }
  let shock = rel.shock;
  if (shock && (Date.parse(shock.until) > t + SHOCK_HOURS * 3600e3 || Date.parse(shock.cooldownUntil) > t + SHOCK_COOLDOWN_DAYS * 864e5)) shock = null;
  engine.relationships = { targets, shock };
}

/**
 * The entry with its latest contact reading taken into the bond now (the run calls it right after the mood is read,
 * before the [relationships] note is decided, so a note is never sent when the person is back). Idempotent: the next
 * advance takes the same reading in again and changes nothing.
 * @param {Entry} entry @param {{ profile: Profile, tz: string, now: Date }} options @returns {Entry}
 */
export function withContact(entry, { profile, tz, now }) {
  const engine = entry.engine;
  if (!engine || !engine.relationships) return entry;
  const contact = saneContact(entry.contact, now);
  const relationships = absorbContact(engine.relationships, contact, { profile, tz });
  return { ...entry, engine: { ...engine, relationships }, relationship: relationshipEntry(relationships, profile, now, tz) };
}

/** The last contact reading, unless it is from the future or claims a message after the reading. */
function saneContact(c, now) {
  if (!c || !c.readAt || Date.parse(c.readAt) > now.getTime()) return null;
  if (c.lastAt && Date.parse(c.lastAt) > Date.parse(c.readAt)) return null;
  return c;
}

/**
 * The cycle as status.json keeps it for the screen and the notes: `pregnancy` is the body's truth for the person,
 * with `told` saying whether the Kin knows yet.
 */
function cycleEntry(v, profile) {
  const fx = v.fx === 'period_heavy' ? cycleEffects(v.fx, profile) : null;
  const cramps = fx && fx.cramps ? (profile.symptoms === 'intense' ? 2 : 1) : 0;
  return { phase: v.phase, day: v.day, length: v.length, late: v.late, flow: v.flow, cramps, pregnancy: v.pregnancy, postpartumWeek: v.postpartumWeek };
}

// ------------------------------------------------------------ the first activation

export { askedKeys };

const NEED_SOURCE_KEYS = {
  hunger: ['full_meal', 'food'],
  thirst: ['drink'],
  energy: ['sleep'],
  bladder: ['bathroom_h'],
  hygiene: ['hygiene'],
  fun: ['fun'],
  social: ['social'],
  solitude: ['social'],
  mental: ['mental'],
  desire: ['desire'],
};

/**
 * The first activation's record, from the JSON facts read so far.
 * @param {{ facts: Object<string, any>, at: Date, profile?: Profile, waiting?: string[] }} input
 * @returns {Bootstrap}
 */
export function bootstrapRecord({ facts, at, profile, waiting = [] }) {
  const known = startingValues(facts, at, profile);
  const ids = needIdsFor(profile || { libido: 'medium' });
  const answers = ids.map((need) => {
    const srcKeys = NEED_SOURCE_KEYS[need] || [need];
    const isRetrying = srcKeys.some((k) => waiting.includes(k));
    if (isRetrying) return { need, answer: '', start: null, retrying: true, asked: true };
    const a = known.answers[need];
    if (a) return { need, answer: a.answer, start: a.start, retrying: false, asked: true };
    return { need, answer: 'Couldn’t read the answer', start: NOT_READ_START, retrying: false, asked: true };
  });
  return {
    at: at.toISOString(),
    answers,
    waiting,
    facts,
    recent: known.recent,
    health: known.health,
    body: known.body,
  };
}

/** The JSON keys of the first activation still waiting to be asked again. */
export function waitingLines(entry) {
  const b = entry.bootstrap;
  if (!b) return [];
  if (Array.isArray(b.waiting) && b.waiting.length) return b.waiting;
  const out = [];
  for (const a of b.answers) {
    if (!a.retrying) continue;
    for (const k of (NEED_SOURCE_KEYS[a.need] || [a.need])) {
      if (out.indexOf(k) < 0) out.push(k);
    }
  }
  return out;
}

/**
 * Start tracking (the screen's Start tracking): the bootstrap answers, health and body state become the entry.
 * @param {Entry} entry  in the bootstrap phase
 * @param {{ profile: Profile, tz: string, now: Date, kinId?: string|null }} options
 * @returns {Entry}
 */
export function startTracking(entry, { profile, tz, now, kinId = null }) {
  const b = entry.bootstrap;
  const at = b && b.at && Date.parse(b.at) <= now.getTime() ? b.at : now.toISOString();
  const values = {};
  for (const id of needIdsFor(profile)) {
    const a = b ? b.answers.find((x) => x.need === id) : null;
    values[id] = a && a.start !== null ? a.start : id === 'desire' && !a ? DESIRE_START : START_VALUE;
  }
  const needs = {};
  for (const id of Object.keys(values)) {
    needs[id] = {
      value: values[id],
      rate: null,
      factors: [],
      next: null,
      told: null,
      updatesToday: 0,
      updatesMax: NEED_RULES[id].cap,
      lastChargedRank: 0,
      band: 'ok',
      recent: (b ? b.recent : [])
        .filter((r) => r.need === id)
        .sort((x, y) => Date.parse(y.at || '') - Date.parse(x.at || ''))
        .map(({ need, ...r }) => r)
        .slice(0, 5),
    };
  }
  const fresh = normalizeEntry({
    name: entry.name,
    phase: 'tracking',
    lastReadAt: entry.lastReadAt,
    health: b && b.health ? b.health : entry.health,
    mood: entry.mood,
    rev: entry.rev,
  });
  return advance({
    ...fresh,
    needs,
    engine: { ...emptyEngine(), ...(b ? b.body : {}), at, values, lastUserActivityAt: now.toISOString(), awaySince: null },
  }, { profile, tz, now, kinId });
}

/** Restores a frozen (paused or stopped) entry to active tracking at `now` without replaying frozen time. */
export function resumeFromPause(entry, { profile, tz, now }) {
  if (!entry || !entry.engine || !entry.engine.pausedAt) return entry;
  const nowIso = now.toISOString();
  const nowMs = now.getTime();
  const eng = entry.engine;
  const asleep = isAsleep(now, profile, tz);
  return {
    ...entry,
    runState: 'play',
    engine: {
      ...eng,
      at: nowIso,
      pausedAt: null,
      revokedAt: null,
      lastDispatchAt: null,
      awaySince: null,
      lastUserActivityAt: nowIso,
      asleep,
      sceneWakeAt: eng.sceneWakeAt && Date.parse(eng.sceneWakeAt) > nowMs ? eng.sceneWakeAt : null,
      sceneMainUntil: eng.sceneMainUntil && Date.parse(eng.sceneMainUntil) > nowMs ? eng.sceneMainUntil : null,
    },
  };
}
