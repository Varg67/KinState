// The cycle (spec C1): a persisted cycle state advanced once a day at the rollover, not a fixed modulo of the profile's
// last period. Each cycle draws its own length (cycleLength ± 1–2 days, none on the pill) and whether it is a viable
// cycle (stage 1 of conception), deterministic per Kin and per the cycle's first day; a strong illness, a severe food
// deficit or exhaustion before ovulation delays it by up to 3 days. Pregnancy (only with `pregnancyEnabled`) comes only
// from an intimacy event with protection info (stage 2: sperm timing × contraception), is never told at conception,
// pauses the cycle, and runs 280 days from the effective last period, then 42 days of postpartum.
// Calibrated in docs/specs-and-audits/audit/agent3/test_subsystems.mjs (testSubsystem1CycleAndPregnancy).
// The profile's `lastPeriod` and `cycleLength` are only the seed: the evolving state lives in status.json (the run's
// file); editing either in the profile re-seeds it. Pure: no Node.
import { dailyRng } from './rng.js';
import { daysBetween, minutesOfDay } from './time.js';
import { addDays } from './health.js';

/** The day's fluctuation of a new cycle: [roll below, days]. 10 % −2, 25 % −1, 30 % 0, 25 % +1, 10 % +2. */
export const FLUCTUATION = [[0.10, -2], [0.35, -1], [0.65, 0], [0.90, 1], [1, 2]];
export const FERTILITY_MULT = { lower: 0.5, usual: 1.0, higher: 1.35 };
/** Stage 1: the chance a cycle is viable is 0.30 × fertility × age, kept between 0.01 and 0.55. */
export const BASE_VIABLE = 0.30;
export const VIABLE_RANGE = [0.01, 0.55];
/** Stage 2: the chance of an act on (day − ovulation day). */
export const SPERM_TIMING = { '-4': 0.15, '-3': 0.35, '-2': 0.65, '-1': 0.75, 0: 0.60, 1: 0.20, 2: 0.05 };
export const CONTRA_MULT = { none_unprotected: 1.0, none_protected: 0.02, pill: 0.003, pill_missed: 0.15, iud: 0.0008 };
/** Stress delay before ovulation: +1 a day of strong illness or severe deficit, +0.5 of exhaustion; at most 3. */
export const STRESS = { severe: 1.0, mild: 0.5 };
export const STRESS_MAX = 3;
export const LUTEAL_DAYS = 14;
export const GESTATION_DAYS = 280;
export const POSTPARTUM_DAYS = 42;
/** The pregnancy is told without a test once the period is this many days late. */
export const TOLD_AFTER_LATE_DAYS = 21;
/** Untold, from this gestational day the late note mentions queasiness and tiredness (and they weigh, at half). */
export const EARLY_SIGNS_GA_DAY = 35;
/** Last gestational day of the first and of the second trimester. */
export const TRIMESTER_ENDS = [90, 188];
/** From the early signs to the end of the first trimester, a morning (05:00–11:00) with nausea on this share of days. */
export const NAUSEA_P = 0.5;
const NAUSEA_FROM_MIN = 5 * 60;
const NAUSEA_TO_MIN = 11 * 60;
/** A seed this many cycles behind is caught up with plain lengths (no more draws): about 30 years. */
const MAX_CATCH_UP = 400;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function ageFertilityMult(age) {
  if (age < 30) return 1.1;
  if (age < 35) return 1.0;
  if (age < 38) return 0.75;
  if (age <= 40) return 0.5;
  if (age <= 44) return 0.2;
  return 0.03;
}

export function rollFluctuation(roll, pill) {
  if (pill) return 0;
  return FLUCTUATION.find(([upTo]) => roll < upTo)[1];
}

