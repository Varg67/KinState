// One engine for the eight needs (spec, sections 2 and 6): each need is a configuration of the same rule,
//   rate now = base rate × trait × health × cycle × sleep;   value = clamp(value − rate × hours, 0, 100)
// and what is special about a need lives in the links between them (Desire slows down when Energy is low).
// Time passes in steps of 5 minutes, so the hours asleep and awake are each counted at their own rate, a bedtime in
// the middle of a long gap is noticed, and the next band change can be found by stepping forward. Pure: no Node.
import { NEEDS, CONDITIONS, CYCLE_PHASES, bandOf, factOf } from './needs.js';
import { minutesOfDay, clockMinutes, dayKey, daysBetween } from './time.js';

/** @import { Profile } from './state.js' */

export const STEP_MIN = 5;
const STEP_MS = STEP_MIN * 60000;
/** A longer gap than this (the app was off) is counted as this long: every need has long reached 0 by then. */
export const MAX_GAP_H = 14 * 24;
/** How far ahead the next band change is looked for. */
export const LOOKAHEAD_H = 48;

/**
 * Each need (spec, section 6): `rate` is what it loses per hour awake; `asleep` multiplies it while the Kin sleeps
 * (0: paused). Energy is the exception: asleep it rises `sleepGain` per hour times the sleep quality. `cap`: how many
 * notes about this need may go to the Kin in a day (spec, section 4.4).
 */
export const NEED_RULES = {
  hunger: { rate: 10, asleep: 0.5, cap: 12 },
  thirst: { rate: 9, asleep: 0.33, cap: 15 },
  energy: { rate: 5, sleepGain: 10, cap: 8 },
  bladder: { rate: 15, asleep: 0.3, cap: 6 },
  hygiene: { rate: 3, asleep: 0.5, cap: 4 },
  fun: { rate: 4, asleep: 0, cap: 4 },
  social: { rate: 4, asleep: 0, cap: 6 },
  desire: { rate: 3, asleep: 0, cap: 4 },
};

/** Desire's rate comes from the profile's libido; none turns Desire off (it is not tracked at all). */
export const LIBIDO_RATES = { none: 0, low: 1.5, medium: 3, high: 5 };

/** The needs a Kin has: all eight, or seven when its libido is none. */
export function needIdsFor(profile) {
  return NEEDS.map((n) => n.id).filter((id) => id !== 'desire' || LIBIDO_RATES[profile.libido] > 0);
}

// ------------------------------------------------------------ what changes a rate

/** Health (spec, section 7). At the start and in recovery the effects are half as strong (×1.3 becomes ×1.15). */
const HEALTH_EFFECTS = {
  cold: { energy: 1.3 },
  flu: { energy: 1.6, hunger: 0.6, fun: 1.3 },
  stomach: { thirst: 1.5, bladder: 1.5 },
  allergy: { energy: 1.2 },
};
const STAGE_STRENGTH = { start: 0.5, peak: 1, recovery: 0.5 };
const SICK_DESIRE = 0.3;

/** The cycle (spec, section 8). */
const CYCLE_EFFECTS = {
  period: { energy: 1.2, hygiene: 1.3, desire: 0.8 },
  fertile: { desire: 1.4 },
  pms: { hunger: 1.2 },
};

const TRAIT_EFFECTS = { 'big-eater': { label: 'Big eater', need: 'hunger', mult: 1.25 } };
const PERSONALITY_SOCIAL = { introvert: 0.6, extrovert: 1.3 };
const LOW_ENERGY_DESIRE = { below: 30, mult: 0.5 };

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const timesText = (m) => `× ${round(m)}`;
const rateText = (n) => `${round(n, 1)} / h`;
const strength = (mult, stage) => 1 + (mult - 1) * (STAGE_STRENGTH[stage] ?? 1);

/**
 * The moment's body, as the rates need it.
 * @typedef {{ asleep: boolean, sleepQuality: number, values: Object<string, number>, health: { condition: string, stage: string }|null,
 *   phase: string|null, profile: Profile }} Moment
 */

/**
 * The rate of one need at a moment: `perHour` (negative when it drops, positive when it rises: Energy asleep) and the
 * factors that explain it, as the need detail shows them ("Base rate 10 / h", "PMS × 1.2", "Now 12 / h").
 * @param {string} id
 * @param {Moment} m
 */
