// One engine for the ten needs: each need computes its deterministic hourly rate from the profile, body state, health,
// cycle and sleep, and time passes in 5-minute steps so sleep/wake boundaries, midnight rollovers, alcohol clearance,
// caffeine loan crashes, interaction holdovers and exhaustion pass-outs are caught accurately. Pure: no Node.
import { NEEDS, CONDITIONS, bandOf, factOf, uiVal, alcoholStateOf, isCondition } from './needs.js';
import { zonedParts, minutesOfDay, clockMinutes, dayKey, daysBetween, startOfDay } from './time.js';
import { oneLine } from './state.js';
import { INFECTIONS, addDays, dailyHealth, healthRolls, lifestyleFlags, recoverySpeed, advanceHealth, immuneUntilAfter, headacheTriggers, maybeHeadache, maybeAllergy } from './health.js';
import { stepCycle, cycleView, cycleEffects, cycleStressors, recordIntimacy, recordPregnancyTest } from './cycle.js';
import { fitnessMult, daySession, dailyPhysical, addDayExercise, soreWindow, bodyHeld, lastMovedMs, WORKOUT_BURN } from './physical.js';
import { stepRelationshipsDay, shockActive, closeBondPresent, SHOCK, BOND_COMFORT } from './relationships.js';

/** @import { Profile, Engine } from './state.js' */

export const STEP_MIN = 5;
/** How long the first activation's "awake" holds inside the profile's sleep window before the schedule wins. */
const AWAKE_OVERRIDE_MS = 2 * 3600e3;
const STEP_MS = STEP_MIN * 60000;
/** A longer gap than this (the app was off) is counted as this long: every need has long reached 0 by then. */
export const MAX_GAP_H = 14 * 24;
/** How far ahead the next band change is looked for. */
export const LOOKAHEAD_H = 48;

/**
 * Each need: `rate` is the base loss per hour awake; `floor` and `ceiling` clamp the awake rate BEFORE multiplying by
 * `asleep` (Fix G3). `cap` is the daily alert cap in notes.js.
 */
export const NEED_RULES = {
  hunger: { rate: 10, floor: 5, ceiling: 16, asleep: 0.5, cap: 12 },
  thirst: { rate: 7, floor: 4, ceiling: 14, asleep: 0.33, cap: 15 },
  energy: { rate: 5, floor: 3, ceiling: 11, sleepGain: 10, cap: 8 },
  bladder: { rate: 12, floor: 8, ceiling: 22, asleep: 0.3, cap: 6 },
  hygiene: { rate: 3, floor: 1.5, ceiling: 6, asleep: 0.5, cap: 4 },
  fun: { rate: 4, floor: 2, ceiling: 8, asleep: 0, cap: 4 },
  social: { rate: 4, floor: 1.5, ceiling: 7, asleep: 0, cap: 6 },
  solitude: { rate: 8, floor: 2, ceiling: 20, awakeGain: 12, sleepGain: 10, cap: 4 },
  mental: { rate: 3.5, floor: 1.5, ceiling: 14, sleepGain: 10, cap: 4 },
  desire: { rate: 3, floor: 0.3, ceiling: 8, asleep: 0, cap: 4 },
};

/** Desire's rate comes from the profile's libido; none turns Desire off (it is not tracked at all). */
export const LIBIDO_RATES = { none: 0, low: 1.5, medium: 3, high: 5 };

/** Complete 4 × 3 standard-drinks table (zero missing cells). */
export const STANDARD_DRINKS = {
  light: { sip: 0.2, glass: 0.8, bottle: 1.5, large: 3.0 },
  medium: { sip: 0.25, glass: 1.2, bottle: 4.0, large: 6.0 },
  strong: { sip: 0.4, glass: 1.5, bottle: 4.5, large: 6.0 },
};

export const DRINK_VOLUMES = { sip: 10, glass: 30, bottle: 60, large: 100 };
export const DRINK_BLADDER = { sip: 3, glass: 10, bottle: 20, large: 35 };
export const CAFFEINE_BASE = { sip: 5, glass: 10, bottle: 15, large: 15 };
export const CAFFEINE_DOSE_EQUIV = { sip: 0.5, glass: 1.0, bottle: 1.5, large: 1.5 };
export const MEAL_REFILL = { snack: 20, light: 40, normal: 60, heavy: 80 };
export const MEAL_INTAKE_PTS = { snack: 1, light: 2, normal: 3, heavy: 4.5 };
export const SESSION_POINTS = { short: 10, medium: 20, long: 40 };

/** The profile's drinking habit: someone who keeps a bottle nearby gets thirsty slower than someone who forgets. */
export const HYDRATION_MULT = { hydrated: 0.85, normal: 1.0, 'forgets-to-drink': 1.2 };
export const APPETITE_MULT = { light: 0.8, normal: 1.0, 'big-eater': 1.25 };
export const ALCOHOL_TOLERANCE_MULT = { 'doesnt-drink': 1.0, lightweight: 1.3, average: 1.0, 'high-tolerance': 0.75 };
const SLEEP_TRAIT_MULT = { 'light-sleeper': 0.85, normal: 1.0, 'deep-sleeper': 1.1 };
const NEATNESS_MULT = { relaxed: 0.8, normal: 1.0, neat: 1.2 };
const BOREDOM_MULT = { easygoing: 0.8, normal: 1.0, restless: 1.25 };
const PERSONALITY_SOCIAL = { introvert: 0.6, neutral: 1.0, extrovert: 1.3 };
const PERSONALITY_SOLITUDE = { introvert: 1.5, neutral: 1.0, extrovert: 0.5 };
const MODE_SOLITUDE = { text: 0.4, call: 1.0, in_person: 1.0, group: 1.6 };
const MODE_SOCIAL = { text: 0.7, call: 1.0, in_person: 1.0, group: 1.0 };
const TONE_SOCIAL = { warm: 1.2, casual: 0.7, tense: 0.2 };
const WORK_LOAD_MULT = { light: 1.1, moderate: 1.4, heavy: 1.7 };
const RESILIENCE_MULT = { sensitive: 1.2, normal: 1.0, resilient: 0.8 };
const MEAL_PROF_MULT = { sugary: 1.2, balanced: 1.0, rich: 0.9 };

/** The needs a Kin has: all ten, or nine when its libido is none. */
export function needIdsFor(profile) {
  return NEEDS.map((n) => n.id).filter((id) => id !== 'desire' || LIBIDO_RATES[profile.libido] > 0);
}

// ------------------------------------------------------------ health, cycle and helpers

const HEALTH_EFFECTS = {
  cold: { energy: 1.3 },
  flu: { energy: 1.6, hunger: 0.6, thirst: 1.2, hygiene: 1.25, fun: 1.3 },
  stomach: { thirst: 1.5, bladder: 1.5 },
  allergy: { energy: 1.2 },
  headache: { energy: 1.15 },
};
const HEALTH_MENTAL_DELTA = { flu: 0.40, headache: 0.35, cold: 0.15, stomach: 0.20, allergy: 0.10 };
const STAGE_STRENGTH = { start: 0.5, peak: 1, recovery: 0.5 };
const SICK_DESIRE = 0.3;
const SICK_SOCIAL = 0.5;

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const timesText = (m) => `× ${round(m)}`;
const rateText = (n) => `${round(n, 1)} / h`;
const stageStrength = (stage) => (Object.prototype.hasOwnProperty.call(STAGE_STRENGTH, stage) ? STAGE_STRENGTH[stage] : 1);
const strength = (mult, stage) => 1 + (mult - 1) * stageStrength(stage);

const activeUntil = (iso, atMs) => Boolean(iso && atMs < Date.parse(iso));

/** Hangover is active only when hungoverUntil is in the future AND alcoholUnits has cleared below 0.8u. */
export function isHungover(state, atMs) {
  if (!state || !state.hungoverUntil) return false;
  return (state.alcoholUnits || 0) < 0.8 && atMs < Date.parse(state.hungoverUntil);
}

export function isProlongedHunger(values, state, atMs) {
  if (!values || values.hunger === undefined) return false;
  const v = uiVal(values.hunger);
  if (v < 15) return true;
  return v < 30 && Boolean(state && state.starvingSince) && atMs - Date.parse(state.starvingSince) >= 3600e3;
}

export function isProlongedThirst(values, state, atMs) {
  if (!values || values.thirst === undefined) return false;
  const v = uiVal(values.thirst);
  if (v < 15) return true;
  return v < 30 && Boolean(state && state.dehydratedSince) && atMs - Date.parse(state.dehydratedSince) >= 3600e3;
}

/**
 * Interaction phase from lastChatActivityAt:
 *  - 'active': silenceMin <= 15m (text) or <= 30m (call / in_person / group)
 *  - 'holdover': silenceMin in (activeLimit, 45m] -> Solitude 0/h
 *  - 'alone': no recent chat or silenceMin > 45m -> Solitude +12/h, Social decays
 */
export function interactionPhase(state, atMs) {
  if (!state || !state.lastChatActivityAt || !state.socialMode || state.socialMode === 'none') return 'alone';
  const silenceMin = (atMs - Date.parse(state.lastChatActivityAt)) / 60000;
  if (silenceMin < 0) return 'alone';
  const activeLimit = state.socialMode === 'text' ? 15 : 30;
  if (silenceMin <= activeLimit) return 'active';
  if (silenceMin <= 45) return 'holdover';
  return 'alone';
}

function desireAgeMult(age) {
  if (age === undefined || age === null) return 1.15;
  if (age < 30) return 1.15;
  if (age < 40) return 1.0;
  if (age < 50) return 0.9;
  if (age < 60) return 0.75;
  return 0.6;
}

function energyAgeMult(age) {
  if (!age) return 1.0;
  if (age >= 60) return 1.1;
  if (age >= 50) return 1.05;
  return 1.0;
}

/**
 * Unified bodily strain factor for Mental: the discomforts add up, then a smooth curve toward 1.9 (0.4 gives 1.32,
 * 0.8 gives 1.53, 1.5 gives 1.73), so a fourth discomfort still weighs instead of hitting a flat cap.
 */