/** Stage 1: how likely one cycle is to be viable for this profile. */
export function viableChance(profile) {
  const f = own(FERTILITY_MULT, profile.fertility) ? FERTILITY_MULT[profile.fertility] : 1;
  return clamp(BASE_VIABLE * f * ageFertilityMult(Number.isFinite(profile.age) ? profile.age : 28), VIABLE_RANGE[0], VIABLE_RANGE[1]);
}

/**
 * The draws of the cycle that starts on `startDay`, always both and in this order: `${kinId}:${startDay}:cycle`.
 * Keyed by the cycle's first day, so a cycle caught up later draws what it would have drawn on its day.
 */
export function cycleRolls(kinId, startDay) {
  const r = dailyRng(kinId, startDay, 'cycle');
  return { fluct: r(), viable: r() };
}
/** The day's draws that do not depend on the cycle: the first trimester's morning nausea. */
export function cycleDayRolls(kinId, day) {
  const r = dailyRng(kinId, day, 'cycle-day');
  return { nausea: r() };
}
/** One roll per Kin and day for conception: a second act the same day adds no new chance. */
export function conceptionRoll(kinId, day) {
  return dailyRng(kinId, day, 'cycle-conception')();
}

/** What a change of re-seeds the cycle: the profile's last period and length. */
export const seedOf = (profile) => `${profile.lastPeriod}|${profile.cycleLength}`;
const onPill = (profile) => profile.contraception === 'pill';

/**
 * The persisted cycle state (engine.cycle in status.json).
 * @typedef {{ seed: string, start: string, fluct: number, stress: number, fertileFrom: number|null, viable: boolean,
 *   lastDay: string|null, nauseaDay: string|null,
 *   pregnancy: { conceivedOn: string, lmp: string, expected: number|null, told: boolean, toldBy: 'test'|'late'|null,
 *     toldOn: string|null }|null,
 *   laborDay: string|null, postpartumUntil: string|null }} CycleState
 */

/** A new cycle starting on `start`, with its draws (or none: no Kin, no draws, plain length). @returns {CycleState} */
function newCycle(base, profile, kinId, start) {
  const r = kinId ? cycleRolls(kinId, start) : null;
  return {
    ...base,
    start,
    fluct: r ? rollFluctuation(r.fluct, onPill(profile)) : 0,
    stress: 0,
    fertileFrom: null,
    viable: r ? r.viable < viableChance(profile) : false,
  };
}

/** A fresh state from the profile's seed. @returns {CycleState} */
export function seedCycle(profile, kinId, start = profile.lastPeriod) {
  return newCycle({ seed: seedOf(profile), lastDay: null, nauseaDay: null, pregnancy: null, laborDay: null, postpartumUntil: null }, profile, kinId, start);
}

/** This cycle's numbers: its length on the calendar, the ovulation day, and the stretch the stress added. */
export function cycleNumbers(cs, profile) {
  const pill = onPill(profile);
  const baseLen = clamp(profile.cycleLength + (pill ? 0 : cs.fluct), 21, 40);
  const ovDay = baseLen - LUTEAL_DAYS + (pill ? 0 : Math.round(cs.stress));
  return { baseLen, ovDay, length: ovDay + LUTEAL_DAYS };
}

/** Rolls the state forward to the cycle holding `day` (never while pregnant or postpartum). */
function rollTo(cs, profile, kinId, day) {
  let c = cs;
  for (let i = 0; i < MAX_CATCH_UP; i += 1) {
    if (c.pregnancy || c.postpartumUntil) return c;
    const len = cycleNumbers(c, profile).length;
    if (daysBetween(c.start, day) < len) return c;
    c = newCycle(c, profile, kinId, addDays(c.start, len));
  }
  // Very far behind: the rest in plain cycles of the profile's length.
  const len = profile.cycleLength;
  const skip = Math.floor(daysBetween(c.start, day) / len) * len;
  return newCycle(c, profile, null, addDays(c.start, skip));
}

/** Whether a pregnancy or a postpartum is under way: it outlives the profile's seed and the cycle toggle. */
export const isHeld = (cs) => Boolean(cs && (cs.pregnancy || cs.postpartumUntil));

