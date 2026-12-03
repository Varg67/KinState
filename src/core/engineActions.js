// Scene actions, ingestion, session crediting, and cross-need side-effects extracted from src/core/engine.js.
// Pure: no Node, no clock of its own, zero circular imports into engine.js.
import { uiVal } from './needs.js';
import { dayKey } from './time.js';
import { oneLine } from './screenState.js';
import { recordIntimacy, recordPregnancyTest } from './cycle.js';
import { addDayExercise, soreWindow } from './physical.js';

export const STAGE_STRENGTH = { start: 0.5, peak: 1, recovery: 0.5 };
export const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const stageStrength = (stage) => (Object.prototype.hasOwnProperty.call(STAGE_STRENGTH, stage) ? STAGE_STRENGTH[stage] : 1);
export const strength = (mult, stage) => 1 + (mult - 1) * stageStrength(stage);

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

export const APPETITE_MULT = { light: 0.8, normal: 1.0, 'big-eater': 1.25 };
export const ALCOHOL_TOLERANCE_MULT = { 'doesnt-drink': 1.0, lightweight: 1.3, average: 1.0, 'high-tolerance': 0.75 };
export const MODE_SOCIAL = { text: 0.7, call: 1.0, in_person: 1.0, group: 1.0 };
export const TONE_SOCIAL = { warm: 1.2, casual: 0.7, tense: 0.2 };

/** What sweat and dirt take from Hygiene (the first activation uses the same), and how long each is told. */
export const SWEAT_HYGIENE = 20;
export const DIRT_HYGIENE = 22;
export const SOIL_LASTS_H = { sweaty: 4, dirty: 12 };

/** A workout's Energy cost by intensity, and its after-effects on the Hunger and Thirst rates. */
export const EXERCISE_ENERGY = { light: 8, moderate: 15, intense: 25 };
export const EXERCISE_FOCUSES = ['cardio', 'general', 'strength'];
export const POST_WORKOUT_MULT = 1.25;
export const POST_WORKOUT_THIRST_H = 2;
export const POST_WORKOUT_HUNGER_H = 2.5;
const EXERCISE_THIRST = 15;
const EXERCISE_MENTAL = 10;

/** The live Social gain's multiplier: mode × tone × 0.7 in person while unwashed or sweaty. */
export function socialLiveMult(s, values) {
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
  const str = Object.prototype.hasOwnProperty.call(STANDARD_DRINKS, alcohol) ? alcohol : 'light';
  const strengthKey = type === 'alcoholic' ? str : 'none';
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
 * The cycle side of a scene: an intimacy act with protection info (`protected: true|false`, and `pillMissed` only when
 * the scene says a pill was missed) may conceive, and a pregnancy test tells a pregnancy there is.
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
 * hygiene and bathroom, then the meal, then drinks, then ONE dominant activity: intimacy, else exercise, else fun and
 * social. Every gate on a gain reads the values from before the turn.
 */
export function applySceneEvents({ values, state, profile, health = null, events = [], at, kinId = null, tz = 'UTC' }) {
  const snapshot = { ...values };
  const applied = [];
  const of = (kind) => events.filter((e) => e && e.kind === kind);

  const intimacy = of('intimacy')[0];
  const exercise = of('exercise').find((e) => Object.prototype.hasOwnProperty.call(EXERCISE_ENERGY, e.intensity));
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