export function rateOf(id, m) {
  const rule = NEED_RULES[id];
  if (id === 'energy' && m.asleep) {
    const gain = rule.sleepGain * m.sleepQuality;
    return { perHour: gain, factors: [
      { label: 'Asleep: sleep refills', value: `+${rateText(rule.sleepGain)}` },
      { label: 'Sleep quality', value: timesText(m.sleepQuality) },
      { label: 'Now', value: `+${rateText(gain)}` },
    ] };
  }
  const base = id === 'desire' ? LIBIDO_RATES[m.profile.libido] || 0 : rule.rate;
  const factors = [{ label: id === 'desire' ? `Base rate (${m.profile.libido} libido)` : 'Base rate', value: rateText(base) }];
  let rate = base;
  const apply = (label, mult) => { if (mult !== 1) { rate *= mult; factors.push({ label, value: timesText(mult) }); } };

  for (const t of m.profile.traits) if (TRAIT_EFFECTS[t] && TRAIT_EFFECTS[t].need === id) apply(TRAIT_EFFECTS[t].label, TRAIT_EFFECTS[t].mult);
  if (id === 'social' && PERSONALITY_SOCIAL[m.profile.personality]) apply(m.profile.personality === 'introvert' ? 'Introvert' : 'Extrovert', PERSONALITY_SOCIAL[m.profile.personality]);
  if (m.health) {
    const effect = (HEALTH_EFFECTS[m.health.condition] || {})[id];
    if (effect) apply(CONDITIONS[m.health.condition], strength(effect, m.health.stage));
    if (id === 'desire') apply(CONDITIONS[m.health.condition], strength(SICK_DESIRE, m.health.stage));
  }
  const cycle = m.phase && (CYCLE_EFFECTS[m.phase] || {})[id];
  if (cycle) apply(CYCLE_PHASES[m.phase], cycle);
  if (id === 'desire' && m.values.energy < LOW_ENERGY_DESIRE.below) apply('Energy below 30', LOW_ENERGY_DESIRE.mult);

  if (id === 'energy') factors.push({ label: 'Awake', value: timesText(1) });
  else if (m.asleep) { rate *= rule.asleep; factors.push({ label: 'Asleep', value: rule.asleep ? timesText(rule.asleep) : 'paused' }); }
  else factors.push({ label: rule.asleep ? `Awake (asleep × ${rule.asleep})` : 'Awake (paused asleep)', value: timesText(1) });
  factors.push({ label: 'Now', value: rateText(rate) });
  return { perHour: -rate, factors };
}

// ------------------------------------------------------------ sleep, from the profile's schedule

/** Whether the profile's sleep schedule (on the person's clock) has the Kin asleep at `date`. */
export function isAsleep(date, profile, tz) {
  const from = clockMinutes(profile.sleepFrom);
  const to = clockMinutes(profile.sleepTo);
  if (from === to) return false;
  const m = minutesOfDay(date, tz);
  return from < to ? m >= from && m < to : m >= from || m < to;
}

/** Sleep quality, worked out at bedtime (spec, section 6.3): the multipliers add up, never below 0.6. */
export const QUALITY_FLOOR = 0.6;
const RECENT_DRINK_H = 6;
export function bedtimeQuality({ values, health, phase, profile, caffeineAt, alcoholAt, at }) {
  let q = 1;
  const within = (iso) => iso && at.getTime() - Date.parse(iso) <= RECENT_DRINK_H * 3600e3;
  if (profile.traits.includes('light-sleeper')) q *= 0.85;
  if (values.bladder !== undefined && values.bladder < 30) q *= 0.85;
  if (health) q *= 0.8;
  if (values.hunger !== undefined && values.hunger < 15) q *= 0.85;
  if (within(caffeineAt)) q *= 0.85;
  if (within(alcoholAt)) q *= 0.85;
  if (phase === 'period') q *= 0.9;
  return round(Math.max(QUALITY_FLOOR, q));
}

// ------------------------------------------------------------ the cycle, from the calendar

/**
 * The cycle on the person's calendar day of `date` (spec, section 8): period on days 1 to 5, the fertile window
 * around ovulation (14 days before the end: days 10 to 16 of 28), PMS in the last 5 days. Null when the profile has
 * no cycle, the pill pauses it, or the last period is unknown.
 * @returns {{ phase: 'period'|'fertile'|'pms'|'none', day: number, length: number }|null}
 */
export function cycleOn(date, profile, tz) {
  if (!profile.cycle || profile.pill || !profile.lastPeriod) return null;
  const length = profile.cycleLength;
  const since = daysBetween(profile.lastPeriod, dayKey(date, tz));
  const day = (((since % length) + length) % length) + 1;
  const ovulation = length - 14;
  let phase = 'none';
  if (day <= 5) phase = 'period';
  else if (day >= ovulation - 4 && day <= ovulation + 2) phase = 'fertile';
  else if (day > length - 5) phase = 'pms';
  return { phase, day, length };
}

// ------------------------------------------------------------ passing time

/**
 * What the engine keeps between runs, besides the values.
 * @typedef {{ asleep: boolean, sleepQuality: number|null, sleepSince: string|null, sleepStartEnergy: number|null,
 *   bladderZeroSince: string|null, caffeineAt: string|null, alcoholAt: string|null }} EngineState
 * @typedef {{ need: string, at: string, what: string, where: string, delta: number }} Event  a refill the engine made
 */

const ACCIDENT_AFTER_MS = 30 * 60000;

/**
 * Lets time pass from `from` to `to`: every need moves at its rate of each 5-minute step, asleep or awake. Returns
 * the new values and state, and what happened on the way (a night's sleep, an accident if the profile allows them).
 * @param {{ values: Object<string, number>, state: EngineState, from: Date, to: Date, profile: Profile, tz: string,
 *   health: { condition: string, stage: string }|null }} input
 * @returns {{ values: Object<string, number>, state: EngineState, events: Event[] }}
 */