/** The state to read for this profile: its own; or, while a pregnancy or postpartum is under way, the same. */
const stateFor = (cs, profile) => (cs && (cs.seed === seedOf(profile) || isHeld(cs)) ? cs : null);

/**
 * The pregnancy's own timeline on `day`, whatever the profile's cycle toggle or seed: labor at 280 days, then the
 * postpartum; told once the period is 21 days late (against the length expected when it began).
 */
function advanceHeld(c, profile, day) {
  if (!c.pregnancy) return c;
  const ga = daysBetween(c.pregnancy.lmp, day);
  if (ga >= GESTATION_DAYS) {
    const laborDay = addDays(c.pregnancy.lmp, GESTATION_DAYS);
    return { ...c, pregnancy: null, laborDay, postpartumUntil: addDays(laborDay, POSTPARTUM_DAYS) };
  }
  if (!c.pregnancy.told && lateDays(c, profile, day) >= TOLD_AFTER_LATE_DAYS) {
    return { ...c, pregnancy: { ...c.pregnancy, told: true, toldBy: 'late', toldOn: day } };
  }
  return c;
}

/**
 * Seeding, the explicit "pregnancy off" (only on a step that `seen`s the profile now: the run's own day), the end of
 * postpartum, labor and "told after 21 days late": the state on `day` before it is rolled into the cycle holding the
 * day. Draws are keyed by each cycle's first day, so this is the same however often it runs. Nothing about
 * `lastDay`, the stress delay or the day's own draws.
 */
function settle(cs, profile, kinId, day, seen = false) {
  let c = stateFor(cs, profile) || seedCycle(profile, kinId);
  // A seed changed while a pregnancy or postpartum is under way: only the seed follows; nothing is ended by it.
  if (c.seed !== seedOf(profile)) c = { ...c, seed: seedOf(profile) };
  // Only turning pregnancy off ends one (or a postpartum), and only from the day a run sees it: a new cycle starts
  // that day. The days a run replays before it (a gap) are not when the change was made.
  if (seen && !profile.pregnancyEnabled && isHeld(c)) c = newCycle({ ...c, pregnancy: null, laborDay: null, postpartumUntil: null }, profile, kinId, day);
  c = advanceHeld(c, profile, day);
  // Postpartum over: a fresh cycle from its last day.
  if (c.postpartumUntil && daysBetween(c.postpartumUntil, day) >= 0) {
    c = newCycle({ ...c, laborDay: null, postpartumUntil: null }, profile, kinId, c.postpartumUntil);
  }
  return c;
}

/**
 * The state brought to `day`: seeded (or re-seeded when the profile's last period or length changed), rolled into
 * the cycle holding the day, a pregnancy told after 21 days late, labor at 280 days, postpartum's end. With
 * `stressors` (the daily rollover: they describe the day that ended), and only once per day going forward, the stress
 * delay of the cycle holding the day that ended, before its ovulation. Without a `kinId` nothing is drawn (cycles keep
 * their plain length, none is viable).
 * Null when the cycle is off or has no last period, unless a pregnancy or postpartum is under way (and pregnancy is
 * still on): its dates still move on (labor, postpartum), silently (no notes, no effects) until the cycle is back.
 * `seen`: this step is the run's own day (the tracker), when the profile is read now; only such a step ends a
 * pregnancy turned off. The rollovers a run replays are not.
 * @param {CycleState|null} cs
 * @param {{ profile: import('./state.js').Profile, kinId?: string|null, day: string,
 *   stressors?: { severe: boolean, mild: boolean }|null, seen?: boolean }} input
 * @returns {CycleState|null}
 */