export function mentalBodyFactor(m, atMs) {
  const s = m.state || {};
  const val = (k) => (m.values && m.values[k] !== undefined ? uiVal(m.values[k]) : 70);
  let sum = 0;
  if (val('bladder') < 15) sum += 0.40;
  if (isHungover(s, atMs)) sum += 0.40;
  const eased = painkillerActive(s, atMs);
  if (m.health && isCondition(m.health.condition) && HEALTH_MENTAL_DELTA[m.health.condition]) {
    const ease = eased && PAINKILLER_EASES.indexOf(m.health.condition) >= 0 ? PAINKILLER_MULT : 1;
    sum += HEALTH_MENTAL_DELTA[m.health.condition] * stageStrength(m.health.stage) * ease;
  }
  if (val('energy') < 30) sum += 0.30;
  if ((s.alcoholUnits || 0) >= 2.0) sum += 0.30;
  if (isProlongedHunger(m.values, s, atMs)) sum += 0.25;
  if (isProlongedThirst(m.values, s, atMs)) sum += 0.25;
  if (val('solitude') < 15) sum += 0.25;
  if (val('fun') < 15) sum += 0.15;
  if (val('social') < 15) sum += 0.15;
  if (val('desire') < 15) sum += 0.15;
  if (val('hygiene') < 15) sum += 0.10;
  const fx = cycleEffects(m.phase, m.profile || {});
  if (fx) sum += fx.mental - (eased ? fx.crampsMental * (1 - PAINKILLER_MULT) : 0); // cramps on the heavy days, PMS
  if (shockActive(s.relationships, atMs)) sum += SHOCK.mental; // a hard blow in a bond (cross rule 5)
  return 1 + 0.9 * (1 - Math.exp(-sum / 0.9));
}

/**
 * Unified medication (cross rule 3): a painkiller or anti-inflammatory taken in a scene (Phase 4 calls
 * takePainkiller; nothing calls it yet) eases a headache's and the flu's Mental strain and the period cramps' at once,
 * by half, for 5 h (the middle of the spec's 4–6 h).
 */
export const PAINKILLER_HOURS = 5;
export const PAINKILLER_MULT = 0.5;
const PAINKILLER_EASES = ['headache', 'flu'];
export function painkillerActive(state, atMs) {
  return Boolean(state && state.painkillerUntil && atMs < Date.parse(state.painkillerUntil));
}
/** A painkiller taken at `at`. Mutates `state`. */
export function takePainkiller(state, at) {
  state.painkillerUntil = new Date(at.getTime() + PAINKILLER_HOURS * 3600e3).toISOString();
}

/** The awake quiet-rest recovery never beats a night's sleep: at most 10 / h × the sleep quality. */
const QUIET_REST_GAIN = 8;

/** Social gain per hour while in an active conversation (instead of only pausing the drop). */
export const SOCIAL_LIVE_GAIN = 20;

/** The live Social gain's multiplier: mode × tone × 0.7 in person while unwashed or sweaty. */
function socialLiveMult(s, values) {
  const mode = s.socialMode;
  let mult = (MODE_SOCIAL[mode] ?? 1.0) * (TONE_SOCIAL[s.socialTone] ?? 1.0);
  if ((mode === 'in_person' || mode === 'group') && ((values.hygiene !== undefined && uiVal(values.hygiene) < 25) || (s.soilState && s.soilState !== 'clean'))) {
    mult *= 0.7;
  }
  return mult;
}

/**
 * How much of a positive Mental cross-gain (fun, company, intimacy) lands: none while Tipsy or worse, or socially
 * drained in company; half when tired. `snap` is the values before the turn, so an act's own cost never gates its gain.
 */
export function mentalGainMult(snap, state, inSocial = false) {
  if ((state.alcoholUnits || 0) >= 2.0) return 0;
  if (inSocial && snap.solitude !== undefined && uiVal(snap.solitude) < 20) return 0;
  if (snap.energy !== undefined && uiVal(snap.energy) < 25) return 0.5;
  return 1;
}

// ------------------------------------------------------------ rateOf (all 10 needs)

/**
 * `phase` is the cycle's effect now (cycleView's `fx`: period_heavy, pms, t1, ...; 'period' reads as the heavy days)
 * and `nausea` whether today is a morning-nausea day of early pregnancy.
 * @typedef {{ asleep: boolean, sleepQuality: number, values: Object<string, number>, health: { condition: string, stage: string }|null,
 *   phase: string|null, nausea?: boolean, profile: Profile, state?: Partial<Engine>, at?: Date, tz?: string, inWorkSchedule?: boolean,
 *   caffeineCrashRate?: number }} Moment
 */

/**
 * Hourly rate of one need at `m`: `perHour` (negative when dropping, positive when recovering) and UI `factors`.
 * @param {string} id
 * @param {Moment} m
 */