export function simulate({ values: start, state: start2, from, to, profile, tz, health }) {
  const values = { ...start };
  const state = { ...start2 };
  const events = [];
  const ids = Object.keys(values);
  const end = Math.min(to.getTime(), from.getTime() + MAX_GAP_H * 3600e3);
  const phases = new Map();
  const phaseAt = (d) => {
    const k = dayKey(d, tz);
    if (!phases.has(k)) { const c = cycleOn(d, profile, tz); phases.set(k, c ? c.phase : null); }
    return phases.get(k);
  };
  for (let t = from.getTime(); t < end; t += STEP_MS) {
    const dt = Math.min(STEP_MS, end - t);
    const mid = new Date(t + dt / 2);
    const asleep = isAsleep(mid, profile, tz);
    const phase = phaseAt(mid);
    if (asleep && !state.asleep) {
      state.sleepQuality = bedtimeQuality({ values, health, phase, profile, caffeineAt: state.caffeineAt, alcoholAt: state.alcoholAt, at: new Date(t) });
      state.sleepSince = new Date(t).toISOString();
      state.sleepStartEnergy = values.energy ?? null;
    } else if (!asleep && state.asleep) {
      events.push(wakeEvent(state, values, new Date(t)));
      state.sleepQuality = null; state.sleepSince = null; state.sleepStartEnergy = null;
    }
    state.asleep = asleep;
    const moment = { asleep, sleepQuality: state.sleepQuality ?? 1, values, health, phase, profile };
    const hours = dt / 3600e3;
    const next = {};
    for (const id of ids) next[id] = clampExact(values[id] + rateOf(id, moment).perHour * hours);
    Object.assign(values, next);
    if (profile.bladderAccidents && values.bladder !== undefined) accident(values, state, t + dt, events);
  }
  return { values, state, events };
}

const clampExact = (v) => round(Math.min(100, Math.max(0, v)), 4);

/** A night that ends: "Slept 7 h 30 min" with what it gave Energy, on the profile's schedule. */
function wakeEvent(state, values, at) {
  const since = state.sleepSince ? Date.parse(state.sleepSince) : at.getTime();
  const min = Math.round((at.getTime() - since) / 60000);
  const h = Math.floor(min / 60);
  const length = min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const quality = state.sleepQuality === null ? '' : state.sleepQuality >= 1 ? ' · slept well' : ' · restless';
  const gained = state.sleepStartEnergy === null || values.energy === undefined ? 0 : Math.round(values.energy - state.sleepStartEnergy);
  return { need: 'energy', at: at.toISOString(), what: `Slept ${length}${quality}`, where: 'on the profile’s schedule', delta: gained };
}

/** Bladder at 0 for over 30 minutes, when the profile allows accidents (off by default): Bladder 100, Hygiene 20. */
function accident(values, state, t, events) {
  if (values.bladder > 0) { state.bladderZeroSince = null; return; }
  if (!state.bladderZeroSince) { state.bladderZeroSince = new Date(t).toISOString(); return; }
  if (t - Date.parse(state.bladderZeroSince) < ACCIDENT_AFTER_MS) return;
  values.bladder = 100;
  if (values.hygiene !== undefined) values.hygiene = Math.min(values.hygiene, 20);
  state.bladderZeroSince = null;
  events.push({ need: 'bladder', at: new Date(t).toISOString(), what: 'An accident', where: 'the bladder gave out', delta: 0 });
}

// ------------------------------------------------------------ looking ahead

const RANK = { ok: 0, mild: 1, moderate: 2, strong: 3 };

/**
 * The next band change of each need if nothing refills it (sleep does, on the schedule): { text, at } with the words
 * of the band it falls into ("Starving"), or null when it is already at the bottom or does not fall within 48 h.
 */
export function nextChanges({ values, state, now, profile, tz, health }) {
  const out = {};
  const ids = Object.keys(values);
  const from = Object.fromEntries(ids.map((id) => [id, RANK[bandOf(values[id])]]));
  for (const id of ids) out[id] = null;
  let left = ids.filter((id) => from[id] < RANK.strong);
  let v = values;
  let s = state;
  for (let t = now.getTime(); left.length && t < now.getTime() + LOOKAHEAD_H * 3600e3; t += STEP_MS) {
    ({ values: v, state: s } = simulate({ values: v, state: s, from: new Date(t), to: new Date(t + STEP_MS), profile, tz, health }));
    for (const id of left) {
      if (RANK[bandOf(v[id])] > from[id]) out[id] = { text: factOf(id, v[id]), at: new Date(t + STEP_MS).toISOString() };
    }
    left = left.filter((id) => !out[id]);
  }
  return out;
}

/** The need's state at `now` as the screen shows it: the rate it drops at (0 while it rises or pauses) and why. */
export function describeRate(id, moment) {
  const { perHour, factors } = rateOf(id, moment);
  return { rate: perHour < 0 ? round(-perHour, 1) : 0, factors };
}