export function stepCycle(cs, { profile, kinId = null, day, stressors = null, seen = false }) {
  if (!profile.cycle || !profile.lastPeriod) {
    if (!isHeld(cs) || (seen && !profile.pregnancyEnabled)) return null;
    const c = advanceHeld(cs, profile, day);
    // A postpartum over with the cycle off: nothing is held any more (the cycle starts fresh when it is back).
    if (c.postpartumUntil && daysBetween(c.postpartumUntil, day) >= 0) return null;
    return c;
  }
  let c = settle(cs, profile, kinId, day, seen);
  if (daysBetween(c.start, day) < 0) return c; // a last period set in the future: nothing yet
  const forward = !c.lastDay || day > c.lastDay;
  if (forward && stressors && !c.pregnancy && !c.postpartumUntil && !onPill(profile)) {
    const prev = addDays(day, -1);
    const delta = stressors.severe ? STRESS.severe : stressors.mild ? STRESS.mild : 0;
    if (delta && daysBetween(c.start, prev) >= 0) {
      c = rollTo(c, profile, kinId, prev);
      if (daysBetween(c.start, prev) + 1 < cycleNumbers(c, profile).ovDay) c = { ...c, stress: clamp(c.stress + delta, 0, STRESS_MAX) };
    }
  }
  c = rollTo(c, profile, kinId, day);
  if (forward && kinId) {
    // The day's own draw, taken whatever the state.
    const nausea = cycleDayRolls(kinId, day).nausea < NAUSEA_P;
    const ga = c.pregnancy ? daysBetween(c.pregnancy.lmp, day) : -1;
    if (nausea && ga >= EARLY_SIGNS_GA_DAY && ga <= TRIMESTER_ENDS[0]) c = { ...c, nauseaDay: day };
  }
  // The fertile window, once begun, stays begun: a later stress delay stretches it instead of breaking it.
  const v = cycleView(c, profile, day);
  if (v && v.phase === 'fertile' && c.fertileFrom == null) c = { ...c, fertileFrom: v.day };
  if (forward) c = { ...c, lastDay: day };
  return c;
}

/** The cycle's position on `day` for a scene, read only: never moves `lastDay` or takes the day's draws. */
function positionOn(cs, profile, kinId, day) {
  if (!profile.cycle || !profile.lastPeriod) return null;
  // (never `seen`: a scene does not end a pregnancy turned off; the run's own step does)
  const c = settle(cs, profile, kinId, day);
  if (daysBetween(c.start, day) < 0) return null;
  return rollTo(c, profile, kinId, day);
}

/**
 * A stored state that does not fit `today` (a damaged file, or a clock that once jumped forward) is not believed: a
 * last day more than a day ahead is forgotten (or the day turns would never run again), a cycle rolled past tomorrow
 * re-seeds, and dates of a pregnancy or a birth ahead of today are dropped.
 */
export function saneCycle(cs, profile, today) {
  if (!cs) return null;
  const ahead = (d, n = 1) => Boolean(d) && daysBetween(today, d) > n;
  if (ahead(cs.start) && cs.start !== profile.lastPeriod) return null;
  let c = cs;
  if (ahead(c.lastDay)) c = { ...c, lastDay: null };
  if (c.pregnancy && ahead(c.pregnancy.lmp, 0)) c = { ...c, pregnancy: null };
  if (ahead(c.laborDay, 0) || ahead(c.postpartumUntil, POSTPARTUM_DAYS)) c = { ...c, laborDay: null, postpartumUntil: null };
  return c;
}

/** Days past the expected period (the profile's cycle length), counted from this cycle's first day. */
function lateDays(c, profile, day) {
  return Math.max(0, daysBetween(c.start, day) + 1 - expectedLength(c, profile));
}

/** The length the period is expected by: while pregnant, the one when it began (an edit later does not move it). */
const expectedLength = (c, profile) => (c.pregnancy && c.pregnancy.expected ? c.pregnancy.expected : profile.cycleLength);