export function rateOf(id, m) {
  const rule = NEED_RULES[id];
  const s = m.state || {};
  const atMs = m.at ? m.at.getTime() : 0;
  const val = (k) => (m.values && m.values[k] !== undefined ? uiVal(m.values[k]) : 70);
  const hungover = isHungover(s, atMs);
  const alcState = alcoholStateOf(s.alcoholUnits || 0, hungover);
  const sick = m.health && isCondition(m.health.condition) ? m.health : null;
  const cyc = cycleEffects(m.phase, m.profile, { nausea: Boolean(m.nausea), at: m.at || null, tz: m.tz });
  const cycleMultOf = (id) => (cyc && Object.prototype.hasOwnProperty.call(cyc.mult, id) ? cyc.mult[id] : 1);

  // 3. Energy asleep
  if (id === 'energy' && m.asleep) {
    const gain = round(rule.sleepGain * m.sleepQuality, 4);
    return { perHour: gain, factors: [
      { label: 'Asleep: sleep refills', value: `+${rateText(rule.sleepGain)}` },
      { label: 'Sleep quality', value: timesText(m.sleepQuality) },
      { label: 'Now', value: `+${rateText(gain)}` },
    ] };
  }

  // 8. Solitude (mirror of Social)
  if (id === 'solitude') {
    if (m.asleep) {
      return { perHour: rule.sleepGain, factors: [
        { label: 'Asleep: quiet recovery', value: `+${rateText(rule.sleepGain)}` },
        { label: 'Now', value: `+${rateText(rule.sleepGain)}` },
      ] };
    }
    const phase = interactionPhase(s, atMs);
    if (phase === 'alone') {
      return { perHour: rule.awakeGain, factors: [
        { label: 'Alone: quiet recovery', value: `+${rateText(rule.awakeGain)}` },
        { label: 'Now', value: `+${rateText(rule.awakeGain)}` },
      ] };
    }
    if (phase === 'holdover') {
      return { perHour: 0, factors: [
        { label: 'Winding down after interaction', value: 'paused' },
        { label: 'Now', value: '0 / h' },
      ] };
    }
    const factors = [{ label: 'Interacting', value: rateText(rule.rate) }];
    let raw = rule.rate;
    const apply = (label, mult) => { if (mult !== 1) { raw *= mult; factors.push({ label, value: timesText(mult) }); } };
    const modeMult = MODE_SOLITUDE[s.socialMode] ?? 1.0;
    const modeLabel = { text: 'By text', call: 'Phone/video call', in_person: 'In person', group: 'Group setting' }[s.socialMode] || 'Interaction';
    apply(modeLabel, modeMult);
    const persMult = PERSONALITY_SOLITUDE[m.profile.personality] ?? 1.0;
    if (persMult !== 1) apply(m.profile.personality === 'introvert' ? 'Introvert' : 'Extrovert', persMult);
    if (s.socialTone === 'tense') apply('Tense tone', 1.5);
    if (s.intimateComfort && s.socialMode === 'in_person' && s.socialTone !== 'tense') apply('Close comfort', 0.6);
    // A solid bond with the person, here and in peace (spec C4.2): the same 0.6, never on top of the close comfort.
    else if (s.socialMode !== 'group' && s.socialTone !== 'tense' && closeBondPresent(s.relationships, atMs)) apply('Solid bond, together', BOND_COMFORT);
    const clamped = clamp(raw, rule.floor, rule.ceiling);
    if (clamped !== raw) factors.push({ label: raw > rule.ceiling ? 'Max drain' : 'Min drain', value: rateText(clamped) });
    factors.push({ label: 'Now', value: rateText(clamped) });
    return { perHour: -round(clamped, 4), factors };
  }

  // 9. Mental
  if (id === 'mental') {
    if (m.asleep) {
      const gain = round(rule.sleepGain * m.sleepQuality, 2);
      return { perHour: gain, factors: [
        { label: 'Asleep: mental recovery', value: `+${rateText(rule.sleepGain)}` },
        { label: 'Sleep quality', value: timesText(m.sleepQuality) },
        { label: 'Now', value: `+${rateText(gain)}` },
      ] };
    }
    const mCorpo = mentalBodyFactor(m, atMs);
    const cogMode = s.cognitiveMode || 'ordinary';
    if (cogMode === 'quiet_rest') {
      const factors = [{ label: 'Quiet rest', value: `+${rateText(QUIET_REST_GAIN)}` }];
      if ((s.alcoholUnits || 0) >= 2.0 || val('bladder') < 15) {
        factors.push({ label: (s.alcoholUnits || 0) >= 2.0 ? alcState : 'Bladder below 15', value: 'no rest' });
        factors.push({ label: 'Now', value: '0 / h' });
        return { perHour: 0, factors };
      }
      let gain = round(QUIET_REST_GAIN / mCorpo, 2);
      if (mCorpo > 1) factors.push({ label: 'Bodily strain', value: `÷ ${round(mCorpo)}` });
      const sleepCap = round(rule.sleepGain * (s.sleepQuality ?? s.lastSleepQuality ?? 1), 2);
      if (sleepCap < gain) {
        gain = sleepCap;
        factors.push({ label: 'No more than sleep gives', value: `+${rateText(sleepCap)}` });
      }
      factors.push({ label: 'Now', value: `+${rateText(gain)}` });
      return { perHour: gain, factors };
    }
    const factors = [{ label: 'Base rate', value: rateText(rule.rate) }];
    let raw = rule.rate;
    const resMult = RESILIENCE_MULT[m.profile.cognitiveResilience] ?? 1.0;
    if (resMult !== 1) {
      raw *= resMult;
      factors.push({ label: m.profile.cognitiveResilience === 'sensitive' ? 'Sensitive focus' : 'Resilient focus', value: timesText(resMult) });
    }
    const inWork = Boolean(m.inWorkSchedule);
    const workMult = WORK_LOAD_MULT[m.profile.workLoad] ?? 1.4;
    const sceneMult = cogMode === 'intense_strain' ? 1.8 : cogMode === 'focused_work' ? 1.5 : (inWork ? workMult : 1.0);
    const activeTense = interactionPhase(s, atMs) === 'active' && s.socialTone === 'tense';
    const cogMult = activeTense ? Math.max(sceneMult, 1.6) : sceneMult;
    if (cogMult !== 1) {
      raw *= cogMult;
      const cogLabel = activeTense && 1.6 > sceneMult ? 'Tense conflict'
        : cogMode === 'intense_strain' ? 'Intense strain'
          : cogMode === 'focused_work' ? 'Focused work'
            : `Work (${m.profile.workLoad} load)`;
      factors.push({ label: cogLabel, value: timesText(cogMult) });
    }
    if (mCorpo > 1) {
      raw *= mCorpo;
      factors.push({ label: 'Bodily strain', value: timesText(mCorpo) });
    }
    const clamped = round(clamp(raw, rule.floor, rule.ceiling), 2);
    if (clamped !== round(raw, 2)) factors.push({ label: raw > rule.ceiling ? 'Max awake rate' : 'Min awake rate', value: rateText(clamped) });
    factors.push({ label: 'Now', value: rateText(clamped) });
    return { perHour: -clamped, factors };
  }

  // 10. Desire
  if (id === 'desire') {
    const libidoBase = LIBIDO_RATES[m.profile.libido] || 0;
    if (libidoBase <= 0) return { perHour: 0, factors: [{ label: 'Libido: none', value: 'paused' }, { label: 'Now', value: '0 / h' }] };
    if (m.asleep) {
      return { perHour: 0, factors: [
        { label: `Base rate (${m.profile.libido} libido)`, value: rateText(libidoBase) },
        { label: 'Asleep', value: 'paused' },
        { label: 'Now', value: '0 / h' },
      ] };
    }
    if (activeUntil(s.refractoryUntil, atMs)) {
      return { perHour: 0, factors: [
        { label: `Base rate (${m.profile.libido} libido)`, value: rateText(libidoBase) },
        { label: 'Refractory period', value: 'paused' },
        { label: 'Now', value: '0 / h' },
      ] };
    }
    const factors = [{ label: `Base rate (${m.profile.libido} libido)`, value: rateText(libidoBase) }];
    let baseRaw = libidoBase;
    const applyBase = (label, mult) => { if (mult !== 1) { baseRaw *= mult; factors.push({ label, value: timesText(mult) }); } };
    const ageMult = desireAgeMult(m.profile.age);
    applyBase(`Age ${m.profile.age}`, ageMult);
    if (cyc) applyBase(cyc.label, cycleMultOf('desire'));
    if (alcState === 'Buzzed' || alcState === 'Tipsy') applyBase(alcState, 1.2);
    // Fix D-1: clamp [0.3, 8] BEFORE acute physical brakes
    let rate = clamp(baseRaw, rule.floor, rule.ceiling);
    const applyBrake = (label, mult) => { if (mult !== 1) { rate *= mult; factors.push({ label, value: timesText(mult) }); } };
    if (val('energy') < 15) applyBrake('Energy below 15', 0.2);
    else if (val('energy') < 30) applyBrake('Energy below 30', 0.5);
    if (val('mental') < 25) applyBrake('Mental below 25', 0.5);
    if (sick) applyBrake(CONDITIONS[sick.condition], strength(SICK_DESIRE, sick.stage));
    if (alcState === 'Very drunk') applyBrake('Very drunk', 0.3);
    else if (alcState === 'Drunk') applyBrake('Drunk', 0.6);
    else if (hungover) applyBrake('Hungover', 0.3);
    if (val('bladder') < 15) applyBrake('Bladder below 15', 0.2);
    if (activeUntil(s.stuffedUntil, atMs)) applyBrake('Stuffed', 0.7);
    // Sweat alone does not brake Desire; being really unwashed or dirty does.
    if (s.soilState === 'dirty') applyBrake('Dirty', 0.6);
    else if (val('hygiene') < 20) applyBrake('Hygiene below 20', 0.6);
    if (shockActive(s.relationships, atMs)) applyBrake('After a hard blow', SHOCK.desire);
    rate = round(Math.min(rule.ceiling, rate), 4);
    factors.push({ label: 'Awake (paused asleep)', value: timesText(1) });
    factors.push({ label: 'Now', value: rateText(rate) });
    return { perHour: -rate, factors };
  }

  // 7. Social refills while in an active conversation
  if (id === 'social' && !m.asleep && interactionPhase(s, atMs) === 'active') {
    const factors = [{ label: 'In company', value: `+${rateText(SOCIAL_LIVE_GAIN)}` }];
    const modeMult = MODE_SOCIAL[s.socialMode] ?? 1.0;
    if (modeMult !== 1) factors.push({ label: 'By text', value: timesText(modeMult) });
    const toneMult = TONE_SOCIAL[s.socialTone] ?? 1.0;
    if (toneMult !== 1) factors.push({ label: `${s.socialTone.charAt(0).toUpperCase()}${s.socialTone.slice(1)} tone`, value: timesText(toneMult) });
    const mult = socialLiveMult(s, m.values || {});
    if (round(mult, 6) !== round(modeMult * toneMult, 6)) factors.push({ label: 'Unwashed or sweaty', value: timesText(0.7) });
    const gain = round(SOCIAL_LIVE_GAIN * mult, 4);
    factors.push({ label: 'Now', value: `+${rateText(gain)}` });
    return { perHour: gain, factors };
  }

  // 1–7: Hunger, Thirst, Energy (awake), Bladder, Hygiene, Fun, Social
  const factors = [{ label: 'Base rate', value: rateText(rule.rate) }];
  let rawAwake = rule.rate;
  const apply = (label, mult) => { if (mult !== 1) { rawAwake *= mult; factors.push({ label, value: timesText(mult) }); } };

  if (id === 'hunger') {
    const appMult = APPETITE_MULT[m.profile.appetite] ?? 1.0;
    if (appMult !== 1) apply(m.profile.appetite === 'big-eater' ? 'Big eater' : 'Light appetite', appMult);
    if (activeUntil(s.mealProfileUntil, atMs) && s.mealProfile && MEAL_PROF_MULT[s.mealProfile] && MEAL_PROF_MULT[s.mealProfile] !== 1) {
      apply(s.mealProfile === 'sugary' ? 'Sugary food' : 'Rich meal', MEAL_PROF_MULT[s.mealProfile]);
    }
    if (activeUntil(s.postWorkoutHungerUntil, atMs)) apply('After a workout', POST_WORKOUT_MULT);
    if (shockActive(s.relationships, atMs)) apply('After a hard blow', SHOCK.hunger);
  } else if (id === 'thirst') {
    const habit = HYDRATION_MULT[m.profile.hydration] ?? 1.0;
    if (habit !== 1) apply(m.profile.hydration === 'hydrated' ? 'Drinks water often' : 'Forgets to drink', habit);
    if (activeUntil(s.alcoholDehydrateUntil, atMs) || (s.alcoholUnits || 0) >= 0.8) apply('Recent alcohol', 1.3);
    if (activeUntil(s.postWorkoutThirstUntil, atMs)) apply('After a workout', POST_WORKOUT_MULT);
  } else if (id === 'energy') {
    const eAge = energyAgeMult(m.profile.age);
    if (eAge !== 1) apply(m.profile.age >= 60 ? 'Age 60+' : 'Age 50+', eAge);
    if (isProlongedHunger(m.values, s, atMs)) apply('Prolonged hunger', 1.15);
    if (isProlongedThirst(m.values, s, atMs)) apply('Dehydrated', 1.15);
    if (activeUntil(s.stuffedUntil, atMs)) apply('Stuffed', 1.15);
    else if (s.mealProfile === 'rich' && s.lastMealAt && atMs - Date.parse(s.lastMealAt) < 1.5 * 3600e3) apply('Rich meal', 1.1);
    if (hungover) apply('Hungover', 1.25);
    if (s.awakeSince && atMs - Date.parse(s.awakeSince) >= 18 * 3600e3) apply('Awake 18 h+', 1.25);
  } else if (id === 'hygiene') {
    const neatMult = NEATNESS_MULT[m.profile.neatness] ?? 1.0;
    if (neatMult !== 1) apply(m.profile.neatness === 'neat' ? 'Neat' : 'Relaxed', neatMult);
  } else if (id === 'fun') {
    const boreMult = BOREDOM_MULT[m.profile.boredom] ?? 1.0;
    if (boreMult !== 1) apply(m.profile.boredom === 'restless' ? 'Restless' : 'Easygoing', boreMult);
    if (activeUntil(s.boringUntil, atMs)) apply('Boring activity', 1.4);
  } else if (id === 'social') {
    const pMult = PERSONALITY_SOCIAL[m.profile.personality] ?? 1.0;
    if (pMult !== 1) apply(m.profile.personality === 'introvert' ? 'Introvert' : 'Extrovert', pMult);
    if (sick && ['cold', 'flu', 'stomach'].includes(sick.condition)) {
      apply(CONDITIONS[sick.condition], strength(SICK_SOCIAL, sick.stage));
    } else if (val('energy') < 20) {
      apply('Energy below 20', 0.5);
    }
  }

  // The fitness band (Physical): Hunger, Energy awake and Thirst.
  const fit = fitnessMult(s.physical, id);
  if (fit) apply(fit.label, fit.mult);
  if (sick) {
    const effect = HEALTH_EFFECTS[sick.condition][id];
    if (effect) apply(CONDITIONS[sick.condition], strength(effect, sick.stage));
  }
  if (cyc) apply(cyc.label, cycleMultOf(id));
  if (id === 'hunger' && cyc && cyc.nausea) apply('Morning nausea', cyc.nausea);

  // Fix G3: ALWAYS clamp awake rate [floor, ceiling] BEFORE multiplying by asleep
  let rate = clamp(rawAwake, rule.floor, rule.ceiling);
  if (round(rate, 4) !== round(rawAwake, 4)) {
    factors.push({ label: rawAwake > rule.ceiling ? 'Max awake rate' : 'Min awake rate', value: rateText(rate) });
  }

  if (id === 'energy') {
    factors.push({ label: 'Awake', value: timesText(1) });
    if (m.caffeineCrashRate && m.caffeineCrashRate > 0) {
      rate += m.caffeineCrashRate;
      factors.push({ label: 'Caffeine crash', value: `+${rateText(m.caffeineCrashRate)}` });
    }
  } else if (m.asleep) {
    rate *= rule.asleep;
    factors.push({ label: 'Asleep', value: rule.asleep ? timesText(rule.asleep) : 'paused' });
  } else {
    factors.push({ label: rule.asleep ? `Awake (asleep × ${rule.asleep})` : 'Awake (paused asleep)', value: timesText(1) });
  }

  factors.push({ label: 'Now', value: rateText(rate) });
  return { perHour: -round(rate, 10), factors };
}

// ------------------------------------------------------------ schedules & cycle

/** Whether the profile's sleep schedule (on the person's clock) has the Kin asleep at `date`. */
export function isAsleep(date, profile, tz) {
  const from = clockMinutes(profile.sleepFrom);
  const to = clockMinutes(profile.sleepTo);
  if (from === to) return false;
  const m = minutesOfDay(date, tz);
  return from < to ? m >= from && m < to : m >= from || m < to;
}

/** Whether the profile's weekday work/study schedule has the Kin working at `date`. */
export function isWorking(date, profile, tz) {
  const workday = (weekday) => weekday !== 'Saturday' && weekday !== 'Sunday';
  const p = zonedParts(date, tz);
  const from = clockMinutes(profile.workFrom);
  const to = clockMinutes(profile.workTo);
  if (from === to) return false;
  const m = p.h * 60 + p.min;
  if (from < to) return workday(p.weekday) && m >= from && m < to;
  // A night shift (22:00–06:00) belongs to the day it starts: Friday's runs into Saturday morning, and Monday
  // 00:00–06:00 is not a shift when Sunday was off.
  if (m >= from) return workday(p.weekday);
  if (m < to) return workday(zonedParts(new Date(date.getTime() - 864e5), tz).weekday);
  return false;
}

/** Sleep quality worked out at bedtime: [0.6, 1.15]. */
export const QUALITY_FLOOR = 0.6;
export const QUALITY_CEILING = 1.15;
const RECENT_DRINK_H = 6;
export function bedtimeQuality({ values = {}, health, phase = null, profile, caffeineAt, alcoholAt, alcoholUnits = 0, shock = false, at }) {
  let q = SLEEP_TRAIT_MULT[profile.sleepTrait] ?? 1.0;
  const within = (iso) => Boolean(iso && at.getTime() - Date.parse(iso) <= RECENT_DRINK_H * 3600e3);
  if (values.bladder !== undefined && uiVal(values.bladder) < 30) q *= 0.85;
  if (health) q *= 0.8;
  if (values.hunger !== undefined && uiVal(values.hunger) < 15) q *= 0.85;
  if (within(caffeineAt)) q *= 0.85;
  if ((alcoholUnits || 0) >= 3.5) q *= 0.75;
  else if (within(alcoholAt)) q *= 0.85;
  const fx = cycleEffects(phase, profile);
  if (fx) q *= fx.sleep; // the heavy days of a period, the third trimester, postpartum
  if (shock) q *= SHOCK.sleep; // the somatic shock of a hard blow in a bond (cross rule 5)
  return round(clamp(q, QUALITY_FLOOR, QUALITY_CEILING), 2);
}

/**
 * The cycle on the person's calendar day of `date`, from the persisted cycle state `cs` (engine.cycleState); without
 * one, the profile's seed at plain lengths. See cycle.js.
 * @returns {ReturnType<typeof cycleView>}
 */
export function cycleOn(date, profile, tz, cs = null) {
  return cycleView(cs, profile, dayKey(date, tz));
}

// ------------------------------------------------------------ ingestion & event helpers

/**
 * Computes the 5-step daily energy balance from dailyIntake vs the demand: 10 × appetite × the fitness band's Hunger
 * multiplier (`fitnessMult`), plus what the day's session burned (`workoutPts`, physical.js WORKOUT_BURN).
 */
export function computeDailyBalance(dailyIntake, profile, opts = {}) {
  const diff = (dailyIntake || 0) - dailyDemand(profile, opts);
  if (diff <= -3.5) return 'strong_deficit';
  if (diff <= -1.5) return 'mild_deficit';
  if (diff < 1.5) return 'balanced';
  if (diff < 3.5) return 'mild_surplus';
  return 'strong_surplus';
}

/** The day's demand in Hunger points: 10 × appetite × the fitness band's Hunger multiplier + the day's burn. */
export function dailyDemand(profile, { fitnessMult = 1.0, workoutPts = 0 } = {}) {
  return 10 * (APPETITE_MULT[profile.appetite] ?? 1.0) * fitnessMult + workoutPts;
}

/** Applies a consumed meal/snack to values and engine state. */
export function applyMeal({ values, state, portion, mealProfile = 'balanced', food = '', withDrink = false, health = null, at }) {
  const baseGain = MEAL_REFILL[portion] || 0;
  if (!baseGain) return 0;
  const absorb = health && health.condition === 'stomach' ? strength(0.5, health.stage) : 1.0;
  const gain = baseGain * absorb;
  const current = values.hunger ?? 70;
  const overflow = Math.max(0, current + gain - 100);
  values.hunger = round(clamp(current + gain, 0, 100), 6);
  if (uiVal(values.hunger) >= 30) state.starvingSince = null;
  // Stuffed takes a real overflow from a meal big enough for it: a light salad on a full stomach is not that.
  if (overflow >= 30 && (portion === 'heavy' || (portion === 'normal' && uiVal(current) >= 80))) {
    state.stuffedUntil = new Date(at.getTime() + 2 * 3600e3).toISOString();
  }
  state.lastMealAt = at.toISOString();
  if (food) state.lastFood = oneLine(food, 40);
  if (mealProfile === 'sugary') {
    state.mealProfile = 'sugary';
    state.mealProfileUntil = new Date(at.getTime() + 2 * 3600e3).toISOString();
  } else if (mealProfile === 'rich') {
    state.mealProfile = 'rich';
    state.mealProfileUntil = new Date(at.getTime() + 3 * 3600e3).toISOString();
  } else {
    state.mealProfile = 'balanced';
    state.mealProfileUntil = null;
  }
  if (!withDrink && (portion === 'normal' || portion === 'heavy') && values.thirst !== undefined) {
    const thirstDrop = portion === 'heavy' ? 12 : 8;
    values.thirst = round(clamp(values.thirst - thirstDrop, 0, 100), 6);
  }
  const profAdj = mealProfile === 'sugary' || mealProfile === 'rich' ? 0.5 : 0;
  state.dailyIntake = round((state.dailyIntake || 0) + (MEAL_INTAKE_PTS[portion] || 0) + profAdj, 2);
  return round(gain, 2);
}

/** Applies only the incremental hunger & intake delta when an active/ongoing meal steps up in portion. */
export function applyMealUpgrade({ values, state, fromPortion, toPortion, fromPts, toPts, mealProfile = 'balanced', food = '', health = null, at }) {
  const baseDelta = Math.max(0, (MEAL_REFILL[toPortion] || 0) - (MEAL_REFILL[fromPortion] || 0));
  const ptsDelta = Math.max(0, round((toPts ?? MEAL_INTAKE_PTS[toPortion] ?? 0) - (fromPts ?? MEAL_INTAKE_PTS[fromPortion] ?? 0), 2));
  const absorb = health && health.condition === 'stomach' ? strength(0.5, health.stage) : 1.0;
  const gain = baseDelta * absorb;
  const current = values.hunger ?? 70;
  const overflow = Math.max(0, current + gain - 100);
  if (gain > 0) {
    values.hunger = round(clamp(current + gain, 0, 100), 6);
    if (uiVal(values.hunger) >= 30) state.starvingSince = null;
  }
  if (overflow >= 30 && (toPortion === 'heavy' || (toPortion === 'normal' && uiVal(current) >= 80))) {
    state.stuffedUntil = new Date(at.getTime() + 2 * 3600e3).toISOString();
  }
  state.lastMealAt = at.toISOString();
  if (food) state.lastFood = oneLine(food, 40);
  if (mealProfile === 'sugary') {
    state.mealProfile = 'sugary';
    state.mealProfileUntil = new Date(at.getTime() + 2 * 3600e3).toISOString();
  } else if (mealProfile === 'rich') {
    state.mealProfile = 'rich';
    state.mealProfileUntil = new Date(at.getTime() + 3 * 3600e3).toISOString();
  }
  if (ptsDelta > 0) state.dailyIntake = round((state.dailyIntake || 0) + ptsDelta, 2);
  return round(gain, 2);
}

function validDrink(amount, type = 'regular') {
  return Object.prototype.hasOwnProperty.call(DRINK_VOLUMES, amount)
    && (type === 'regular' || type === 'caffeinated' || type === 'alcoholic');
}

/** Applies a consumed drink (hydration, bladder diuresis, diminishing caffeine + 50% loan, or alcohol units). */
export function applyDrink({ values, state, profile, amount, type = 'regular', alcohol = 'none', drink = '', at }) {
  if (!validDrink(amount, type)) return { hydrationGain: 0, energyGain: 0, alcoholAdded: 0 };
  const vol = DRINK_VOLUMES[amount];
  const strength = Object.prototype.hasOwnProperty.call(STANDARD_DRINKS, alcohol) ? alcohol : 'light';
  const strengthKey = type === 'alcoholic' ? strength : 'none';
  const hydMult = type === 'regular' ? 1.0 : type === 'caffeinated' ? 0.8 : (strengthKey === 'strong' ? 0 : 0.3);
  const hydrationGain = vol * hydMult;
  if (values.thirst !== undefined) {
    values.thirst = round(clamp(values.thirst + hydrationGain, 0, 100), 6);
    if (uiVal(values.thirst) >= 30) state.dehydratedSince = null;
  }
  if (values.bladder !== undefined) {
    const diuretic = type === 'caffeinated' || type === 'alcoholic' ? 1.5 : 1.0;
    values.bladder = round(clamp(values.bladder - (DRINK_BLADDER[amount] || 0) * diuretic, 0, 100), 6);
  }
  state.lastDrinkAt = at.toISOString();
  if (drink) state.lastDrink = oneLine(drink, 40);

  let energyGain = 0;
  let alcoholAdded = 0;
  if (type === 'caffeinated') {
    const doses = state.caffeineDosesSinceSleep || 0;
    const mult = doses < 1 ? 1.0 : doses < 2 ? 0.6 : doses < 3 ? 0.3 : 0;
    energyGain = round((CAFFEINE_BASE[amount] || 0) * mult, 2);
    if (!state.asleep && values.energy !== undefined && energyGain > 0) {
      values.energy = round(clamp(values.energy + energyGain, 0, 100), 6);
    }
    if (!state.asleep && values.mental !== undefined && mult > 0) {
      values.mental = round(clamp(values.mental + round(5 * mult, 2), 0, 100), 6);
    }
    const loan = state.asleep ? 0 : round(energyGain * 0.5, 4); // asleep, no energy was given, so nothing is owed
    if (loan > 0) {
      state.caffeineLoan = round((state.caffeineLoan || 0) + loan, 6);
      state.caffeineCrashAt = new Date(at.getTime() + 4 * 3600e3).toISOString();
    }
    state.caffeineDosesSinceSleep = round(doses + (CAFFEINE_DOSE_EQUIV[amount] || 0), 2);
    state.caffeineAt = at.toISOString();
  } else if (type === 'alcoholic') {
    const std = STANDARD_DRINKS[strengthKey][amount];
    const tolMult = ALCOHOL_TOLERANCE_MULT[profile ? profile.alcoholTolerance : 'average'] ?? 1.0;
    // Fix T-2: Empty-stomach ×1.3 applied ONLY at ingestion time
    const emptyStomach = values.hunger !== undefined && uiVal(values.hunger) < 35 ? 1.3 : 1.0;
    alcoholAdded = round(std * tolMult * emptyStomach, 4);
    state.alcoholUnits = round((state.alcoholUnits || 0) + alcoholAdded, 6);
    state.alcoholPeakUnits = round(Math.max(state.alcoholPeakUnits || 0, state.alcoholUnits), 6);
    state.alcoholAt = at.toISOString();
    state.alcoholDehydrateUntil = new Date(at.getTime() + 2.5 * 3600e3).toISOString();
  }
  return { hydrationGain: round(hydrationGain, 2), energyGain, alcoholAdded };
}