/**
 * The cycle on `day`, from the state as it is (pure; nothing drawn or saved). A day past this cycle's end (a look
 * ahead, or a run without a Kin) is read in the next cycles at their plain length. Without a state (or one of another
 * seed), the profile's seed at plain lengths.
 *   phase: what the Kin's note and the screen go by: period | fertile | pms | none | late | pregnant | labor | postpartum
 *   fx:    what weighs on the needs: period_heavy | period_light | fertile | pms | early_pregnancy | t1 | t2 | t3 |
 *          postpartum | null
 * @param {CycleState|null} cs
 * @returns {{ phase: string, fx: string|null, day: number, length: number, late: number, flow: 'heavy'|'light'|null,
 *   nausea: boolean, pregnancy: { week: number, trimester: number, told: boolean }|null, postpartumWeek: number|null }|null}
 */
export function cycleView(cs, profile, day) {
  if (!profile.cycle || !profile.lastPeriod) return null;
  let c = stateFor(cs, profile) || seedCycle(profile, null);
  const base = { day: 1, length: profile.cycleLength, late: 0, flow: null, nausea: false, pregnancy: null, postpartumWeek: null };
  // Pregnancy turned off but not yet seen by a run: read as it is held (the run's step ends it on its own day).
  if (daysBetween(c.start, day) < 0) return null;
  // Labor and postpartum (a pregnancy past its term in a look ahead reads as labor on its day).
  const laborDay = c.laborDay || (c.pregnancy && daysBetween(c.pregnancy.lmp, day) >= GESTATION_DAYS ? addDays(c.pregnancy.lmp, GESTATION_DAYS) : null);
  if (laborDay && daysBetween(addDays(laborDay, POSTPARTUM_DAYS), day) < 0) {
    const since = daysBetween(laborDay, day);
    if (since === 0) return { ...base, phase: 'labor', fx: null };
    return { ...base, phase: 'postpartum', fx: 'postpartum', postpartumWeek: Math.floor((since - 1) / 7) + 1 };
  }
  if (laborDay) c = newCycle({ ...c, pregnancy: null, laborDay: null, postpartumUntil: null }, profile, null, addDays(laborDay, POSTPARTUM_DAYS));
  if (c.pregnancy) {
    // Against the cycle as it was expected when it began: a length edited later moves neither "late" nor the 21 days.
    const pp = { ...profile, cycleLength: expectedLength(c, profile) };
    const cycleDay = daysBetween(c.start, day) + 1;
    const late = Math.max(0, cycleDay - pp.cycleLength);
    const ga = daysBetween(c.pregnancy.lmp, day);
    const told = c.pregnancy.told || late >= TOLD_AFTER_LATE_DAYS;
    const trimester = ga <= TRIMESTER_ENDS[0] ? 1 : ga <= TRIMESTER_ENDS[1] ? 2 : 3;
    const pregnancy = { week: Math.floor(ga / 7), trimester, told };
    const nausea = c.nauseaDay === day;
    if (told) return { ...base, length: pp.cycleLength, phase: 'pregnant', fx: `t${trimester}`, day: cycleDay, late, nausea, pregnancy };
    // Untold: exactly what this cycle would show without it (the fertile days go on, PMS, a late period), with the
    // truth attached for the screen only. From the early signs (day 35) on, once late, they weigh.
    const plain = inCycle(c, pp, cycleDay, { ...base, length: pp.cycleLength });
    if (late > 0 && ga >= EARLY_SIGNS_GA_DAY) return { ...plain, fx: 'early_pregnancy', nausea, pregnancy };
    return { ...plain, pregnancy };
  }
  c = rollTo(c, profile, null, day);
  return inCycle(c, profile, daysBetween(c.start, day) + 1, base);
}