/**
 * Delta-crediting across 15-minute checks (short: 10 -> medium: 20 -> long: 40).
 * A gap over 45 minutes starts a fresh session.
 */
export function applySessionCredit(session, duration, at) {
  if (!Object.prototype.hasOwnProperty.call(SESSION_POINTS, duration)) return { delta: 0, session };
  const target = SESSION_POINTS[duration];
  const atMs = at.getTime();
  const active = Boolean(session && session.updatedAt && atMs - Date.parse(session.updatedAt) <= 45 * 60000);
  const prev = active ? (session.credited || 0) : 0;
  const delta = Math.max(0, target - prev);
  return { delta, session: { credited: Math.max(prev, target), updatedAt: at.toISOString() } };
}

/**
 * Applies a leisure/fun session with delta-crediting and cross-need links. `snapshot`: the values the gates read
 * (the turn's values before any of its events, from applySceneEvents).
 */
export function applyFunActivity({ values, state, engagement, duration, inSocialEvent = false, health = null, at, snapshot = values }) {
  if (engagement === 'boring') {
    state.boringUntil = new Date(at.getTime() + 3600e3).toISOString();
    state.funSession = null;
    return 0;
  }
  let mult = engagement === 'loved' ? 1.5 : engagement === 'mild' ? 1.0 : 0;
  if (!mult) return 0; // gave nothing, so it does not use up the session's credit either
  const { delta, session } = applySessionCredit(state.funSession, duration, at);
  state.funSession = session;
  if (!delta) return 0;
  if ((snapshot.energy !== undefined && uiVal(snapshot.energy) < 20)
    || (snapshot.mental !== undefined && uiVal(snapshot.mental) < 20)
    || (health && health.condition === 'headache')) {
    mult *= 0.6;
  }
  if (inSocialEvent && snapshot.solitude !== undefined && uiVal(snapshot.solitude) < 15) mult *= 0.5;
  const gain = round(delta * mult, 2);
  if (values.fun !== undefined) values.fun = round(clamp(values.fun + gain, 0, 100), 6);
  if (values.mental !== undefined) {
    const mentalGain = round(delta * (engagement === 'loved' ? 0.625 : 0.4) * mentalGainMult(snapshot, state, inSocialEvent), 2);
    values.mental = round(clamp(values.mental + mentalGain, 0, 100), 6);
  }
  return gain;
}

/**
 * Applies a social interaction session with delta-crediting and sets active holdover state for Solitude.
 * The session's ledger is shared with the live gain (simulate adds SOCIAL_LIVE_GAIN × hours to `credited` while the
 * conversation is active), so a duration reported for time already refilled live adds only what is left of it.
 */
export function applySocialActivity({ values, state, mode = 'in_person', tone = 'casual', duration = 'short', intimateComfort = false, at, snapshot = values }) {
  state.lastSocialAt = at.toISOString();
  state.lastChatActivityAt = at.toISOString();
  if (!state.inSocialSince) state.inSocialSince = at.toISOString();
  state.socialMode = mode;
  state.socialTone = tone;
  state.intimateComfort = Boolean(intimateComfort);
  const { delta, session } = applySessionCredit(state.socialSession, duration, at);
  state.socialSession = session;
  if (!delta) return 0;
  const gain = round(delta * socialLiveMult(state, snapshot), 2);
  if (values.social !== undefined) values.social = round(clamp(values.social + gain, 0, 100), 6);
  if (tone === 'warm' && values.mental !== undefined) {
    values.mental = round(clamp(values.mental + round(delta * 0.25 * mentalGainMult(snapshot, state, true), 2), 0, 100), 6);
  }
  return gain;
}

/** What sweat and dirt take from Hygiene (the first activation uses the same), and how long each is told. */
export const SWEAT_HYGIENE = 20;
export const DIRT_HYGIENE = 22;
export const SOIL_LASTS_H = { sweaty: 4, dirty: 12 };

/** Applies hygiene events: 'shower' | 'freshen_up' | 'wash_hands' | 'sweaty' | 'dirty'. */
export function applyHygiene({ values, state, action, at }) {
  if (action === 'shower') {
    if (values.hygiene !== undefined) values.hygiene = 100;
    if (values.mental !== undefined) values.mental = round(clamp(values.mental + 8, 0, 100), 6);
    state.soilState = 'clean';
    state.soilSince = null;
    state.lastShowerAt = at.toISOString();
  } else if (action === 'freshen_up') {
    if (values.hygiene !== undefined) values.hygiene = round(clamp(values.hygiene + 10, 0, 100), 6);
    state.soilState = 'clean';
    state.soilSince = null;
  } else if (action === 'wash_hands') {
    if (values.hygiene !== undefined) values.hygiene = round(clamp(values.hygiene + 5, 0, 100), 6);
  } else if (action === 'sweaty') {
    if (values.hygiene !== undefined) values.hygiene = round(clamp(values.hygiene - SWEAT_HYGIENE, 0, 100), 6);
    if (state.soilState !== 'dirty') { state.soilState = 'sweaty'; state.soilSince = at.toISOString(); }
  } else if (action === 'dirty') {
    if (values.hygiene !== undefined) values.hygiene = round(clamp(values.hygiene - DIRT_HYGIENE, 0, 100), 6);
    state.soilState = 'dirty';
    state.soilSince = at.toISOString();
  }
}

/** A workout's Energy cost by intensity, and its after-effects on the Hunger and Thirst rates. */
export const EXERCISE_ENERGY = { light: 8, moderate: 15, intense: 25 };
export const EXERCISE_FOCUSES = ['cardio', 'general', 'strength'];
export const POST_WORKOUT_MULT = 1.25;
export const POST_WORKOUT_THIRST_H = 2;
export const POST_WORKOUT_HUNGER_H = 2.5;
const EXERCISE_THIRST = 15;
const EXERCISE_MENTAL = 10;

/**
 * Applies a workout: Energy by intensity; moderate and intense also sweat and take Thirst at once; any workout makes
 * Hunger and Thirst drop faster for a while. Its +Mental (light and moderate only: an intense one leaves no headroom)
 * is gated on `snapshot`, so the workout's own Energy cost does not halve it. The workout (with its `focus`) is the
 * day's session for Physical, in place of the presumed one. An unknown intensity applies nothing.
 * @returns {boolean} whether it was applied
 */
export function applyExercise({ values, state, intensity, focus = 'general', at, snapshot = { ...values } }) {
  // own keys only: an intensity such as 'constructor' would read an inherited function and make Energy NaN
  if (!Object.prototype.hasOwnProperty.call(EXERCISE_ENERGY, intensity)) return false;
  const cost = EXERCISE_ENERGY[intensity];
  if (values.energy !== undefined) values.energy = round(clamp(values.energy - cost, 0, 100), 6);
  if (intensity !== 'light') {
    applyHygiene({ values, state, action: 'sweaty', at });
    if (values.thirst !== undefined) values.thirst = round(clamp(values.thirst - EXERCISE_THIRST, 0, 100), 6);
  }
  state.postWorkoutThirstUntil = new Date(at.getTime() + POST_WORKOUT_THIRST_H * 3600e3).toISOString();
  state.postWorkoutHungerUntil = new Date(at.getTime() + POST_WORKOUT_HUNGER_H * 3600e3).toISOString();
  if (intensity !== 'intense' && values.mental !== undefined) {
    values.mental = round(clamp(values.mental + EXERCISE_MENTAL * mentalGainMult(snapshot, state), 0, 100), 6);
  }
  state.lastExercise = { at: at.toISOString(), intensity, focus: EXERCISE_FOCUSES.includes(focus) ? focus : 'general' };
  // Physical: the day's accounting takes this workout instead of the presumed one; an intense one of a sedentary or
  // normal Kin leaves it sore the next day.
  state.dayExercise = addDayExercise(state.dayExercise, intensity, state.lastExercise.focus);
  const sore = soreWindow(state.physical, intensity, at);
  if (sore) { state.soreFrom = sore.soreFrom; state.soreUntil = sore.soreUntil; }
  // Overtraining (spec 12.2, rule 2): an intense workout started with Energy under 25 raises the health risks.
  if (intensity === 'intense' && snapshot.energy !== undefined && uiVal(snapshot.energy) < 25) state.overtrainedAt = at.toISOString();
  return true;
}

/** Applies full intimacy or solo relief on Desire and cross-linked needs (its +Mental gated on `snapshot`). */
export function applyIntimacy({ values, state, profile, kind = 'intimacy', at, snapshot = { ...values } }) {
  if (kind === 'solo') {
    if (values.desire !== undefined) values.desire = round(clamp(values.desire + 70, 0, 100), 6);
    if (values.desire !== undefined && uiVal(values.desire) >= 15) state.highDesireSince = null;
    return;
  }
  if (values.desire !== undefined) values.desire = 100;
  state.highDesireSince = null;
  const refHours = profile.libido === 'high' ? 2 : profile.libido === 'low' ? 4 : 3;
  state.refractoryUntil = new Date(at.getTime() + refHours * 3600e3).toISOString();
  if (values.energy !== undefined) values.energy = round(clamp(values.energy - 12, 0, 100), 6);
  if (values.hygiene !== undefined) values.hygiene = round(clamp(values.hygiene - 15, 0, 100), 6);
  if (state.soilState !== 'dirty') { state.soilState = 'sweaty'; state.soilSince = at.toISOString(); } // fresh sweat restarts the 4 h
  if (values.thirst !== undefined) values.thirst = round(clamp(values.thirst - 10, 0, 100), 6);
  if (values.mental !== undefined) values.mental = round(clamp(values.mental + 15 * mentalGainMult(snapshot, state), 0, 100), 6);
  if (values.fun !== undefined) values.fun = round(clamp(values.fun + 15, 0, 100), 6);
}

/**
 * The cycle side of a scene (Phase 4's reader calls this; nothing calls it yet): an intimacy act with protection
 * info (`protected: true|false`, and `pillMissed` only when the scene says a pill was missed) may conceive, and a
 * pregnancy test tells a pregnancy there is. An act without protection info, or solo, never conceives.
 * Mutates `state.cycleState`. Nothing is told at conception.
 * @returns {boolean} whether the cycle state changed
 */
export function applyCycleEvents({ state, profile, events = [], at, tz = 'UTC', kinId = null }) {
  if (!kinId) return false;
  const day = dayKey(at, tz);
  const before = state.cycleState || null;
  let cs = before;
  for (const e of events) {
    if (!e) continue;
    if (e.kind === 'intimacy' && (e.protected === true || e.protected === false)) {
      cs = recordIntimacy(cs, profile, day, { kinId, protected: e.protected, pillMissed: e.pillMissed === true });
    } else if (e.kind === 'pregnancy_test') {
      cs = recordPregnancyTest(cs, profile, day, { kinId });
    }
  }
  if (cs === before) return false;
  state.cycleState = cs;
  return true;
}

/**
 * One turn's events applied together, in a fixed order so the result does not depend on the order they were read:
 * hygiene and bathroom, then the meal (so a drink with it sees the fuller stomach), then drinks, then ONE dominant
 * activity: intimacy, else exercise, else fun and social (one tier: a party is both, and its +Mental is the larger of
 * the two, not their sum). Every gate on a gain reads the values from before the turn.
 * A workout outranks fun and social so it is not also counted as a leisure session; one with an unknown intensity is
 * ignored, so a malformed workout cannot erase a real fun or social event of the same turn.
 * With `kinId` (and the person's `tz`), the cycle side runs too (applyCycleEvents): intimacy with protection info and a
 * pregnancy test.
 * @param {{ values: Object<string, number>, state: Partial<Engine>, profile: Profile, health?: { condition: string, stage: string }|null,
 *   events: Array<{ kind: 'hygiene'|'bathroom'|'meal'|'drink'|'intimacy'|'exercise'|'fun'|'social'|'pregnancy_test' } & Object<string, any>>,
 *   at: Date, kinId?: string|null, tz?: string }} input
 * @returns {{ applied: string[] }}
 */
export function applySceneEvents({ values, state, profile, health = null, events = [], at, kinId = null, tz = 'UTC' }) {
  const snapshot = { ...values };
  const applied = [];
  const of = (kind) => events.filter((e) => e && e.kind === kind);

  const intimacy = of('intimacy')[0];
  const exercise = of('exercise').find((e) => Object.prototype.hasOwnProperty.call(EXERCISE_ENERGY, e.intensity));
  // A workout or intimacy in the turn: washing is what ends it (trained, then showered), so it goes last. The act's
  // own sweat is the turn's only sweat: a separate "sweaty" event in the same turn is the same sweat, not a second one.
  // Solo relief (`solo: true`) is intimacy without a partner: it only moves Desire, so it neither sweats nor makes
  // the turn's washing go last.
  const partnered = Boolean(intimacy && !intimacy.solo);
  const washLast = partnered || Boolean(exercise);
  const actSweats = partnered || Boolean(exercise && exercise.intensity !== 'light');
  const washing = (e) => e.action === 'shower' || e.action === 'freshen_up';
  let sweated = actSweats;
  for (const e of of('hygiene')) {
    if (washLast && washing(e)) continue;
    if (e.action === 'sweaty') { if (sweated) continue; sweated = true; }
    applyHygiene({ values, state, action: e.action, at });
    applied.push('hygiene');
  }
  // Washing that came first: what follows meets the Kin clean, so the snapshot takes the washed Hygiene.
  if (applied.includes('hygiene') && values.hygiene !== undefined) snapshot.hygiene = values.hygiene;
  if (of('bathroom').length && values.bladder !== undefined) { values.bladder = 100; applied.push('bathroom'); }
  const drinks = of('drink').filter((e) => validDrink(e.amount, e.type));
  for (const e of of('meal')) {
    applyMeal({ values, state, portion: e.portion, mealProfile: e.mealProfile, food: e.food, withDrink: e.withDrink ?? drinks.length > 0, health, at });
    applied.push('meal');
  }
  for (const e of drinks) {
    applyDrink({ values, state, profile, amount: e.amount, type: e.type, alcohol: e.alcohol, drink: e.drink, at });
    applied.push('drink');
  }

  if (intimacy) {
    applyIntimacy({ values, state, profile, kind: intimacy.solo ? 'solo' : 'intimacy', at, snapshot });
    applied.push('intimacy');
  } else if (exercise) {
    applyExercise({ values, state, intensity: exercise.intensity, focus: exercise.focus, at, snapshot });
    applied.push('exercise');
  } else {
    const fun = of('fun').find((e) => e.engagement === 'boring'
      || ((e.engagement === 'loved' || e.engagement === 'mild') && Object.prototype.hasOwnProperty.call(SESSION_POINTS, e.duration)));
    const social = of('social')[0];
    const mentalBefore = values.mental;
    let socialMental = 0;
    if (social) {
      applySocialActivity({ values, state, mode: social.mode, tone: social.tone, duration: social.duration, intimateComfort: social.intimateComfort, at, snapshot });
      if (mentalBefore !== undefined) { socialMental = values.mental - mentalBefore; values.mental = mentalBefore; }
      applied.push('social');
    }
    if (fun) {
      applyFunActivity({ values, state, engagement: fun.engagement, duration: fun.duration, inSocialEvent: Boolean(social), health, at, snapshot });
      applied.push('fun');
    }
    if (mentalBefore !== undefined) values.mental = round(Math.max(values.mental, mentalBefore + socialMental), 6);
  }
  if (washLast) {
    for (const e of of('hygiene').filter(washing)) { applyHygiene({ values, state, action: e.action, at }); applied.push('hygiene'); }
  }
  const cycleEvents = [
    ...(partnered ? [{ kind: 'intimacy', protected: intimacy.protected, pillMissed: intimacy.pillMissed }] : []),
    ...of('pregnancy_test'),
  ];
  if (cycleEvents.length && applyCycleEvents({ state, profile, events: cycleEvents, at, tz, kinId })) applied.push('cycle');
  return { applied };
}

// ------------------------------------------------------------ passing time (simulate)

/** @typedef {{ need: string, at: string, what: string, where: string, delta: number }} Event */

const ACCIDENT_AFTER_MS = 30 * 60000;
const EXHAUSTION_AFTER_MS = 40 * 60000;
/** A nap longer than this was real sleep: the time past it pushes the next bedtime back, up to 2 h. */
export const NAP_CEILING_MIN = 90;
const MAX_BEDTIME_DELAY_MIN = 120;
const HANGOVER_MENTAL_MAX = 45;

/** Minutes from the profile's bedtime to `date`, on the person's clock. */
function minutesSinceBedtime(date, profile, tz) {
  return (minutesOfDay(date, tz) - clockMinutes(profile.sleepFrom) + 1440) % 1440;
}

function activeCaffeineCrashRate(state, t, dt) {
  if (!state.caffeineLoan || state.caffeineLoan <= 0 || !state.caffeineCrashAt) return 0;
  const crashStart = Date.parse(state.caffeineCrashAt);
  if (t + dt <= crashStart) return 0;
  const crashEnd = crashStart + 1.5 * 3600e3;
  if (t >= crashEnd) return 0; // the crash window passed while asleep: sleep absorbed it, nothing is charged at once
  const remHours = Math.max(dt / 3600e3, (crashEnd - t) / 3600e3);
  return state.caffeineLoan / remHours;
}

/**
 * The work of each new calendar day, run at the midnight rollover inside simulate's step loop, once per day crossed
 * and in order: a Kin away for 3 days gets 3 turns. Each subsystem adds its daily step here: health, then the cycle,
 * then the physical step, then the relationships. Mutates `state`; returns the health after the day's draw.
 */
function newDay({ day, state, health, profile, kinId, at }) {
  const healthBefore = health;
  // The day that ended, as it ended: ill (an infection), pregnant (told) or after giving birth (the cycle before its
  // step).
  const sick = Boolean(healthBefore && INFECTIONS.indexOf(healthBefore.condition) >= 0);
  const held = bodyHeld(state.cycleState || null);
  // 0. Its session for Physical: a workout read from a scene, else (a real run only) the presumed routine.
  const session = daySession({ real: state.dayExercise, phys: state.physical, profile, kinId, day: addDays(day, -1), sick, held, movedMs: lastMovedMs(state), endMs: at.getTime() });
  // 1. The 5-step energy balance of the day that ended (partial days under 18 h tracked are skipped). Only a real
  //    workout burns: a presumed one has no matching Hunger rise until "the day while away" exists.
  const intake = state.dailyIntake || 0;
  let balance = null;
  let net = null;
  if ((state.dayTrackedMin || 0) >= 18 * 60) {
    const fit = fitnessMult(state.physical, 'hunger');
    const opts = { fitnessMult: fit ? fit.mult : 1, workoutPts: session && session.real ? WORKOUT_BURN[session.kind] : 0 };
    balance = computeDailyBalance(intake, profile, opts);
    net = intake - dailyDemand(profile, opts);
    state.lastBalanceStep = balance;
  }
  state.dailyIntake = 0;
  state.dayTrackedMin = 0;
  // 2. Health: the one passive draw of the day (only for a real run: projections pass no kinId and draw nothing). An
  //    illness drawn now is dated from the start of the day (`at`), whatever minute the run crossed midnight at.
  if (!kinId) { state.dayExercise = null; return health; }
  const flags = lifestyleFlags({ state, atMs: at.getTime(), balance, intake });
  const after = dailyHealth({ kinId, day, health, immuneUntil: state.immuneUntil, profile, flags, at });
  // 3. The cycle, after health so the stress delay sees the day's illness: a new cycle's draws, the stress delay
  //    before ovulation, a pregnancy told after 21 days late, labor, postpartum's end.
  const stressors = cycleStressors({ healthBefore, healthAfter: after, balance, intake, state, flags });
  state.cycleState = stepCycle(state.cycleState || null, { profile, kinId, day, stressors });
  // 4. Physical: fitness, the body's slow drift toward its set-point, the stiff clock and the long-term changes.
  dailyPhysical({ state, profile, at, net, intake, session, sick, held });
  // 5. Relationships: absence past the grace cools the bond (only with a known contact), an unresolved hurt fades.
  if (state.relationships) state.relationships = stepRelationshipsDay(state.relationships, { profile, day, atMs: at.getTime() });
  return after;
}