/** Day `d` of the cycle `c`, as a cycle without a pregnancy shows it (a day past its end reads as a late period). */
function inCycle(c, profile, d, base) {
  const { ovDay, length } = cycleNumbers(c, profile);
  const late = Math.max(0, d - profile.cycleLength);
  const fertileStart = c.fertileFrom != null ? c.fertileFrom : Math.max(6, ovDay - 4);
  if (d <= 2) return { ...base, phase: 'period', fx: 'period_heavy', day: d, flow: 'heavy' };
  if (d <= 5) return { ...base, phase: 'period', fx: 'period_light', day: d, flow: 'light' };
  if (!onPill(profile) && d >= fertileStart && d <= ovDay + 2) return { ...base, phase: 'fertile', fx: 'fertile', day: d };
  const pms = d > length - 5;
  if (late > 0) return { ...base, phase: 'late', fx: pms ? 'pms' : null, day: d, late };
  return { ...base, phase: pms ? 'pms' : 'none', fx: pms ? 'pms' : null, day: d };
}

/**
 * Stage 2 of conception, for an intimacy act on `day` with protection info (read from a scene in Phase 4). Only with
 * the cycle and `pregnancyEnabled` on, not already pregnant or postpartum, in a viable cycle, within ovulation −4..+2.
 * The pill fails only when the scene says a pill was missed (`pillMissed`); nothing draws a missed pill by itself.
 * Nothing is told: the first sign is the late period.
 * @param {CycleState|null} cs
 * @param {import('./state.js').Profile} profile
 * @param {string} day the person's calendar day of the act
 * @param {{ kinId: string, protected: boolean, pillMissed?: boolean }} act
 * @returns {CycleState|null}
 */
export function recordIntimacy(cs, profile, day, { kinId, protected: isProtected, pillMissed = false }) {
  if (!kinId || !profile.cycle || !profile.pregnancyEnabled) return cs;
  // Read only: the day's rollover still runs forward afterwards (its stress delay and its draws are not lost), and
  // the same state comes back when nothing happened.
  const c = positionOn(cs, profile, kinId, day);
  if (!c || c.pregnancy || c.postpartumUntil || !c.viable) return cs;
  const { ovDay } = cycleNumbers(c, profile);
  const rel = String(daysBetween(c.start, day) + 1 - ovDay);
  const timing = own(SPERM_TIMING, rel) ? SPERM_TIMING[rel] : 0;
  if (timing <= 0) return cs;
  const key = profile.contraception === 'iud' ? 'iud'
    : profile.contraception === 'pill' ? (pillMissed ? 'pill_missed' : 'pill')
      : isProtected ? 'none_protected' : 'none_unprotected';
  if (conceptionRoll(kinId, day) >= timing * CONTRA_MULT[key]) return cs;
  const ovDate = addDays(c.start, ovDay - 1);
  return { ...c, pregnancy: { conceivedOn: ovDate, lmp: addDays(ovDate, -13), expected: profile.cycleLength, told: false, toldBy: null, toldOn: null } };
}

/** A pregnancy test or a medical exam in a scene (Phase 4): a pregnancy, if there is one, is now told. */
export function recordPregnancyTest(cs, profile, day, { kinId = null } = {}) {
  const c = positionOn(cs, profile, kinId, day);
  if (!c || !c.pregnancy || c.pregnancy.told) return cs;
  return { ...c, pregnancy: { ...c.pregnancy, told: true, toldBy: 'test', toldOn: day } };
}

// ------------------------------------------------------------ what the cycle weighs on the needs

/** The base effect of each `fx`: multipliers on the drop rates, Mental's body factor, the sleep quality. */
export const CYCLE_FX = {
  period_heavy: { label: 'Period (heavy days)', mult: { energy: 1.25, hygiene: 1.35 }, sleep: 0.9, cramps: { mild: 0, moderate: 0.15, intense: 0.30 }, libido: true, symptom: true },
  period_light: { label: 'Period (light days)', mult: { energy: 1.10, hygiene: 1.15 }, libido: true, symptom: true },
  fertile: { label: 'Fertile window', mult: { desire: 1.4 } },
  pms: { label: 'PMS', mult: { hunger: 1.2 }, mental: { mild: 0.10, moderate: 0.10, intense: 0.20 }, symptom: true },
  early_pregnancy: { label: 'Early pregnancy', mult: { energy: 1.15, bladder: 1.125 }, nausea: 0.85 },
  t1: { label: 'Pregnancy (1st trimester)', mult: { energy: 1.3, bladder: 1.25 }, nausea: 0.7 },
  t2: { label: 'Pregnancy (2nd trimester)', mult: { energy: 1.1, hunger: 1.15 } },
  t3: { label: 'Pregnancy (3rd trimester)', mult: { energy: 1.35, bladder: 1.5 }, sleep: 0.85 },
  postpartum: { label: 'Postpartum', mult: { energy: 1.2, desire: 0.5 }, sleep: 0.9 },
};
/** How the libido reacts on period days. */
export const PERIOD_LIBIDO = { drops: 0.7, neutral: 1.0, rises: 1.2 };
/** The pill halves the symptoms (the multipliers' distance from 1, cramps and PMS's Mental weight). */
export const PILL_SYMPTOMS = 0.5;
/** An old moment's phase still reads: 'period' is the heavy days. */
const FX_ALIAS = { period: 'period_heavy' };

/**
 * What the cycle weighs now, for `fx` and the profile: { label, mult: {need: ×}, mental, sleep, nausea } or null.
 * `nausea` is the Hunger multiplier this morning (null when not a nausea morning).
 */
export function cycleEffects(fx, profile, { nausea = false, at = null, tz = 'UTC' } = {}) {
  const key = typeof fx === 'string' && own(FX_ALIAS, fx) ? FX_ALIAS[fx] : fx;
  if (typeof key !== 'string' || !own(CYCLE_FX, key)) return null;
  const e = CYCLE_FX[key];
  const k = e.symptom && onPill(profile) ? PILL_SYMPTOMS : 1;
  const soften = (m) => 1 + (m - 1) * k;
  const mult = {};
  for (const [id, m] of Object.entries(e.mult)) mult[id] = soften(m);
  if (e.libido) {
    const l = own(PERIOD_LIBIDO, profile.periodLibido) ? PERIOD_LIBIDO[profile.periodLibido] : PERIOD_LIBIDO.drops;
    if (l !== 1) mult.desire = l;
  }
  const level = own({ mild: 1, moderate: 1, intense: 1 }, profile.symptoms) ? profile.symptoms : 'moderate';
  const mental = ((e.cramps ? e.cramps[level] : 0) + (e.mental ? e.mental[level] : 0)) * k;
  let morning = null;
  if (e.nausea && nausea && at) {
    const m = minutesOfDay(at, tz);
    if (m >= NAUSEA_FROM_MIN && m < NAUSEA_TO_MIN) morning = e.nausea;
  }
  const crampsMental = (e.cramps ? e.cramps[level] : 0) * k;
  return { label: e.label, mult, mental, crampsMental, sleep: e.sleep ? soften(e.sleep) : 1, nausea: morning, cramps: Boolean(e.cramps && e.cramps[level] > 0) };
}

/**
 * The stressors of the day that ended, read at the rollover: a strong illness (the flu, or a cold or stomach bug at
 * its peak, carried into midnight or drawn now), a severe food deficit (with meals recorded), or exhaustion (main
 * sleep under 5 h last night, or overtraining in the last 72 h).
 */
export function cycleStressors({ healthBefore, healthAfter, balance, intake, state = {}, flags = {} }) {
  const strong = (h) => Boolean(h && (h.condition === 'flu' || ((h.condition === 'cold' || h.condition === 'stomach') && h.stage === 'peak')));
  const severe = strong(healthBefore) || strong(healthAfter) || (balance === 'strong_deficit' && intake > 0);
  const mild = (state.lastNightSleepHours != null && state.lastNightSleepHours < 5) || Boolean(flags.overtraining);
  return { severe, mild };
}