/**
 * Lets time pass from `from` to `to` in 5-minute steps with full IEEE-754 float precision inside the loop.
 * `health` evolves on the way (a record with `baseHours`; an old static one stays as it is) and comes back updated.
 * With `kinId`, the daily health draws run too, deterministic per Kin and day; without it (nextChanges' look ahead,
 * many tests) nothing is drawn, so a projection can never make the Kin ill.
 * @param {{ values: Object<string, number>, state: Partial<Engine>, from: Date, to: Date, profile: Profile, tz: string,
 *   health: { condition: string, stage: string }|null, kinId?: string|null, frozenHealth?: boolean }} input
 * `frozenHealth` (a scene replay, events.js): the health given holds for the whole span (no progress, no draws).
 * `healthMarks`: a real run's health changes (condition or stage) with their times, so a replay can follow them.
 * @returns {{ values: Object<string, number>, state: Partial<Engine>, events: Event[], health: object|null, healthMarks: Array<{ at: string, health: object|null }> }}
 */
export function simulate({ values: start, state: start2, from, to, profile, tz, health: startHealth = null, kinId = null, frozenHealth = false }) {
  const values = { ...start };
  const state = { ...start2 };
  const events = [];
  let health = startHealth || null;
  const healthMarks = [];
  const healthKey = (x) => (x ? `${x.condition}:${x.stage}` : '');
  let lastKey = healthKey(health);
  const markHealth = (atMs) => {
    if (!kinId || healthKey(health) === lastKey) return;
    lastKey = healthKey(health);
    healthMarks.push({ at: new Date(atMs).toISOString(), health });
  };
  let rolls = null;
  const rollsOf = (day) => {
    if (!rolls || rolls.day !== day) rolls = { day, ...healthRolls(kinId, day) };
    return rolls;
  };
  const ids = Object.keys(values);
  const end = Math.min(to.getTime(), from.getTime() + MAX_GAP_H * 3600e3);
  // The cycle of each day, read from the persisted state as it is (a day turn can change it: the cache is cleared).
  const phases = new Map();
  const cycleAt = (d) => {
    const k = dayKey(d, tz);
    if (!phases.has(k)) phases.set(k, cycleView(state.cycleState || null, profile, k));
    return phases.get(k);
  };
  // The day the engine last ran in; one more than a day after `from` is not believed (see advance), so the
  // forward-only turns below can never freeze.
  const fromDay = dayKey(from, tz);
  let curDay = state.day && daysBetween(fromDay, state.day) <= 1 ? state.day : fromDay;

  let stepDay = fromDay;
  let limit = Math.min(from.getTime() + STEP_MS, end);
  for (let t = from.getTime(); t < end;) {
    const limitDate = new Date(limit);
    const limitDay = dayKey(limitDate, tz);
    const midnight = limitDay > stepDay ? startOfDay(limitDate, tz).getTime() : limit;
    const stepEnd = midnight > t ? midnight : limit;
    const dt = stepEnd - t;
    const hours = dt / 3600e3;
    const mid = new Date(t + dt / 2);

    // Midnight rollover: every day crossed gets its daily work, in order.
    // Only forward: a clock that went back never runs an already-processed day again.
    if (stepDay > curDay) {
      health = newDay({ day: stepDay, state, health, profile, kinId, at: startOfDay(new Date(t), tz) });
      markHealth(t);
      curDay = stepDay;
      phases.clear();
    }
    // Keep milliseconds exact across partial steps and save/reload while retaining the stored unit.
    state.dayTrackedMin = (Math.round((state.dayTrackedMin || 0) * 60000) + dt) / 60000;

    // Track Energy=0 start at step entry if already 0
    if (!state.asleep && values.energy !== undefined && uiVal(values.energy) === 0 && !state.zeroEnergySince) {
      state.zeroEnergySince = new Date(t).toISOString();
    }

    let schedAsleep = isAsleep(mid, profile, tz);
    // After a nap past its ceiling, the Kin goes to bed later by the time slept past it.
    if (schedAsleep && !state.asleep && (state.bedtimeDelayMin || 0) > 0 && minutesSinceBedtime(mid, profile, tz) < state.bedtimeDelayMin) {
      schedAsleep = false;
    }
    // The first activation's "awake" inside the sleep window holds for 2 hours, not the whole night.
    if (state.awakeOverride && !state.awakeOverrideUntil) state.awakeOverrideUntil = new Date(t + AWAKE_OVERRIDE_MS).toISOString();
    if (state.awakeOverride && (!schedAsleep || t >= Date.parse(state.awakeOverrideUntil))) { state.awakeOverride = false; state.awakeOverrideUntil = null; }
    // Sweat dries and dirt fades with nothing in the chat to clear them (the value of Hygiene stays as it is).
    if (state.soilState && state.soilState !== 'clean') {
      if (!state.soilSince) state.soilSince = new Date(t).toISOString();
      if (t - Date.parse(state.soilSince) >= (SOIL_LASTS_H[state.soilState] || 4) * 3600e3) { state.soilState = 'clean'; state.soilSince = null; }
    }
    let asleep = Boolean(state.asleep);
    if (!asleep) {
      if (schedAsleep && !state.awakeOverride) {
        asleep = true;
        state.sleepSource = values.energy !== undefined && uiVal(values.energy) === 0 ? 'exhaustion' : 'schedule';
      } else if (state.zeroEnergySince && t - Date.parse(state.zeroEnergySince) >= EXHAUSTION_AFTER_MS) {
        asleep = true;
        state.sleepSource = 'exhaustion';
        state.awakeOverride = false;
        state.awakeOverrideUntil = null;
      }
    } else {
      const sleptMin = state.sleepSince ? (t - Date.parse(state.sleepSince)) / 60000 : 0;
      if (state.sceneMainUntil) {
        // A main sleep whose end the scene stated (events.js): neither the schedule nor the scene's own rules wake it
        // before then; after it, awake unless the schedule's window holds.
        if (t >= Date.parse(state.sceneMainUntil)) {
          state.sceneMainUntil = null;
          if (schedAsleep) state.sleepSource = 'schedule';
          else asleep = false;
        }
      } else if (state.sleepSource === 'exhaustion') {
        // Fix E-1: ignore schedule wake-up until >= 3h slept AND energy >= 35
        if (sleptMin >= 180 && uiVal(values.energy ?? 0) >= 35) {
          if (schedAsleep) state.sleepSource = 'schedule';
          else asleep = false;
        }
      } else if (state.sleepSource === 'scene') {
        const napOver = state.sceneWakeAt && t >= Date.parse(state.sceneWakeAt);
        if (napOver && schedAsleep) { state.sleepSource = 'schedule'; state.sceneWakeAt = null; }
        else if (!schedAsleep && (napOver || sleptMin >= 480 || uiVal(values.energy ?? 0) >= 95)) asleep = false;
      } else {
        asleep = schedAsleep;
      }
    }

    const cyc = cycleAt(mid);
    const phase = cyc ? cyc.fx : null;
    if (asleep && !state.asleep) beginSleep(state, values, t, { health, phase, profile });
    else if (!asleep && state.asleep) endSleep(state, values, t, events);
    state.asleep = asleep;

    // Asleep inside the crash window, sleep absorbs that share of the loan; awake, the rest is felt as Energy.
    const crashShare = activeCaffeineCrashRate(state, t, dt);
    const caffeineCrashRate = asleep ? 0 : crashShare;
    const inWorkSchedule = !asleep && isWorking(mid, profile, tz);
    const moment = { asleep, sleepQuality: state.sleepQuality ?? 1, values, health, phase, nausea: Boolean(cyc && cyc.nausea), profile, state, at: mid, tz, inWorkSchedule, caffeineCrashRate };

    // Fix G4: keep full IEEE-754 float inside the step loop
    const next = {};
    for (const id of ids) {
      next[id] = clamp(values[id] + rateOf(id, moment).perHour * hours, 0, 100);
    }
    Object.assign(values, next);

    // The live Social gain goes into the social session's ledger, so a session reported for the same time adds only
    // what the live gain has not already given (applySocialActivity credits target − credited).
    if (!asleep && values.social !== undefined && interactionPhase(state, mid.getTime()) === 'active') {
      const sess = state.socialSession;
      const alive = Boolean(sess && sess.updatedAt && t - Date.parse(sess.updatedAt) <= 45 * 60000);
      const credited = Math.min(SESSION_POINTS.long, (alive ? sess.credited || 0 : 0) + SOCIAL_LIVE_GAIN * hours);
      state.socialSession = { credited, updatedAt: new Date(t + dt).toISOString() };
    }

    if (state.caffeineCrashAt && t + dt >= Date.parse(state.caffeineCrashAt) + 1.5 * 3600e3 && crashShare === 0) {
      state.caffeineLoan = 0; state.caffeineCrashAt = null;
    }
    if (crashShare > 0) {
      state.caffeineLoan = Math.max(0, (state.caffeineLoan || 0) - crashShare * hours);
      if (state.caffeineLoan <= 1e-6) { state.caffeineLoan = 0; state.caffeineCrashAt = null; }
    }

    // Real-time alcohol clearance (-0.9 / h, awake or asleep)
    if ((state.alcoholUnits || 0) > 0) {
      state.alcoholUnits = Math.max(0, round(state.alcoholUnits - 0.9 * hours, 6));
    }
    if ((state.alcoholUnits || 0) === 0 && state.alcoholAt && (t + dt) - Date.parse(state.alcoholAt) > 16 * 3600e3) {
      state.alcoholPeakUnits = 0;
    }

    // Update continuous threshold timestamps using uiVal(v)
    const stepEndIso = new Date(t + dt).toISOString();
    if (values.hunger !== undefined) {
      if (uiVal(values.hunger) < 30) { if (!state.starvingSince) state.starvingSince = stepEndIso; }
      else state.starvingSince = null;
    }
    if (values.thirst !== undefined) {
      if (uiVal(values.thirst) < 30) { if (!state.dehydratedSince) state.dehydratedSince = stepEndIso; }
      else state.dehydratedSince = null;
    }
    if (values.energy !== undefined) {
      if (!asleep && uiVal(values.energy) === 0) { if (!state.zeroEnergySince) state.zeroEnergySince = stepEndIso; }
      else state.zeroEnergySince = null;
    }
    if (values.fun !== undefined) state.lowFunSince = uiVal(values.fun) < 15 ? (state.lowFunSince || stepEndIso) : null;
    if (values.social !== undefined) state.lowSocialSince = uiVal(values.social) < 15 ? (state.lowSocialSince || stepEndIso) : null;
    if (values.solitude !== undefined) state.lowSolitudeSince = uiVal(values.solitude) < 15 ? (state.lowSolitudeSince || stepEndIso) : null;
    if (values.mental !== undefined) state.lowMentalSince = uiVal(values.mental) < 15 ? (state.lowMentalSince || stepEndIso) : null;
    if (values.desire !== undefined) state.highDesireSince = uiVal(values.desire) < 15 ? (state.highDesireSince || stepEndIso) : null;

    if (interactionPhase(state, t + dt) === 'alone') state.inSocialSince = null;

    const extremeBladder = (state.alcoholUnits || 0) >= 5.5 || Boolean(health && health.condition === 'stomach');
    if (profile.bladderAccidents && extremeBladder && values.bladder !== undefined) {
      accident(values, state, t + dt, events);
    } else {
      state.bladderZeroSince = null;
    }

    // Health moves on: the illness's progress, then (healthy, in a real run) the day's one headache and allergy check.
    if (frozenHealth) {
      // a replay: the health as it was then, given by the caller
    } else if (health) {
      const speed = recoverySpeed({ asleep, state, values, health, atMs: t + dt });
      const moved = advanceHealth(health, hours, speed);
      if (moved.cured && INFECTIONS.indexOf(health.condition) >= 0 && kinId) state.immuneUntil = immuneUntilAfter(kinId, stepDay);
      health = moved.health;
    } else if (kinId) {
      const at = new Date(t + dt);
      const atMs = t + dt;
      if (state.headacheDay !== stepDay) {
        const triggers = headacheTriggers({ asleep, state, atMs });
        if (triggers) {
          state.headacheDay = stepDay;
          const overtraining = Boolean(state.overtrainedAt) && atMs - Date.parse(state.overtrainedAt) <= 72 * 3600e3;
          health = maybeHeadache({ rolls: rollsOf(stepDay), triggers, overtraining, profile, at });
        }
      }
      if (!health && profile.allergies && state.allergyDay !== stepDay && minutesOfDay(mid, tz) >= rollsOf(stepDay).allergyAtMin) {
        state.allergyDay = stepDay;
        health = maybeAllergy({ rolls: rollsOf(stepDay), profile, at });
      }
    }
    markHealth(t + dt);
    t = stepEnd;
    stepDay = limitDay;
    if (t === limit) limit = Math.min(limit + STEP_MS, end);
  }

  // A run that ends right on midnight turns the day now, so the next run never skips that day's work.
  if (end > from.getTime() && dayKey(new Date(end), tz) > curDay) {
    const endDay = dayKey(new Date(end), tz);
    health = newDay({ day: endDay, state, health, profile, kinId, at: startOfDay(new Date(end), tz) });
    markHealth(end);
    curDay = endDay;
  }

  for (const id of ids) values[id] = round(values[id], 6);
  if (state.caffeineLoan) state.caffeineLoan = round(state.caffeineLoan, 6);
  state.day = curDay;
  return { values, state, events, health, healthMarks };
}

/**
 * A sleep that starts at `t` (ms): the quality worked out at bedtime, the clocks of this sleep. `state.sleepSource`
 * is set by the caller (the schedule, exhaustion, or the scene). Mutates `state` (and sets it asleep).
 * @param {Partial<Engine>} state @param {Object<string, number>} values @param {number} t
 * @param {{ health: { condition: string, stage: string }|null, phase: string|null, profile: Profile }} at
 */
export function beginSleep(state, values, t, { health, phase, profile }) {
  state.sleepQuality = bedtimeQuality({
    values, health, phase, profile,
    caffeineAt: state.caffeineAt, alcoholAt: state.alcoholAt, alcoholUnits: state.alcoholUnits,
    shock: shockActive(state.relationships, t), at: new Date(t),
  });
  state.sleepSince = new Date(t).toISOString();
  state.sleepStartEnergy = values.energy ?? null;
  state.zeroEnergySince = null;
  state.bedtimeDelayMin = 0; // used up by this sleep, however it came
  state.asleep = true;
}

/**
 * A sleep that ends at `t` (ms): the wake event, the awake clock, last night's hours and quality, the hangover.
 * Mutates `state` (and sets it awake) and `values`; pushes the wake event to `events`.
 * @param {Partial<Engine>} state @param {Object<string, number>} values @param {number} t @param {Event[]} events
 */
export function endSleep(state, values, t, events) {
  const wakeAt = new Date(t);
  const sinceMs = state.sleepSince ? Date.parse(state.sleepSince) : t;
  const sleptMs = Math.max(0, t - sinceMs);
  const sleptMin = Math.round(sleptMs / 60000);
  events.push(wakeEvent(state, values, wakeAt));
  // A nap (a scene sleep with a wake time) that ran past the ceiling was real sleep: the night starts later.
  // It is counted as sleep below like any other (3 h or more resets the awake clock and the caffeine doses), but
  // last night's hours and quality stay what they were: the notes say "slept N h last night".
  const nap = state.sleepSource === 'scene' && Boolean(state.sceneWakeAt);
  // A nap is remembered (events.js): another one starting within 30 min continues it, under the same ceiling.
  if (nap) { state.lastNapEndAt = wakeAt.toISOString(); state.lastNapSince = state.sleepSince || wakeAt.toISOString(); }
  if (nap && sleptMin > NAP_CEILING_MIN) {
    state.bedtimeDelayMin = Math.min(MAX_BEDTIME_DELAY_MIN, sleptMin - NAP_CEILING_MIN);
  }

  if (sleptMin >= 180) {
    state.awakeSince = wakeAt.toISOString();
    if (!nap) state.lastSleepHours = round(sleptMin / 60, 2);
    state.caffeineLoan = 0;
    state.caffeineCrashAt = null;
    state.caffeineDosesSinceSleep = 0;
  } else if (state.awakeSince) {
    const shifted = Math.min(t, Date.parse(state.awakeSince) + 2 * sleptMs);
    state.awakeSince = new Date(shifted).toISOString();
  } else {
    state.awakeSince = wakeAt.toISOString();
  }

  // Fix T-3: Hangover scheduled on wake after >= 2h sleep with session peak >= 3.5u
  if (sleptMin >= 120) {
    if ((state.alcoholPeakUnits || 0) >= 3.5) {
      const soberMs = (state.alcoholUnits || 0) >= 0.8 ? (((state.alcoholUnits || 0) - 0.8) / 0.9) * 3600e3 : 0;
      state.hungoverUntil = new Date(t + soberMs + 5 * 3600e3).toISOString();
      if (values.thirst !== undefined) values.thirst = clamp(values.thirst - 15, 0, 100);
      if (values.mental !== undefined) values.mental = Math.min(values.mental, HANGOVER_MENTAL_MAX);
      state.alcoholPeakUnits = 0;
    } else {
      state.alcoholPeakUnits = round(state.alcoholUnits || 0, 6);
    }
  }

  // Last night's main sleep, for health: only a sleep on the profile's schedule (a collapse that ran into the night
  // became one); a daytime collapse from exhaustion or a nap in the chat is not a night's sleep.
  if (state.sleepSource === 'schedule') state.lastNightSleepHours = round(sleptMin / 60, 2);
  if (!nap) state.lastSleepQuality = state.sleepQuality ?? state.lastSleepQuality ?? null;
  state.sleepQuality = null;
  state.sleepSince = null;
  state.sleepStartEnergy = null;
  state.sleepSource = null;
  state.sceneWakeAt = null;
  state.sceneMainUntil = null;
  state.asleep = false;
}

/** A sleep that ends: "Slept 7 h 30 min" with what it gave Energy. */
function wakeEvent(state, values, at) {
  const since = state.sleepSince ? Date.parse(state.sleepSince) : at.getTime();
  const min = Math.round((at.getTime() - since) / 60000);
  const h = Math.floor(min / 60);
  const length = min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const quality = state.sleepQuality === null ? '' : state.sleepQuality >= 1 ? ' · slept well' : ' · restless';
  const gained = state.sleepStartEnergy === null || values.energy === undefined ? 0 : Math.round(values.energy - state.sleepStartEnergy);
  const where = state.sleepSource === 'exhaustion' ? 'from exhaustion' : state.sleepSource === 'scene' ? 'in the chat' : 'on the profile’s schedule';
  return { need: 'energy', at: at.toISOString(), what: `Slept ${length}${quality}`, where, delta: gained };
}

/** Bladder at 0 for over 30 minutes when allowed and Very drunk or stomach illness: Bladder 100, Hygiene 20. */
function accident(values, state, t, events) {
  if (uiVal(values.bladder) > 0) { state.bladderZeroSince = null; return; }
  if (!state.bladderZeroSince) { state.bladderZeroSince = new Date(t).toISOString(); return; }
  if (t - Date.parse(state.bladderZeroSince) < ACCIDENT_AFTER_MS) return;
  values.bladder = 100;
  if (values.hygiene !== undefined) values.hygiene = Math.min(values.hygiene, 20);
  state.soilState = 'dirty';
  state.soilSince = new Date(t).toISOString(); // dirt from now, even if sweat was older
  state.bladderZeroSince = null;
  events.push({ need: 'bladder', at: new Date(t).toISOString(), what: 'An accident', where: 'the bladder gave out', delta: 0 });
}

// ------------------------------------------------------------ looking ahead

const RANK = { ok: 0, mild: 1, moderate: 2, strong: 3 };
const CAN_RECOVER = new Set(['energy', 'solitude', 'mental']);

/**
 * The next band change of each need if nothing external refills it (sleep and solo quiet time do): { text, at } or null.
 * Fix G5: updates `from[id] = Math.min(from[id], r)` on each step so post-sleep drops are never missed.
 */
// The look ahead is a projection: it passes no kinId (no draws) and drops the health each step returns, so the illness
// stays as it is now for the 48 h and nothing it works out is ever saved.
export function nextChanges({ values, state, now, profile, tz, health }) {
  const out = {};
  const ids = Object.keys(values);
  const from = Object.fromEntries(ids.map((id) => [id, RANK[bandOf(values[id])]]));
  for (const id of ids) out[id] = null;
  let left = ids.filter((id) => from[id] < RANK.strong || CAN_RECOVER.has(id));
  let v = values;
  let s = state;
  for (let t = now.getTime(); left.length && t < now.getTime() + LOOKAHEAD_H * 3600e3; t += STEP_MS) {
    ({ values: v, state: s } = simulate({ values: v, state: s, from: new Date(t), to: new Date(t + STEP_MS), profile, tz, health }));
    for (const id of left) {
      const r = RANK[bandOf(v[id])];
      if (r < from[id]) from[id] = r;
      else if (r > from[id]) out[id] = { text: factOf(id, v[id]), at: new Date(t + STEP_MS).toISOString() };
    }
    left = left.filter((id) => !out[id] && (from[id] < RANK.strong || CAN_RECOVER.has(id)));
  }
  return out;
}

/** The need's state at `now` as the screen shows it: the rate it drops at (0 while it rises or pauses) and why. */
export function describeRate(id, moment) {
  const { perHour, factors } = rateOf(id, moment);
  return { rate: perHour < 0 ? round(-perHour, 1) : 0, factors };
}
