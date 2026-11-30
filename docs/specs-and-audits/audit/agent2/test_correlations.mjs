#!/usr/bin/env node
/**
 * KinState — Multi-Need Correlation & Dynamical Systems Stress Suite (Section 11 Audit)
 * Agent 2: Dynamical Systems & Multi-Variable Simulation Auditor
 *
 * Implements the full 10-Need Refinement Spec (Sections 1–11) in 5-minute steps,
 * cross-checking against KinState 0.2.0 (`needs.js`, `engine.js`, `notes.js`, `program.js`),
 * and numerically testing all 6 stress scenarios + verifying proposed fixes.
 */

import assert from 'node:assert/strict';

// Dynamically load 0.2.0 reference modules when run from disk in scratch/audit/agent2/
let ref020 = null;
try {
  const [needsMod, notesMod, engineMod] = await Promise.all([
    import(new URL('../../KinState/src/core/needs.js', import.meta.url)),
    import(new URL('../../KinState/src/core/notes.js', import.meta.url)),
    import(new URL('../../KinState/src/core/engine.js', import.meta.url)),
  ]);
  ref020 = { ...needsMod, ...notesMod, ...engineMod };
} catch {
  // Fallback exact 0.2.0 implementations when executed via stdin
  const NEEDS_020 = [
    { id: 'hunger', label: 'Hunger', facts: ['Hungry', 'Starving', 'Sick with hunger'] },
    { id: 'thirst', label: 'Thirst', facts: ['Thirsty', 'Very thirsty', 'Dizzy with thirst'] },
    { id: 'energy', label: 'Energy', facts: ['Tired', 'Exhausted', 'Falling asleep'] },
    { id: 'bladder', label: 'Bladder', facts: ['Needs the bathroom', 'Needs to go badly', 'At the limit'] },
    { id: 'hygiene', label: 'Hygiene', facts: ['Needs a shower', 'Feeling dirty', 'Smelly'] },
    { id: 'fun', label: 'Fun', facts: ['Needs a distraction', 'Long without fun', 'Days with nothing to do'] },
    { id: 'social', label: 'Social', facts: ['Wants company', 'Misses people', 'Isolated'] },
    { id: 'desire', label: 'Desire', facts: ['Desire a bit high', 'High desire', 'Very high desire'] },
  ];
  const clampValue = (v) => Math.min(100, Math.max(0, Number.isFinite(Number(v)) ? Number(v) : 0));
  const bandOf = (v) => {
    const r = Math.round(clampValue(v));
    return r >= 50 ? 'ok' : r >= 30 ? 'mild' : r >= 15 ? 'moderate' : 'strong';
  };
  const needOf = (id) => NEEDS_020.find((n) => n.id === id) || null;
  const factOf = (id, v) => {
    const n = needOf(id), b = bandOf(v);
    return !n || b === 'ok' ? 'Fine' : n.facts[{ mild: 0, moderate: 1, strong: 2 }[b]];
  };
  const toldFact = (id, v) => (id === 'bladder' && Math.round(v) >= 30 ? 'Fine' : factOf(id, v));
  const bodyNote = ({ needs, note, bladderToldAt, now }) => {
    const facts = NEEDS_020.filter((n) => needs[n.id]).map((n) => ({
      id: n.id,
      value: needs[n.id].value,
      fact: toldFact(n.id, needs[n.id].value),
      before: needs[n.id].told ? needs[n.id].told.text : 'Fine',
    }));
    const changed = facts.filter((f) => f.fact !== f.before);
    const causes = changed.filter((f) => {
      const n = needs[f.id];
      if (n.updatesMax !== null && n.updatesToday >= n.updatesMax) return false;
      if (f.id === 'bladder' && f.fact !== 'Fine' && bladderToldAt && now.getTime() - Date.parse(bladderToldAt) < 30 * 60000) return false;
      return true;
    });
    const pressing = facts.filter((f) => f.fact !== 'Fine');
    const older = !note || now.getTime() - Date.parse(note.at) >= 150 * 60000;
    const renew = Boolean(note) && pressing.length > 0 && older;
    if (!causes.length && !renew) return null;
    const text = pressing.length
      ? `[body] ${pressing.map((f) => `${needOf(f.id).label}: ${f.fact.toLowerCase()} (${Math.round(f.value)})`).join(' · ')}`
      : `[body] Nothing pressing: every need is fine.`;
    return { text, causes: causes.map((f) => f.id), changed: changed.map((f) => f.id) };
  };
  ref020 = { NEEDS: NEEDS_020, clampValue, bandOf, needOf, factOf, toldFact, bodyNote };
}

// ============================================================================
// REFINED 10-NEED SPECIFICATION MODEL (SECTIONS 1–11)
// ============================================================================

const STEP_MIN = 5;
const STEP_H = STEP_MIN / 60;
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const REFINED_NEEDS = [
  { id: 'hunger', label: 'Hunger', cap: 12, facts: ['hungry', 'starving', 'sick with hunger'] },
  { id: 'thirst', label: 'Thirst', cap: 15, facts: ['thirsty', 'very thirsty', 'dizzy with thirst'] },
  { id: 'energy', label: 'Energy', cap: 8, facts: ['tired', 'exhausted', 'falling asleep'] },
  { id: 'bladder', label: 'Bladder', cap: 6, facts: ['needs the bathroom', 'needs to go badly', 'at the limit'] },
  { id: 'hygiene', label: 'Hygiene', cap: 4, facts: ['needs a shower', 'feeling dirty', 'smelly'] },
  { id: 'fun', label: 'Fun', cap: 4, facts: ['needs a distraction', 'restless, hasn\'t done anything fun in a while', 'seriously bored, craving something engaging'] },
  { id: 'social', label: 'Social', cap: 6, facts: ['wants company', 'misses people, hasn\'t had real company in a while', 'feeling isolated'] },
  { id: 'solitude', label: 'Solitude', cap: 4, facts: ['could use some quiet space', 'socially drained, needs alone time', 'overstimulated, really needs to be alone'] },
  { id: 'mental', label: 'Mental', cap: 4, facts: ['head feels a bit tired, could use a short break', 'mentally drained, hard to concentrate', 'mentally fried, can\'t focus or process much right now'] },
  { id: 'desire', label: 'Desire', cap: 4, facts: ['desire a bit high', 'high desire', 'very high desire'] },
];

const RANK = { ok: 0, mild: 1, moderate: 2, strong: 3 };
const PHYSIOLOGICAL_STRONG_IDS = new Set(['hunger', 'thirst', 'energy', 'bladder']);
const SECONDARY_MILD_IDS = new Set(['fun', 'social', 'solitude', 'desire']);

function bandOfSpec(value) {
  const v = Math.round(clamp(value, 0, 100));
  if (v >= 50) return 'ok';
  if (v >= 30) return 'mild';
  if (v >= 15) return 'moderate';
  return 'strong';
}

/**
 * Band with upward hysteresis (`upwardDeadband`, e.g. +3 points):
 * Dropping into a worse band happens immediately at 49 / 29 / 14.
 * Recovering into a better band requires clearing 49+d / 29+d / 14+d (e.g. 52 / 32 / 17 for d=3).
 */
function bandWithHysteresis(value, prevBand = 'ok', deadband = 3) {
  const v = Math.round(clamp(value, 0, 100));
  const raw = bandOfSpec(v);
  if (RANK[raw] >= RANK[prevBand]) return raw; // worsening or unchanged: immediate
  // Improving: check if it cleared each threshold + deadband
  let b = prevBand;
  if (b === 'strong' && v >= 15 + deadband) b = 'moderate';
  if (b === 'moderate' && v >= 30 + deadband) b = 'mild';
  if (b === 'mild' && v >= 50 + deadband) b = 'ok';
  return b;
}

function alcoholBand(units) {
  if (units >= 5.5) return 'very_drunk';
  if (units >= 3.5) return 'drunk';
  if (units >= 2.0) return 'tipsy';
  if (units >= 0.8) return 'buzzed';
  return 'sober';
}

function defaultProfile(overrides = {}) {
  return {
    appetite: 'normal',         // light (0.8) | normal (1.0) | big-eater (1.25)
    alcoholTolerance: 'average',// lightweight (1.3) | average (1.0) | high-tolerance (0.75)
    sleepTrait: 'normal',       // light-sleeper (0.85) | normal (1.0) | deep-sleeper (1.1)
    sleepFrom: '23:00',
    sleepTo: '07:00',
    workFrom: '09:00',
    workTo: '18:00',
    workLoad: 'moderate',       // light (1.1) | moderate (1.4) | heavy (1.7)
    cognitiveResilience: 'normal', // sensitive (1.2) | normal (1.0) | resilient (0.8)
    cleanliness: 'normal',      // neat (1.2) | normal (1.0) | relaxed (0.8)
    boredom: 'normal',          // restless (1.25) | normal (1.0) | easygoing (0.8)
    personality: 'neutral',     // introvert | neutral | extrovert
    fitness: 'normal',          // sedentary | normal | active | athletic
    libido: 'medium',           // none (0) | low (1.5) | medium (3.0) | high (5.0)
    age: 28,
    ...overrides,
  };
}

function createSimState(initialValues = {}, stateOverrides = {}) {
  const values = {
    hunger: 75, thirst: 75, energy: 85, bladder: 80, hygiene: 85,
    fun: 70, social: 70, solitude: 80, mental: 85, desire: 75,
    ...initialValues,
  };
  return {
    values,
    asleep: false,
    sleepSource: null,       // 'schedule' | 'scene' | 'exhaustion'
    sleepQuality: null,
    sleepSinceMs: null,
    awakeSinceMs: 0,
    zeroEnergyMs: 0,
    starvingMs: values.hunger < 30 ? 0 : 0,
    dehydratedMs: values.thirst < 30 ? 0 : 0,
    lowFunMs: 0,
    lowSocialMs: 0,
    lowDesireMs: 0,
    sweaty: false,
    mealProfile: 'balanced',
    mealProfileUntilMs: -1,
    heavyMealSluggishUntilMs: -1,
    stuffedUntilMs: -1,
    postWorkoutUntilMs: -1,
    alcoholUnits: 0,
    peakAlcoholSinceWake: 0,
    alcoholAtMs: null,
    alcoholDehydrateUntilMs: -1,
    hungoverUntilMs: -1,
    caffeineAtMs: null,
    caffeineCrashFromMs: -1,
    caffeineCrashUntilMs: -1,
    caffeineDosesToday: 0,
    caffeineDosesSinceSleep: 0,
    lastDayIndex: 0,
    refractoryUntilMs: -1,
    boringUntilMs: -1,
    // Scene context
    inScene: false,
    socialMode: 'none',      // 'none' | 'text' | 'in_person' | 'group'
    socialTone: 'none',      // 'none' | 'warm' | 'casual' | 'tense'
    intimateBond: false,     // solid relationship >= 60
    cognitiveMode: 'ordinary', // 'quiet_rest' | 'ordinary' | 'focused_work' | 'intense_strain'
    health: null,            // { condition, stage }
    phase: null,             // 'period' | 'fertile' | 'pms' | null
    events: [],
    ...stateOverrides,
  };
}

function isScheduleSleep(tMs, profile) {
  const toMin = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const from = toMin(profile.sleepFrom);
  const to = toMin(profile.sleepTo);
  const mod = ((Math.floor(tMs / 60000) % 1440) + 1440) % 1440;
  return from < to ? mod >= from && mod < to : mod >= from || mod < to;
}

function computeBedtimeQuality(sim, profile, tMs, options = {}) {
  const { usePeakAlcohol = false } = options;
  let q = 1.0;
  if (profile.sleepTrait === 'light-sleeper') q *= 0.85;
  if (profile.sleepTrait === 'deep-sleeper') q *= 1.10;
  const v = sim.values;
  if (v.bladder < 30) q *= 0.85;
  if (v.hunger < 15) q *= 0.85;
  if (sim.health) q *= 0.80;
  if (sim.caffeineAtMs !== null && tMs - sim.caffeineAtMs <= 6 * 3600e3) q *= 0.85;
  if (sim.alcoholAtMs !== null && tMs - sim.alcoholAtMs <= 6 * 3600e3) {
    const alcCheck = usePeakAlcohol ? Math.max(sim.alcoholUnits, sim.peakAlcoholSinceWake * 0.85) : sim.alcoholUnits;
    q *= alcCheck >= 3.5 ? 0.75 : 0.85;
  }
  if (sim.phase === 'period') q *= 0.90;
  return round(clamp(q, 0.60, 1.15), 2);
}

/**
 * Computes hourly rates for all 10 needs at moment `tMs`.
 * `options`:
 *   - stackWorkAndCognitive: if true, multiplies profile workLoad (1.7) * scene cognitiveMode (1.5/1.8) (tests spec ambiguity)
 *   - quietRestIgnoresBody: if true (literal spec 9.2), quiet_rest gives flat +10/h regardless of severe body pain/alcohol
 *   - sweatyBrakesDesire: if true (spec 5.4), `sweaty` alone brakes Desire x0.6; if false (spec 10.2), only Hygiene < 20
 *   - continuousSocialInScene: if true, applies continuous Social recharge in active interaction (+20/h * mode * tone * hygiene)
 *   - useRoundedThresholds: if true, aligns cross-need checks with Math.round(value) so UI & engine never disagree
 */
function computeRates(sim, profile, tMs, options = {}) {
  const {
    stackWorkAndCognitive = false,
    quietRestIgnoresBody = true,
    sweatyBrakesDesire = true,
    continuousSocialInScene = true,
    useRoundedThresholds = false,
  } = options;

  const val = (id) => (useRoundedThresholds ? Math.round(sim.values[id]) : sim.values[id]);
  const asleep = sim.asleep;
  const q = sim.sleepQuality ?? 1.0;
  const alcBand = alcoholBand(sim.alcoholUnits);
  const hungover = tMs < sim.hungoverUntilMs;
  const postWorkout = tMs < sim.postWorkoutUntilMs;
  const stuffed = tMs < sim.stuffedUntilMs;
  const starvingProlonged = val('hunger') < 15 || sim.starvingMs >= 3600e3;
  const dehydratedProlonged = val('thirst') < 15 || sim.dehydratedMs >= 3600e3;
  const hoursAwake = (tMs - sim.awakeSinceMs) / 3600e3;

  const rates = {};
  const details = {};

  // 1. HUNGER (1.2)
  {
    const mApp = { light: 0.8, normal: 1.0, 'big-eater': 1.25 }[profile.appetite] ?? 1;
    const mFit = { sedentary: 0.9, normal: 1.0, active: 1.15, athletic: 1.3 }[profile.fitness] ?? 1;
    const mPost = postWorkout ? 1.25 : 1.0;
    const mHealth = sim.health?.condition === 'flu' ? 0.6 : 1.0;
    const mCycle = sim.phase === 'pms' ? 1.2 : 1.0;
    const mFood = tMs < sim.mealProfileUntilMs ? ({ sugary: 1.2, balanced: 1.0, rich: 0.9 }[sim.mealProfile] ?? 1) : 1.0;
    const awakeDrop = clamp(10 * mApp * mFit * mPost * mHealth * mCycle * mFood, 5, 16);
    rates.hunger = -(awakeDrop * (asleep ? 0.5 : 1.0));
  }

  // 2. THIRST (2.2)
  {
    const mFit = { sedentary: 1.0, normal: 1.0, active: 1.1, athletic: 1.2 }[profile.fitness] ?? 1;
    const mPost = postWorkout ? 1.25 : 1.0;
    const mHealth = sim.health?.condition === 'stomach' ? 1.5 : sim.health?.condition === 'flu' ? 1.2 : 1.0;
    const mAlc = tMs < sim.alcoholDehydrateUntilMs ? 1.3 : 1.0;
    const awakeDrop = clamp(7 * mFit * mPost * mHealth * mAlc, 4, 14);
    rates.thirst = -(awakeDrop * (asleep ? 0.33 : 1.0));
  }

  // 3. ENERGY (3.2)
  if (asleep) {
    rates.energy = 10 * q;
  } else {
    let e = 5;
    if (sim.health?.condition === 'cold') e *= 1.3;
    if (sim.health?.condition === 'flu') e *= 1.6;
    if (sim.health?.condition === 'allergy') e *= 1.2;
    if (sim.health?.condition === 'headache') e *= 1.15;
    if (sim.phase === 'period') e *= 1.2;
    if (starvingProlonged) e *= 1.15;
    if (dehydratedProlonged) e *= 1.15;
    if (stuffed) e *= 1.15;
    if (tMs < sim.heavyMealSluggishUntilMs) e *= 1.1;
    if (hungover) e *= 1.25;
    e *= ({ sedentary: 1.1, normal: 1.0, active: 0.9, athletic: 0.85 }[profile.fitness] ?? 1);
    if (hoursAwake >= 18) e *= 1.25;
    if (tMs >= sim.caffeineCrashFromMs && tMs < sim.caffeineCrashUntilMs) e *= 1.2;
    rates.energy = -clamp(e, 3, 11);
  }

  // 4. BLADDER (4.2)
  {
    const mHealth = sim.health?.condition === 'stomach' ? 1.5 : 1.0;
    const awakeDrop = clamp(12 * mHealth, 8, 22);
    rates.bladder = -(awakeDrop * (asleep ? 0.3 : 1.0));
  }

  // 5. HYGIENE (5.2)
  {
    const mClean = { neat: 1.2, normal: 1.0, relaxed: 0.8 }[profile.cleanliness] ?? 1;
    const mCycle = sim.phase === 'period' ? 1.3 : 1.0;
    const mHealth = sim.health?.condition === 'flu' ? 1.25 : 1.0;
    const awakeDrop = clamp(3 * mClean * mCycle * mHealth, 1.5, 6);
    rates.hygiene = -(awakeDrop * (asleep ? 0.5 : 1.0));
  }

  // 6. FUN (6.2)
  if (asleep) {
    rates.fun = 0;
  } else {
    const mBore = { restless: 1.25, normal: 1.0, easygoing: 0.8 }[profile.boredom] ?? 1;
    const mHealth = sim.health?.condition === 'flu' ? 1.3 : 1.0;
    const mScene = tMs < sim.boringUntilMs ? 1.4 : 1.0;
    rates.fun = -clamp(4 * mBore * mHealth * mScene, 2, 8);
  }

  // 7. SOCIAL (7.2)
  if (asleep) {
    rates.social = 0;
  } else if (sim.socialMode !== 'none') {
    if (continuousSocialInScene) {
      const mMode = sim.socialMode === 'text' ? 0.7 : 1.0;
      const mTone = { warm: 1.2, casual: 0.7, tense: 0.2 }[sim.socialTone] ?? 0.7;
      const mHyg = (sim.socialMode === 'in_person' || sim.socialMode === 'group') && (val('hygiene') < 25 || sim.sweaty) ? 0.7 : 1.0;
      rates.social = 20 * mMode * mTone * mHyg;
    } else {
      rates.social = 0; // paused while interacting, waiting for discrete chunk
    }
  } else {
    const mPerf = { introvert: 0.6, neutral: 1.0, extrovert: 1.3 }[profile.personality] ?? 1;
    const sick = sim.health && ['cold', 'flu', 'stomach'].includes(sim.health.condition);
    const mCounter = sick || val('energy') < 20 ? 0.5 : 1.0;
    rates.social = -clamp(4 * mPerf * mCounter, 1.5, 7);
  }

  // 8. SOLITUDE (8.2)
  if (asleep) {
    rates.solitude = 10;
  } else if (sim.socialMode !== 'none') {
    const mMode = { text: 0.4, in_person: 1.0, call: 1.0, group: 1.6 }[sim.socialMode] ?? 1.0;
    const mPerf = { introvert: 1.5, neutral: 1.0, extrovert: 0.5 }[profile.personality] ?? 1.0;
    const mTone = sim.socialTone === 'tense' ? 1.5 : 1.0;
    const mIntim = sim.socialMode === 'in_person' && sim.socialTone !== 'tense' && sim.intimateBond ? 0.6 : 1.0;
    rates.solitude = -clamp(8 * mMode * mPerf * mTone * mIntim, 2, 20);
  } else {
    rates.solitude = 12;
  }

  // 9. MENTAL (9.2 & 9.3)
  let rawBodyDelta = 0;
  if (val('bladder') < 15) rawBodyDelta += 0.40;
  if (hungover) rawBodyDelta += 0.40;
  if (sim.health?.condition === 'flu') rawBodyDelta += 0.40;
  if (sim.health?.condition === 'headache') rawBodyDelta += 0.35;
  if (val('energy') < 30) rawBodyDelta += 0.30;
  if (['tipsy', 'drunk', 'very_drunk'].includes(alcBand)) rawBodyDelta += 0.30;
  if (starvingProlonged) rawBodyDelta += 0.25;
  if (dehydratedProlonged) rawBodyDelta += 0.25;
  if (val('solitude') < 15) rawBodyDelta += 0.25;
  if (sim.health?.condition === 'cold') rawBodyDelta += 0.15;
  if (sim.lowFunMs >= 3600e3 && val('fun') < 15) rawBodyDelta += 0.15;
  if (sim.lowSocialMs >= 3600e3 && val('social') < 15) rawBodyDelta += 0.15;
  if (sim.lowDesireMs >= 3600e3 && val('desire') < 15) rawBodyDelta += 0.15;
  if (val('hygiene') < 15) rawBodyDelta += 0.10;
  const mBody = Math.min(1.8, 1 + rawBodyDelta);
  details.mentalRawDelta = round(rawBodyDelta, 2);
  details.mentalBodyMult = round(mBody, 2);

  if (asleep) {
    rates.mental = 10 * q;
  } else if (sim.cognitiveMode === 'quiet_rest') {
    rates.mental = quietRestIgnoresBody ? 10 : round(10 / mBody, 2);
  } else {
    const mRes = { sensitive: 1.2, normal: 1.0, resilient: 0.8 }[profile.cognitiveResilience] ?? 1.0;
    const mWork = { light: 1.1, moderate: 1.4, heavy: 1.7 }[profile.workLoad] ?? 1.4;
    const mSceneCog = { ordinary: 1.0, focused_work: 1.5, intense_strain: 1.8 }[sim.cognitiveMode] ?? 1.0;
    const mTense = sim.socialTone === 'tense' ? 1.6 : 1.0;
    const mCog = stackWorkAndCognitive ? mWork * mSceneCog * mTense : Math.max(sim.cognitiveMode !== 'ordinary' ? mWork : 1.0, mSceneCog, mTense);
    const unclamped = 3.5 * mCog * mRes * mBody;
    details.mentalUnclampedDrop = round(unclamped, 2);
    rates.mental = -clamp(unclamped, 1.5, 14);
  }

  // 10. DESIRE (10.2)
  const baseLibido = { none: 0, low: 1.5, medium: 3.0, high: 5.0 }[profile.libido] ?? 3.0;
  if (asleep || baseLibido === 0 || tMs < sim.refractoryUntilMs) {
    rates.desire = 0;
  } else {
    const mAge = profile.age < 30 ? 1.15 : profile.age < 40 ? 1.0 : profile.age < 50 ? 0.9 : profile.age < 60 ? 0.75 : 0.6;
    let d = baseLibido * mAge;
    if (sim.phase === 'fertile') d *= 1.4;
    if (alcBand === 'buzzed' || alcBand === 'tipsy') d *= 1.2;
    if (alcBand === 'very_drunk' || hungover) d *= 0.3;
    if (val('energy') < 15) d *= 0.2;
    else if (val('energy') < 30) d *= 0.5;
    if (val('mental') < 25) d *= 0.5;
    if (sim.health) d *= 0.3;
    if (val('bladder') < 15) d *= 0.2;
    if (stuffed) d *= 0.7;
    if (val('hygiene') < 20 || (sweatyBrakesDesire && sim.sweaty)) d *= 0.6;
    rates.desire = -clamp(d, 0.3, 8);
  }

  return { rates, details };
}

/**
 * Advances simulation by `minutes` in 5-minute steps.
 * `options.buggyScheduleOverride`: reproduces 0.2.0 `engine.js` bug where `isAsleep(schedule)` overrides exhaustion/scene sleep!
 * `options.resetCaffeineAtMidnight`: reproduces spec bug where `caffeineDosesToday` resets at 00:00 during an all-nighter!
 * `options.hungoverChecksBedtimeOnly`: reproduces literal 2.4 bug where Hungover only checks alcoholUnits >= 3.5 at sleep onset!
 */
function stepMinutes(sim, profile, startMs, minutes, options = {}) {
  const {
    buggyScheduleOverride = false,
    resetCaffeineAtMidnight = true,
    hungoverChecksBedtimeOnly = true,
    enableHeadacheTrigger = false,
  } = options;

  let t = startMs;
  const end = startMs + minutes * 60000;
  while (t < end) {
    const dtMs = STEP_MIN * 60000;
    const midMs = t + dtMs / 2;
    const dayIdx = Math.floor(t / 86400000);
    if (dayIdx !== sim.lastDayIndex) {
      sim.lastDayIndex = dayIdx;
      if (resetCaffeineAtMidnight) sim.caffeineDosesToday = 0;
    }

    // Determine sleep state
    let nextAsleep = sim.asleep;
    const schedAsleep = isScheduleSleep(midMs, profile);
    if (buggyScheduleOverride) {
      // Exact 0.2.0 engine.js behavior: schedule unconditionally dictates asleep!
      nextAsleep = sim.inScene && !sim.asleep ? false : schedAsleep;
    } else {
      if (sim.asleep) {
        if (sim.sleepSource === 'exhaustion') {
          // Stay asleep until at least 4h or Energy >= 50
          const sleptH = (t - sim.sleepSinceMs) / 3600e3;
          if (sleptH >= 4 && sim.values.energy >= 50 && !schedAsleep) nextAsleep = false;
        } else if (sim.sleepSource === 'scene') {
          const sleptH = (t - sim.sleepSinceMs) / 3600e3;
          if (sleptH >= 6 && !schedAsleep) nextAsleep = false;
        } else if (!schedAsleep) {
          nextAsleep = false;
        }
      } else if (!sim.inScene && schedAsleep) {
        nextAsleep = true;
        sim.sleepSource = 'schedule';
      }
    }

    // Transitions
    if (nextAsleep && !sim.asleep) {
      sim.sleepQuality = computeBedtimeQuality(sim, profile, t, { usePeakAlcohol: !hungoverChecksBedtimeOnly });
      sim.sleepSinceMs = t;
      sim.sleptDrunk = hungoverChecksBedtimeOnly
        ? sim.alcoholUnits >= 3.5
        : (sim.alcoholUnits >= 3.5 || sim.peakAlcoholSinceWake >= 3.5);
      sim.events.push({ atMin: Math.round(t / 60000), type: 'sleep_start', source: sim.sleepSource, quality: sim.sleepQuality, alcAtBed: round(sim.alcoholUnits, 2) });
    } else if (!nextAsleep && sim.asleep) {
      const sleptMin = Math.round((t - sim.sleepSinceMs) / 60000);
      if (sim.sleptDrunk && sleptMin >= 120) {
        sim.hungoverUntilMs = t + 5 * 3600e3;
        sim.values.thirst = clamp(sim.values.thirst - 20, 0, 100); // dry mouth on waking hungover (2.4)
      }
      if (sleptMin >= 180) {
        sim.caffeineDosesSinceSleep = 0;
        sim.peakAlcoholSinceWake = sim.alcoholUnits;
      }
      sim.events.push({ atMin: Math.round(t / 60000), type: 'wake', sleptMin, energy: round(sim.values.energy, 1), hungover: t < sim.hungoverUntilMs });
      sim.sleepQuality = null;
      sim.sleepSinceMs = null;
      sim.sleepSource = null;
      sim.awakeSinceMs = t;
    }
    sim.asleep = nextAsleep;

    // Compute Jacobi step rates
    const { rates, details } = computeRates(sim, profile, t, options);
    sim.lastDetails = details;
    sim.lastRates = rates;

    const nextValues = {};
    for (const { id } of REFINED_NEEDS) {
      nextValues[id] = round(clamp(sim.values[id] + rates[id] * STEP_H, 0, 100), 4);
    }
    Object.assign(sim.values, nextValues);

    // Alcohol continuous metabolism (-0.9 / h, awake or asleep)
    if (sim.alcoholUnits > 0) {
      sim.alcoholUnits = round(Math.max(0, sim.alcoholUnits - 0.9 * STEP_H), 4);
    }

    // Duration timers
    sim.starvingMs = sim.values.hunger < 30 ? sim.starvingMs + dtMs : 0;
    sim.dehydratedMs = sim.values.thirst < 30 ? sim.dehydratedMs + dtMs : 0;
    sim.lowFunMs = sim.values.fun < 15 ? sim.lowFunMs + dtMs : 0;
    sim.lowSocialMs = sim.values.social < 15 ? sim.lowSocialMs + dtMs : 0;
    sim.lowDesireMs = sim.values.desire < 15 ? sim.lowDesireMs + dtMs : 0;

    // Exhaustion pass-out check (> 35 min at Energy == 0 while awake)
    if (!sim.asleep && Math.round(sim.values.energy) === 0) {
      sim.zeroEnergyMs += dtMs;
      if (sim.zeroEnergyMs >= 35 * 60000) {
        sim.asleep = true;
        sim.sleepSource = 'exhaustion';
        sim.sleepQuality = computeBedtimeQuality(sim, profile, t + dtMs, { usePeakAlcohol: !hungoverChecksBedtimeOnly });
        sim.sleepSinceMs = t + dtMs;
        sim.zeroEnergyMs = 0;
        sim.events.push({ atMin: Math.round((t + dtMs) / 60000), type: 'exhaustion_passout', hoursAwake: round((t + dtMs - sim.awakeSinceMs) / 3600e3, 2) });
      }
    } else {
      sim.zeroEnergyMs = 0;
    }

    // Optional Subsystem 2 `headache` trigger (C2.2: dehydration, sleep lack >=18h, or intense mental strain < 20)
    if (enableHeadacheTrigger && !sim.health && !sim.asleep) {
      const hoursAwake = (t - sim.awakeSinceMs) / 3600e3;
      if ((hoursAwake >= 18 && sim.values.mental < 25) || (sim.dehydratedMs >= 2 * 3600e3 && sim.values.mental < 20)) {
        sim.health = { condition: 'headache', stage: 'peak' };
        sim.events.push({ atMin: Math.round((t + dtMs) / 60000), type: 'headache_triggered', energy: round(sim.values.energy, 1), mental: round(sim.values.mental, 1) });
      }
    }

    t += dtMs;
  }
  return end;
}

// Discrete event helpers
function drinkEvent(sim, profile, tMs, { amount = 'glass', type = 'regular', alcoholStrength = 'none', diminishingCaffeine = false }) {
  const volMap = { sip: 10, glass: 30, bottle: 60, large: 100 };
  const bladMap = { sip: -3, glass: -10, bottle: -20, large: -35 };
  const hydMult = type === 'regular' ? 1.0 : type === 'caffeinated' ? 0.8 : alcoholStrength === 'strong' ? 0 : 0.3;
  const diuretic = type === 'caffeinated' || type === 'alcoholic' ? 1.5 : 1.0;

  sim.values.thirst = clamp(sim.values.thirst + volMap[amount] * hydMult, 0, 100);
  sim.values.bladder = clamp(sim.values.bladder + bladMap[amount] * diuretic, 0, 100);

  if (type === 'caffeinated') {
    const baseCaf = { sip: 5, glass: 10, bottle: 15, large: 15 }[amount] ?? 10;
    const doseCount = diminishingCaffeine === 'since_sleep' ? sim.caffeineDosesSinceSleep : sim.caffeineDosesToday;
    const mult = diminishingCaffeine ? ([1.0, 0.6, 0.25, 0][Math.min(3, doseCount)] ?? 0) : 1.0;
    if (!sim.asleep) {
      sim.values.energy = clamp(sim.values.energy + baseCaf * mult, 0, 100);
      sim.values.mental = clamp(sim.values.mental + 5 * mult, 0, 100);
    }
    sim.caffeineDosesToday += 1;
    sim.caffeineDosesSinceSleep += 1;
    sim.caffeineAtMs = tMs;
    sim.caffeineCrashFromMs = tMs + 4 * 3600e3;
    sim.caffeineCrashUntilMs = tMs + 5.5 * 3600e3;
  }

  if (type === 'alcoholic') {
    const alcTable = {
      light: { sip: 0.2, glass: 0.8, bottle: 1.5, large: 3.0 },
      medium: { sip: 0.25, glass: 1.2, bottle: 4.0, large: 6.0 },
      strong: { sip: 0.4, glass: 1.5, bottle: 2.5, large: 2.5 },
    };
    const rawUnits = alcTable[alcoholStrength]?.[amount] ?? 1.0;
    const tolMult = { lightweight: 1.3, average: 1.0, 'high-tolerance': 0.75 }[profile.alcoholTolerance] ?? 1.0;
    const emptyStomachMult = sim.values.hunger < 35 ? 1.3 : 1.0;
    const effective = round(rawUnits * tolMult * emptyStomachMult, 3);
    sim.alcoholUnits = round(sim.alcoholUnits + effective, 3);
    sim.peakAlcoholSinceWake = Math.max(sim.peakAlcoholSinceWake, sim.alcoholUnits);
    sim.alcoholAtMs = tMs;
    sim.alcoholDehydrateUntilMs = tMs + 2.5 * 3600e3;
  }
}

function eatEvent(sim, tMs, { portion = 'normal', profile = 'balanced', hasHydratingDrink = false, fixedStuffedRule = false }) {
  const gainMap = { snack: 20, light: 40, normal: 60, heavy: 80 };
  const rawGain = gainMap[portion] ?? 60;
  const effGain = sim.health?.condition === 'stomach' ? rawGain * 0.5 : rawGain;
  const before = sim.values.hunger;
  const overflow = Math.max(0, before + effGain - 100);
  sim.values.hunger = clamp(before + effGain, 0, 100);
  sim.mealProfile = profile;
  sim.mealProfileUntilMs = tMs + (profile === 'sugary' ? 2 : 3) * 3600e3;
  if (profile === 'rich' || portion === 'heavy') sim.heavyMealSluggishUntilMs = tMs + 1.5 * 3600e3;

  const triggersStuffed = fixedStuffedRule
    ? (overflow >= 30 && (portion === 'heavy' || (portion === 'normal' && before >= 80)))
    : overflow >= 30;
  if (triggersStuffed) sim.stuffedUntilMs = tMs + 1.75 * 3600e3;

  if ((portion === 'normal' || portion === 'heavy') && !hasHydratingDrink) {
    sim.values.thirst = clamp(sim.values.thirst - 10, 0, 100);
  }
}

function exerciseEvent(sim, tMs, intensity = 'moderate') {
  const eDrop = { light: 8, moderate: 15, intense: 25 }[intensity] ?? 15;
  sim.values.energy = clamp(sim.values.energy - eDrop, 0, 100);
  sim.values.thirst = clamp(sim.values.thirst - 15, 0, 100);
  sim.values.hygiene = clamp(sim.values.hygiene - 15, 0, 100);
  sim.sweaty = true;
  sim.postWorkoutUntilMs = tMs + 2.5 * 3600e3;
  if (intensity === 'light' || intensity === 'moderate') {
    sim.values.mental = clamp(sim.values.mental + 10, 0, 100);
  }
}

// ============================================================================
// SCENARIO 1: PARTY NIGHT (INTROVERT VS EXTROVERT)
// ============================================================================
function runScenario1() {
  console.log('\n================================================================================');
  console.log('SCENARIO 1: Party Night (Introvert vs Extrovert) — 4h group party + 3 beers + dance + sleep');
  console.log('================================================================================');

  const results = {};
  for (const personality of ['introvert', 'extrovert']) {
    for (const hungoverFix of [false, true]) {
      const prof = defaultProfile({ personality, sleepFrom: '23:00', sleepTo: '07:00' });
      // Start at 21:00 (awake since 08:00 = 13h awake; showered at 19:30 -> Hygiene 95; Hunger = 32)
      const t21 = 21 * 3600e3;
      const sim = createSimState(
        { hunger: 32, thirst: 65, energy: 52, bladder: 85, hygiene: 95, fun: 48, social: 45, solitude: 82, mental: 68, desire: 55 },
        { awakeSinceMs: 8 * 3600e3, inScene: true, socialMode: 'group', socialTone: 'warm' }
      );

      let t = t21;
      // 21:00 - 21:30: arrive at party, Beer #1 (bottle, light alcohol = 1.5u * 1.3 empty stomach = 1.95u)
      t = stepMinutes(sim, prof, t, 30, { hungoverChecksBedtimeOnly: !hungoverFix });
      drinkEvent(sim, prof, t, { amount: 'bottle', type: 'alcoholic', alcoholStrength: 'light' });

      // 21:30 - 22:30: mingle + Beer #2 at 22:30
      t = stepMinutes(sim, prof, t, 60, { hungoverChecksBedtimeOnly: !hungoverFix });
      drinkEvent(sim, prof, t, { amount: 'bottle', type: 'alcoholic', alcoholStrength: 'light' });

      // 22:30 - 23:15: moderate dancing (+ Fun loved medium)
      t = stepMinutes(sim, prof, t, 45, { hungoverChecksBedtimeOnly: !hungoverFix });
      exerciseEvent(sim, t, 'moderate');
      // Fun loved medium (+20 * 1.5 = +30, modulated by Energy<20 / Mental<20 x0.6 and Solitude<15 x0.5)
      let funGain = 30;
      if (sim.values.energy < 20 || sim.values.mental < 20) funGain *= 0.6;
      if (sim.values.solitude < 15) funGain *= 0.5;
      sim.values.fun = clamp(sim.values.fun + funGain, 0, 100);
      sim.values.mental = clamp(sim.values.mental + 15, 0, 100);

      // Bathroom break when Bladder hits 0? First inspect raw Bladder right after Beer #2 + dancing!
      const bladderBeforeToilet = round(sim.values.bladder, 1);

      // 23:30: Beer #3 (still empty stomach!) — uses toilet right before Beer #3 if Bladder < 20
      t = stepMinutes(sim, prof, t, 15, { hungoverChecksBedtimeOnly: !hungoverFix });
      if (sim.values.bladder < 20) sim.values.bladder = 100;
      drinkEvent(sim, prof, t, { amount: 'bottle', type: 'alcoholic', alcoholStrength: 'light' });
      const peakAlc = sim.peakAlcoholSinceWake;

      // 23:30 - 01:00 (90 min): finish party & go home
      t = stepMinutes(sim, prof, t, 90, { hungoverChecksBedtimeOnly: !hungoverFix });
      const at01 = {
        values: Object.fromEntries(Object.entries(sim.values).map(([k, v]) => [k, round(v, 1)])),
        alcUnits: round(sim.alcoholUnits, 2),
        alcBand: alcoholBand(sim.alcoholUnits),
        sweaty: sim.sweaty,
      };

      // 01:00: goes home to sleep until 08:00 (7 hours) without showering or eating
      sim.inScene = false;
      sim.socialMode = 'none';
      sim.socialTone = 'none';
      sim.asleep = true;
      sim.sleepSource = 'scene';
      sim.sleepQuality = computeBedtimeQuality(sim, prof, t, { usePeakAlcohol: hungoverFix });
      sim.sleepSinceMs = t;
      sim.sleptDrunk = !hungoverFix ? sim.alcoholUnits >= 3.5 : (sim.alcoholUnits >= 3.5 || sim.peakAlcoholSinceWake >= 3.5);
      const bedQuality = sim.sleepQuality;
      t = stepMinutes(sim, prof, t, 7 * 60, { hungoverChecksBedtimeOnly: !hungoverFix });
      // Wake at 08:00
      if (sim.asleep) {
        if (sim.sleptDrunk) {
          sim.hungoverUntilMs = t + 5 * 3600e3;
          sim.values.thirst = clamp(sim.values.thirst - 20, 0, 100);
        }
        sim.asleep = false;
      }

      const key = `${personality}_${hungoverFix ? 'fixed' : 'literal'}`;
      results[key] = {
        bladderBeforeToilet,
        peakAlc: round(peakAlc, 2),
        at01,
        bedQuality,
        morning: {
          energy: round(sim.values.energy, 1),
          thirst: round(sim.values.thirst, 1),
          hunger: round(sim.values.hunger, 1),
          solitude: round(sim.values.solitude, 1),
          mental: round(sim.values.mental, 1),
          hungover: t < sim.hungoverUntilMs,
        },
      };
    }
  }

  console.log('Introvert (literal spec):', JSON.stringify(results.introvert_literal, null, 2));
  console.log('Extrovert (literal spec):', JSON.stringify(results.extrovert_literal, null, 2));
  console.log('Introvert (peak-alcohol hangover fix):', JSON.stringify(results.introvert_fixed.morning));

  // Verify key findings numerically
  assert(results.introvert_literal.peakAlc >= 3.5, '3 empty-stomach beers hit Drunk (>=3.5u) at peak');
  assert(results.introvert_literal.at01.alcUnits < 3.5, 'By 01:00 bedtime (90m after Beer #3), alcohol decayed below 3.5u into Tipsy');
  assert.equal(results.introvert_literal.morning.hungover, false, 'BUG PROVEN: Literal bedtime-only Drunk+ check misses hangover despite 5.85 gross units & 4.05 peak!');
  assert.equal(results.introvert_fixed.morning.hungover, true, 'FIX VERIFIED: Peak-alcohol tracking triggers hangover & morning dehydration!');
  assert(results.introvert_literal.at01.values.solitude < 15 && results.introvert_literal.at01.values.mental > 70,
    'BUG PROVEN: Introvert at 01:00 is Overstimulated (Solitude 5.2), Starving (0), Falling Asleep (14.9), Tipsy — yet Mental=71.7 (Fine) due to ungated +Mental party/dance bonuses!');
  assert(results.introvert_fixed.morning.hungover && results.introvert_fixed.morning.mental > 90,
    'BUG PROVEN: Waking Hungover has Mental=94.2 (Fine) because 7h sleep refilled Mental and Hungover only adds +0.40 decay (~9h to reach <50, after hangover expires)!');
  return results;
}

// ============================================================================
// SCENARIO 2: ALL-NIGHTER WORK CRUNCH (22h+ AWAKE)
// ============================================================================
function runScenario2() {
  console.log('\n================================================================================');
  console.log('SCENARIO 2: All-Nighter Work Crunch — 22h+ awake, heavy*sensitive, 3 coffees, skip dinner');
  console.log('================================================================================');

  const prof = defaultProfile({
    workLoad: 'heavy',            // x1.7
    cognitiveResilience: 'sensitive', // x1.2
    sleepFrom: '23:00',
    sleepTo: '07:00',
  });

  // Sub-test 2A: Compare Mental decay rates & m_corpo saturation
  const runCrunch = (opts) => {
    const start08 = 8 * 3600e3; // 08:00 Day 1
    const sim = createSimState(
      { hunger: 85, thirst: 80, energy: 95, bladder: 90, hygiene: 90, fun: 70, social: 65, solitude: 85, mental: 95, desire: 70 },
      { awakeSinceMs: start08, inScene: true, cognitiveMode: 'focused_work' }
    );
    let t = start08;
    // 13:00 (5h in): Lunch (normal meal + water) + toilet
    t = stepMinutes(sim, prof, t, 5 * 60, opts);
    eatEvent(sim, t, { portion: 'normal', profile: 'balanced', hasHydratingDrink: true });
    drinkEvent(sim, prof, t, { amount: 'glass', type: 'regular' });
    sim.values.bladder = 100;

    // 18:00 (10h awake): Skip dinner! Coffee #1 (bottle caffeinated) + switches to intense_strain at 20:00
    t = stepMinutes(sim, prof, t, 5 * 60, opts);
    drinkEvent(sim, prof, t, { amount: 'bottle', type: 'caffeinated', diminishingCaffeine: opts.diminishingMode });
    const afterCoffee1 = { hAwake: 10, energy: round(sim.values.energy, 1), mental: round(sim.values.mental, 1) };

    // 20:00 (12h awake): intense_strain begins
    t = stepMinutes(sim, prof, t, 2 * 60, opts);
    sim.cognitiveMode = 'intense_strain';
    sim.values.bladder = 100; // bathroom break

    // 22:30 (14.5h awake, 4.5h after Coffee #1 -> crash active!): Coffee #2 (bottle)
    t = stepMinutes(sim, prof, t, 150, opts);
    const at2230 = {
      hAwake: 14.5,
      energyBeforeCoffee2: round(sim.values.energy, 1),
      mental: round(sim.values.mental, 1),
      mentalDropPerH: round(-sim.lastRates.mental, 2),
      rawBodyDelta: sim.lastDetails.mentalRawDelta,
      mBody: sim.lastDetails.mentalBodyMult,
      unclampedMental: sim.lastDetails.mentalUnclampedDrop,
    };
    drinkEvent(sim, prof, t, { amount: 'bottle', type: 'caffeinated', diminishingCaffeine: opts.diminishingMode });

    // 01:30 Day 2 (17.5h awake — PAST MIDNIGHT!): Coffee #3 (bottle)
    t = stepMinutes(sim, prof, t, 180, opts);
    const dosesBeforeCoffee3 = { today: sim.caffeineDosesToday, sinceSleep: sim.caffeineDosesSinceSleep };
    const energyBeforeCoffee3 = sim.values.energy;
    drinkEvent(sim, prof, t, { amount: 'bottle', type: 'caffeinated', diminishingCaffeine: opts.diminishingMode });
    const coffee3Gain = round(sim.values.energy - energyBeforeCoffee3, 2);

    // Run until 08:30 Day 2 (24.5h from start) to observe exhaustion pass-out & post-07:00 schedule behavior!
    t = stepMinutes(sim, prof, t, 7 * 60, opts);

    return {
      afterCoffee1,
      at2230,
      dosesBeforeCoffee3,
      coffee3Gain,
      finalAt0830: {
        asleep: sim.asleep,
        energy: round(sim.values.energy, 1),
        mental: round(sim.values.mental, 1),
        hunger: round(sim.values.hunger, 1),
        thirst: round(sim.values.thirst, 1),
        health: sim.health,
      },
      events: sim.events,
    };
  };

  const buggyStacked = runCrunch({
    stackWorkAndCognitive: true,
    buggyScheduleOverride: true,
    resetCaffeineAtMidnight: true,
    diminishingMode: 'today',
    enableHeadacheTrigger: true,
  });

  const unstackedNoFix = runCrunch({
    stackWorkAndCognitive: false,
    buggyScheduleOverride: true,
    resetCaffeineAtMidnight: true,
    diminishingMode: 'today',
    enableHeadacheTrigger: true,
  });

  const fixedCrunch = runCrunch({
    stackWorkAndCognitive: false,
    buggyScheduleOverride: false,
    resetCaffeineAtMidnight: false,
    diminishingMode: 'since_sleep',
    enableHeadacheTrigger: false,
  });

  // Also check quiet_rest (+10/h) vs sleep (+10/h * 0.60 = +6.0/h) inversion!
  const sickExhausted = createSimState(
    { hunger: 8, thirst: 10, energy: 12, bladder: 10, mental: 20 },
    { asleep: false, cognitiveMode: 'quiet_rest', health: { condition: 'flu', stage: 'peak' }, hungoverUntilMs: 99999999 }
  );
  const awakeQuietRate = computeRates(sickExhausted, prof, 1000, { quietRestIgnoresBody: true }).rates.mental;
  sickExhausted.asleep = true;
  sickExhausted.sleepQuality = 0.60;
  const asleepPoorRate = computeRates(sickExhausted, prof, 1000).rates.mental;

  console.log('Stacked (1.7*1.8*1.2*1.8) + 0.2.0 schedule bug + midnight caffeine reset:', JSON.stringify({
    at2230: buggyStacked.at2230,
    dosesBeforeCoffee3: buggyStacked.dosesBeforeCoffee3,
    coffee3Gain: buggyStacked.coffee3Gain,
    events: buggyStacked.events,
  }, null, 2));
  console.log('Unstacked (max(1.7,1.8)*1.2*1.8) at 22:30:', JSON.stringify(unstackedNoFix.at2230));
  console.log('Fixed Crunch (since_sleep caffeine + exhaustion sleep lock):', JSON.stringify({
    dosesBeforeCoffee3: fixedCrunch.dosesBeforeCoffee3,
    coffee3Gain: fixedCrunch.coffee3Gain,
    events: fixedCrunch.events,
    finalAt0830: fixedCrunch.finalAt0830,
  }, null, 2));
  console.log(`Mental recovery paradox: awake quiet_rest = +${awakeQuietRate}/h vs asleep (q=0.60) = +${asleepPoorRate}/h!`);

  assert.equal(buggyStacked.at2230.mentalDropPerH, 14, 'Stacked work*cognitive hits 14/h ceiling');
  assert.equal(buggyStacked.coffee3Gain, 15, 'BUG PROVEN: Midnight reset gave Coffee #3 at 01:30 AM full +15 Energy (Dose #1)!');
  assert.equal(fixedCrunch.coffee3Gain, 3.75, 'FIX VERIFIED: since_sleep diminishing returns gave Coffee #3 only +3.75 Energy (x0.25)!');
  assert(awakeQuietRate > asleepPoorRate, 'BUG PROVEN: Awake quiet_rest (+10/h) recovers Mental 67% faster than sleeping (+6/h)!');
  return { buggyStacked, unstackedNoFix, fixedCrunch, awakeQuietRate, asleepPoorRate };
}

// ============================================================================
// SCENARIO 3: EVALUATION ORDER & SIMULTANEITY IN MULTI-BAR EVENTS & ROUNDING
// ============================================================================
function runScenario3() {
  console.log('\n================================================================================');
  console.log('SCENARIO 3: Evaluation Order & Simultaneity (Intimacy, Meal+Wine, Stuffed, Rounding)');
  console.log('================================================================================');

  // 3A. Intimacy evaluation order: Energy=28, Mental=16, Fun=40
  const applyIntimacyCostsFirst = () => {
    const v = { energy: 28, hygiene: 55, thirst: 45, mental: 16, fun: 40, desire: 12 };
    v.energy -= 12; // 16 (< 20!)
    v.hygiene -= 15;
    v.thirst -= 10;
    // Fun evaluated BEFORE Mental +15 and AFTER Energy -12:
    const funMult = (v.energy < 20 || v.mental < 20) ? 0.6 : 1.0;
    v.fun += 15 * funMult; // 40 + 9 = 49 (mild: Needs a distraction!)
    v.mental += 15; // 31
    v.desire = 100;
    return { ...v, funBand: bandOfSpec(v.fun) };
  };

  const applyIntimacySnapshot = () => {
    const start = { energy: 28, hygiene: 55, thirst: 45, mental: 16, fun: 40, desire: 12 };
    // Snapshot pre-event state OR treat intimacy (+15 Fun, +15 Mental) as fixed physiological release
    const v = {
      energy: clamp(start.energy - 12, 0, 100),
      hygiene: clamp(start.hygiene - 15, 0, 100),
      thirst: clamp(start.thirst - 10, 0, 100),
      mental: clamp(start.mental + 15, 0, 100),
      fun: clamp(start.fun + 15, 0, 100),
      desire: 100,
    };
    return { ...v, funBand: bandOfSpec(v.fun) };
  };

  // 3B. Intimacy scene triple-counting if periodic JSON emits intimacy + exercise:moderate + fun:loved + social:warm
  const tripleCountedScene = () => {
    const v = { energy: 60, hygiene: 70, thirst: 60, mental: 40, fun: 40 };
    // intimacy (-12E, -15HY, -10T, +15M, +15F) + exercise:moderate (-15E, -15HY, -15T, +10M) + fun:loved_medium (+30F, +15M) + social:warm (+8M)
    return {
      energyDelta: -12 - 15,
      hygieneDelta: -15 - 15,
      thirstDelta: -10 - 15,
      mentalDelta: +15 + 10 + 15 + 8,
      funDelta: +15 + 30,
      after: {
        energy: v.energy - 27,
        hygiene: v.hygiene - 30,
        thirst: v.thirst - 25,
        mental: v.mental + 48,
        fun: v.fun + 45,
      },
    };
  };

  // 3C. Dinner + Wine order of operations (Hunger = 25, normal meal +60, bottle of wine = 4.0u medium)
  const prof = defaultProfile();
  const simDrinkFirst = createSimState({ hunger: 25, thirst: 55 });
  drinkEvent(simDrinkFirst, prof, 0, { amount: 'bottle', type: 'alcoholic', alcoholStrength: 'medium' });
  eatEvent(simDrinkFirst, 0, { portion: 'normal', hasHydratingDrink: true });

  const simEatFirst = createSimState({ hunger: 25, thirst: 55 });
  eatEvent(simEatFirst, 0, { portion: 'normal', hasHydratingDrink: true });
  drinkEvent(simEatFirst, prof, 0, { amount: 'bottle', type: 'alcoholic', alcoholStrength: 'medium' });

  // 3D. Light meal at Hunger=92 triggering "stuffed (ate a heavy meal recently)"!
  const simLightSnack = createSimState({ hunger: 92 });
  eatEvent(simLightSnack, 1000, { portion: 'light', hasHydratingDrink: true, fixedStuffedRule: false });
  const lightMealTriggeredStuffed = simLightSnack.stuffedUntilMs > 1000;

  const simLightFixed = createSimState({ hunger: 92 });
  eatEvent(simLightFixed, 1000, { portion: 'light', hasHydratingDrink: true, fixedStuffedRule: true });
  const lightMealFixedStuffed = simLightFixed.stuffedUntilMs > 1000;

  // 3E. Float vs Math.round() boundary mismatch at 29.6 (Energy, Bladder)
  const sim296 = createSimState({ energy: 29.6, bladder: 29.6 });
  const uiBandEnergy = bandOfSpec(29.6); // Math.round(29.6) = 30 -> 'mild'
  const bladderNote020 = ref020.toldFact('bladder', 29.6); // Math.round(29.6) = 30 -> 'Fine'!
  const unroundedRates = computeRates(sim296, prof, 0, { useRoundedThresholds: false });
  const bedQ296 = computeBedtimeQuality(sim296, prof, 0); // 29.6 < 30 -> 0.85!

  const out = {
    intimacyCostsFirst: applyIntimacyCostsFirst(),
    intimacySnapshot: applyIntimacySnapshot(),
    tripleCountedScene: tripleCountedScene(),
    dinnerWine: {
      drinkFirstAlc: simDrinkFirst.alcoholUnits,
      drinkFirstBand: alcoholBand(simDrinkFirst.alcoholUnits),
      eatFirstAlc: simEatFirst.alcoholUnits,
      eatFirstBand: alcoholBand(simEatFirst.alcoholUnits),
    },
    lightMealAt92Stuffed: { literal: lightMealTriggeredStuffed, fixed: lightMealFixedStuffed },
    float296Mismatch: {
      rawValue: 29.6,
      displayedValue: Math.round(29.6),
      uiBand: uiBandEnergy,
      bladderToldFact: bladderNote020,
      bedtimeSleepQuality: bedQ296,
      mentalGotLowEnergyPenalty: unroundedRates.details.mentalRawDelta === 0.3,
    },
  };

  console.log(JSON.stringify(out, null, 2));
  assert.equal(out.intimacyCostsFirst.funBand, 'mild', 'Order-dependent bug drops post-intimacy Fun into mild (49)');
  assert.equal(out.intimacySnapshot.funBand, 'ok', 'Snapshot order keeps post-intimacy Fun in ok (55)');
  assert.equal(out.dinnerWine.drinkFirstAlc, 5.2, 'Drink-before-eat applies x1.3 empty stomach (5.2u)');
  assert.equal(out.dinnerWine.eatFirstAlc, 4.0, 'Eat-before-drink absorbs at fed rate (4.0u)');
  assert.equal(out.lightMealAt92Stuffed.literal, true, 'BUG PROVEN: Light meal at Hunger=92 triggers stuffed ("heavy meal")!');
  assert.equal(out.float296Mismatch.bladderToldFact, 'Fine', 'BUG PROVEN: Bladder 29.6 says Fine in notes.js while penalizing sleep x0.85!');
  return out;
}

// ============================================================================
// SCENARIO 4: SOCIAL <-> SOLITUDE MIRROR DYNAMICS
// ============================================================================
function runScenario4() {
  console.log('\n================================================================================');
  console.log('SCENARIO 4: Social <-> Solitude Mirror Dynamics (Introvert vs Neutral vs Extrovert)');
  console.log('================================================================================');

  const matrix = [];
  for (const personality of ['introvert', 'neutral', 'extrovert']) {
    const prof = defaultProfile({ personality });
    for (const [mode, tone] of [['text', 'casual'], ['text', 'tense'], ['in_person', 'warm'], ['in_person', 'tense'], ['group', 'casual'], ['group', 'tense']]) {
      const sim = createSimState(
        { social: 20, solitude: 56, hygiene: 22 },
        { inScene: true, socialMode: mode, socialTone: tone, sweaty: true }
      );
      const { rates } = computeRates(sim, prof, 0);
      stepMinutes(sim, prof, 0, 120); // 2 hours of this interaction
      matrix.push({
        personality,
        mode,
        tone,
        socialRateH: round(rates.social, 2),
        solitudeRateH: round(rates.solitude, 2),
        after2hSocial: round(sim.values.social, 1),
        after2hSolitude: round(sim.values.solitude, 1),
        bothBelow30: sim.values.social < 30 && sim.values.solitude < 30,
        bothPressingBelow50: sim.values.social < 50 && sim.values.solitude < 50,
      });
    }
  }

  // Afternoon oscillation trace: Extrovert in tense group meeting <-> short solo breaks
  const profExt = defaultProfile({ personality: 'extrovert' });
  const simOsc = createSimState({ social: 24, solitude: 52 }, { inScene: true });
  const trace = [];
  let t = 13 * 3600e3; // 13:00
  const blocks = [
    { min: 150, mode: 'group', tone: 'tense', label: '2.5h tense group meeting' },
    { min: 60, mode: 'none', tone: 'none', label: '1h alone break' },
    { min: 90, mode: 'group', tone: 'tense', label: '1.5h tense group follow-up' },
    { min: 60, mode: 'none', tone: 'none', label: '1h alone commute' },
  ];
  for (const b of blocks) {
    simOsc.socialMode = b.mode;
    simOsc.socialTone = b.tone;
    t = stepMinutes(simOsc, profExt, t, b.min);
    trace.push({
      label: b.label,
      social: round(simOsc.values.social, 1),
      socialBand: bandOfSpec(simOsc.values.social),
      solitude: round(simOsc.values.solitude, 1),
      solitudeBand: bandOfSpec(simOsc.values.solitude),
    });
  }

  const paradoxCases = matrix.filter((m) => m.bothPressingBelow50);
  const severeParadox = matrix.filter((m) => m.bothBelow30);
  console.log(`Simultaneous Social<50 & Solitude<50 cases: ${paradoxCases.length}/${matrix.length}`);
  console.log('Severe simultaneous Social<30 ("misses people") & Solitude<30 ("socially drained") cases:');
  console.log(JSON.stringify(severeParadox, null, 2));
  console.log('Afternoon oscillation trace (Extrovert):', JSON.stringify(trace, null, 2));

  assert(severeParadox.length > 0, 'PROVEN: Tense interactions trap Kin with BOTH Social<30 AND Solitude<30 simultaneously!');
  return { severeParadox, paradoxCasesCount: paradoxCases.length, trace };
}

// ============================================================================
// SCENARIO 5: BAND THRESHOLD FLAPPING & HYSTERESIS (49<->50, 29<->30)
// ============================================================================
function runScenario5() {
  console.log('\n================================================================================');
  console.log('SCENARIO 5: Band Threshold Flapping & Daily Cap Exhaustion (0.2.0 vs Hysteresis Fix)');
  console.log('================================================================================');

  // Trace Mental (cap = 4/day) hovering around 49 <-> 50 for 75 min, then crashing to 8 (strong: Mentally fried) later!
  const timeline = [
    { min: 0, mental: 51, label: 'Start ok (51)' },
    { min: 15, mental: 49, label: 'Ordinary chat (-2 -> 49 mild)' },
    { min: 30, mental: 51, label: 'Brief quiet pause (+2 -> 51 ok)' },
    { min: 45, mental: 49, label: 'Back to chat (-2 -> 49 mild)' },
    { min: 60, mental: 51, label: 'Sip of tea / quiet moment (+2 -> 51 ok)' },
    { min: 75, mental: 48, label: 'Work starts (48 mild)' },
    { min: 180, mental: 22, label: 'Heavy work (22 moderate: Mentally drained)' },
    { min: 270, mental: 8, label: 'Crisis crunch (8 strong: Mentally fried!)' },
  ];

  // Simulate exact 0.2.0 notes.js + program.js logic (using Fun cap=4 in 0.2.0 as exact proxy for cap=4 need)
  const state020 = {
    fun: { value: 51, told: null, updatesToday: 0, updatesMax: 4 },
  };
  let lastNote020 = null;
  const log020 = [];
  for (const step of timeline) {
    state020.fun.value = step.mental;
    const now = new Date(Date.UTC(2026, 10, 29, 9, 0) + step.min * 60000);
    const body = ref020.bodyNote({ needs: state020, note: lastNote020, bladderToldAt: null, now, tz: 'UTC' });
    if (body) {
      for (const id of body.changed) {
        state020[id] = {
          ...state020[id],
          told: { text: ref020.toldFact(id, state020[id].value), at: now.toISOString() },
          updatesToday: state020[id].updatesToday + (body.causes.includes(id) ? 1 : 0),
        };
      }
      lastNote020 = { text: body.text, at: now.toISOString() };
      log020.push({ min: step.min, val: step.mental, sent: true, updatesToday: state020.fun.updatesToday, note: body.text });
    } else {
      log020.push({ min: step.min, val: step.mental, sent: false, updatesToday: state020.fun.updatesToday, note: null });
    }
  }

  // Now simulate FIXED notes engine:
  // Fix 1: +3 upward hysteresis (enter mild <=49, exit mild->ok >=53; enter mod <=29, exit mod->mild >=33; enter strong <=14, exit >=18)
  // Fix 2: Charge `updatesToday` ONLY when entering a WORSE band than `lastChargedBand` (upward recovery to ok/mild costs 0!)
  // Fix 3: First entry into `strong` (0-14) is never silenced even if updatesToday reached updatesMax earlier!
  const stateFixed = {
    value: 51,
    rawBand: 'ok',
    lastChargedRank: 0,
    toldBand: 'ok',
    updatesToday: 0,
    updatesMax: 4,
  };
  const logFixed = [];
  for (const step of timeline) {
    stateFixed.value = step.mental;
    const nextBand = bandWithHysteresis(step.mental, stateFixed.rawBand, 3);
    stateFixed.rawBand = nextBand;
    const changed = nextBand !== stateFixed.toldBand;
    const worsenedNew = RANK[nextBand] > stateFixed.lastChargedRank;
    const emergencyBypass = nextBand === 'strong' && stateFixed.lastChargedRank < RANK.strong;
    const withinCap = stateFixed.updatesToday < stateFixed.updatesMax || emergencyBypass;
    const shouldSend = changed && (!worsenedNew || withinCap);
    if (shouldSend) {
      if (worsenedNew) {
        stateFixed.updatesToday += 1;
        stateFixed.lastChargedRank = RANK[nextBand];
      }
      if (nextBand === 'ok') stateFixed.lastChargedRank = 0; // reset once truly recovered (>= 53)
      stateFixed.toldBand = nextBand;
      logFixed.push({ min: step.min, val: step.mental, band: nextBand, sent: true, updatesToday: stateFixed.updatesToday });
    } else {
      logFixed.push({ min: step.min, val: step.mental, band: nextBand, sent: false, updatesToday: stateFixed.updatesToday });
    }
  }

  console.log('0.2.0 notes.js (Zero hysteresis + charges upward recovery):');
  console.log(JSON.stringify(log020, null, 2));
  console.log('Fixed notes.js (+3 upward hysteresis + downward-only charging):');
  console.log(JSON.stringify(logFixed, null, 2));

  assert.equal(log020.find((x) => x.min === 60).updatesToday, 4, 'BUG PROVEN: All 4/4 daily updates burned in 60 min of 49<->51 wobble!');
  assert.equal(log020.find((x) => x.min === 270).sent, false, 'BUG PROVEN: Crash to 8 (strong: Mentally fried) at min 270 is COMPLETELY SILENCED!');
  assert.equal(logFixed.find((x) => x.min === 60).updatesToday, 1, 'FIX VERIFIED: Only 1/4 update used during 49<->51 wobble!');
  assert.equal(logFixed.find((x) => x.min === 270).sent, true, 'FIX VERIFIED: Crash to 8 (strong) is delivered cleanly (3/4 updatesToday)!');
  return { log020, logFixed };
}

// ============================================================================
// SCENARIO 6: MASLOW HIERARCHY FILTER (11.4) VS `told` STATE & DAILY CAPS
// ============================================================================
function runScenario6() {
  console.log('\n================================================================================');
  console.log('SCENARIO 6: Maslow Hierarchy Filter (11.4) vs `notes.js` (`told` state & daily caps)');
  console.log('================================================================================');

  // Setup: Fun=42 (mild), Social=40 (mild), Desire=44 (mild), Bladder=22 (moderate) already told at t=0.
  // Step 1 (t=15m): Bladder drops 22 -> 8 (strong: At the limit!) — NOTE: within 30m BLADDER_GRACE_MIN of t=0!
  // Step 2 (t=35m): Bladder still 8 (past 30m grace -> sends strong Bladder note; Maslow hides mild Fun, Social, Desire).
  // Step 3 (t=45m): Solitude drops 52 -> 46 (mild) WHILE Bladder=8 is strong!
  // Step 4 (t=55m): Kin uses toilet -> Bladder goes 8 -> 100 (Fine)! What happens to Fun, Social, Desire, Solitude?

  const steps = [
    { min: 0, values: { bladder: 22, fun: 42, social: 40, solitude: 52, desire: 44 }, label: 'Initial: Bladder mod(22) + 3 mild secondary' },
    { min: 15, values: { bladder: 8, fun: 41, social: 39, solitude: 51, desire: 43 }, label: 'Bladder->8 (strong) INSIDE 30m Bladder grace!' },
    { min: 35, values: { bladder: 6, fun: 40, social: 38, solitude: 50, desire: 42 }, label: 'Bladder=6 AFTER 30m grace (Maslow active)' },
    { min: 45, values: { bladder: 5, fun: 39, social: 37, solitude: 46, desire: 41 }, label: 'Solitude->46 (mild) WHILE Maslow active' },
    { min: 55, values: { bladder: 100, fun: 38, social: 36, solitude: 45, desire: 40 }, label: 'Uses toilet: Bladder->100! Secondary unhide' },
  ];

  // --- TRAP 1: Maslow implemented inside `toldFact` (returns 'Fine' when suppressed) ---
  function simulateTrap1(bladderAtCap = false) {
    const needs = {
      bladder: { value: 22, told: null, updatesToday: bladderAtCap ? 5 : 0, updatesMax: 6 },
      fun: { value: 42, told: null, updatesToday: 0, updatesMax: 4 },
      social: { value: 40, told: null, updatesToday: 0, updatesMax: 6 },
      solitude: { value: 52, told: null, updatesToday: 0, updatesMax: 4 },
      desire: { value: 44, told: null, updatesToday: 0, updatesMax: 4 },
    };
    let bladderToldAt = null;
    const out = [];
    for (const s of steps) {
      for (const [k, v] of Object.entries(s.values)) needs[k].value = v;
      const now = new Date(Date.UTC(2026, 10, 29, 12, 0) + s.min * 60000);
      const hasStrongPhys = ['bladder'].some((id) => bandOfSpec(needs[id].value) === 'strong');
      const maslowFact = (id, val) => {
        if (id === 'bladder' && Math.round(val) >= 30) return 'Fine';
        const b = bandOfSpec(val);
        if (b === 'ok') return 'Fine';
        if (hasStrongPhys && SECONDARY_MILD_IDS.has(id) && b === 'mild') return 'Fine'; // <-- TRAP 1!
        return `${id}_${b}`;
      };
      const facts = Object.keys(needs).map((id) => ({
        id, value: needs[id].value, fact: maslowFact(id, needs[id].value), before: needs[id].told?.text ?? 'Fine',
      }));
      const changed = facts.filter((f) => f.fact !== f.before);
      const causes = changed.filter((f) => {
        if (needs[f.id].updatesToday >= needs[f.id].updatesMax) return false;
        if (f.id === 'bladder' && f.fact !== 'Fine' && bladderToldAt && now.getTime() - Date.parse(bladderToldAt) < 30 * 60000) return false;
        return true;
      });
      if (causes.length) {
        const pressing = facts.filter((f) => f.fact !== 'Fine');
        for (const f of changed) {
          needs[f.id].told = { text: f.fact, at: now.toISOString() };
          if (causes.some((c) => c.id === f.id)) needs[f.id].updatesToday += 1;
        }
        if (changed.some((f) => f.id === 'bladder') && maslowFact('bladder', needs.bladder.value) !== 'Fine') {
          bladderToldAt = now.toISOString();
        }
        out.push({
          min: s.min,
          causes: causes.map((c) => c.id),
          shown: pressing.map((p) => `${p.id}:${p.fact}`),
          funUpdates: needs.fun.updatesToday,
          solitudeUpdates: needs.solitude.updatesToday,
        });
      } else {
        out.push({ min: s.min, causes: [], shown: null, funUpdates: needs.fun.updatesToday, solitudeUpdates: needs.solitude.updatesToday });
      }
    }
    return out;
  }

  // --- TRAP 2: Maslow filters ONLY rendered `pressing` string (leaves `toldFact`, `changed`, `told` untouched) ---
  function simulateTrap2(bladderHitsCapBeforeToilet = false) {
    const needs = {
      bladder: { value: 22, told: null, updatesToday: bladderHitsCapBeforeToilet ? 4 : 0, updatesMax: 6 },
      fun: { value: 42, told: null, updatesToday: 0, updatesMax: 4 },
      social: { value: 40, told: null, updatesToday: 0, updatesMax: 6 },
      solitude: { value: 52, told: null, updatesToday: 0, updatesMax: 4 },
      desire: { value: 44, told: null, updatesToday: 0, updatesMax: 4 },
    };
    let bladderToldAt = null;
    let activeContextNote = null;
    const out = [];
    for (const s of steps) {
      for (const [k, v] of Object.entries(s.values)) needs[k].value = v;
      const now = new Date(Date.UTC(2026, 10, 29, 12, 0) + s.min * 60000);
      const hasStrongPhys = ['bladder'].some((id) => bandOfSpec(needs[id].value) === 'strong');
      const rawFact = (id, val) => {
        if (id === 'bladder' && Math.round(val) >= 30) return 'Fine';
        const b = bandOfSpec(val);
        return b === 'ok' ? 'Fine' : `${id}_${b}`;
      };
      const facts = Object.keys(needs).map((id) => ({
        id, value: needs[id].value, band: bandOfSpec(needs[id].value), fact: rawFact(id, needs[id].value), before: needs[id].told?.text ?? 'Fine',
      }));
      const changed = facts.filter((f) => f.fact !== f.before);
      const causes = changed.filter((f) => {
        if (needs[f.id].updatesToday >= needs[f.id].updatesMax) return false;
        if (f.id === 'bladder' && f.fact !== 'Fine' && bladderToldAt && now.getTime() - Date.parse(bladderToldAt) < 30 * 60000) return false;
        return true;
      });
      if (causes.length) {
        const pressing = facts.filter((f) => f.fact !== 'Fine' && !(hasStrongPhys && SECONDARY_MILD_IDS.has(f.id) && f.band === 'mild'));
        for (const f of changed) {
          needs[f.id].told = { text: f.fact, at: now.toISOString() }; // <-- TRAP 2: marks solitude_mild as told even though hidden!
          if (causes.some((c) => c.id === f.id)) needs[f.id].updatesToday += 1;
        }
        if (changed.some((f) => f.id === 'bladder') && rawFact('bladder', needs.bladder.value) !== 'Fine') {
          bladderToldAt = now.toISOString();
        }
        activeContextNote = pressing.map((p) => `${p.id}:${p.fact}`);
        out.push({ min: s.min, sent: true, causes: causes.map((c) => c.id), activeContextNote, solitudeUpdates: needs.solitude.updatesToday, bladderUpdates: needs.bladder.updatesToday });
      } else {
        out.push({ min: s.min, sent: false, causes: [], activeContextNote, solitudeUpdates: needs.solitude.updatesToday, bladderUpdates: needs.bladder.updatesToday });
      }
    }
    return out;
  }

  // --- PROPOSED FIXED MASLOW ENGINE ---
  // 1. Track `visibleFact` in `told.text` (what is ACTUALLY in the active [body] note!) AND `lastChargedRank` per need.
  // 2. Being hidden by Maslow (`rawFact !== Fine && visibleFact === Fine`) is NEVER a `cause` and NEVER increments `updatesToday`.
  // 3. While suppressed by Maslow (`visibleFact === Fine`), a secondary need entering `mild` stays `visibleFact === Fine` -> NO phantom note at min 45!
  // 4. When Maslow clears (min 55), `visibleFact` changes from `Fine` -> `mild`: triggers clean note restoration, charging `updatesToday` ONLY for needs with `RANK[rawBand] > lastChargedRank` (`solitude` = +1, `fun/social/desire` = +0!).
  // 5. Clearance of a `strong` physiological need (`strong -> Fine/mild`) is NEVER blocked by `updatesMax`!
  function simulateFixedMaslow(bladderHitsCapBeforeToilet = true) {
    const needs = {
      bladder: { value: 22, rawBand: 'ok', lastChargedRank: 0, told: null, updatesToday: bladderHitsCapBeforeToilet ? 4 : 0, updatesMax: 6 },
      fun: { value: 42, rawBand: 'ok', lastChargedRank: 0, told: null, updatesToday: 0, updatesMax: 4 },
      social: { value: 40, rawBand: 'ok', lastChargedRank: 0, told: null, updatesToday: 0, updatesMax: 6 },
      solitude: { value: 52, rawBand: 'ok', lastChargedRank: 0, told: null, updatesToday: 0, updatesMax: 4 },
      desire: { value: 44, rawBand: 'ok', lastChargedRank: 0, told: null, updatesToday: 0, updatesMax: 4 },
    };
    let bladderToldAt = null;
    let activeContextNote = null;
    const out = [];

    for (const s of steps) {
      for (const [k, v] of Object.entries(s.values)) {
        needs[k].value = v;
        needs[k].rawBand = bandWithHysteresis(v, needs[k].rawBand, 3);
      }
      const now = new Date(Date.UTC(2026, 10, 29, 12, 0) + s.min * 60000);
      const hasStrongPhys = [...PHYSIOLOGICAL_STRONG_IDS].some((id) => needs[id] && needs[id].rawBand === 'strong');

      const items = Object.keys(needs).map((id) => {
        const b = needs[id].rawBand;
        const raw = (id === 'bladder' && (b === 'ok' || b === 'mild')) || b === 'ok' ? 'Fine' : `${id}_${b}`;
        const suppressed = hasStrongPhys && SECONDARY_MILD_IDS.has(id) && b === 'mild';
        const visible = suppressed ? 'Fine' : raw;
        const before = needs[id].told?.text ?? 'Fine';
        return { id, band: b, raw, suppressed, visible, before };
      });

      const changed = items.filter((x) => x.visible !== x.before);
      const causes = changed.filter((x) => {
        // Being hidden by Maslow never causes a send on its own
        if (x.suppressed && x.visible === 'Fine') return false;
        // Clearing out of pressing ('Fine') is always allowed so stale urgent notes never linger!
        if (x.visible === 'Fine') return true;
        // Bladder 30-min grace (unless crossing into strong emergency? Keep spec 30m grace check here to compare fairly)
        if (x.id === 'bladder' && bladderToldAt && now.getTime() - Date.parse(bladderToldAt) < 30 * 60000) return false;
        // Unhiding a previously charged band costs 0 cap and is allowed; worsening checks cap (with strong emergency bypass)
        const needsCharge = RANK[x.band] > needs[x.id].lastChargedRank;
        if (!needsCharge) return true;
        const emergency = x.band === 'strong' && needs[x.id].lastChargedRank < RANK.strong;
        return needs[x.id].updatesToday < needs[x.id].updatesMax || emergency;
      });

      if (causes.length) {
        const pressing = items
          .filter((x) => x.visible !== 'Fine')
          .sort((a, b) => RANK[b.band] - RANK[a.band]); // Maslow 11.4: strong -> moderate -> mild!
        for (const x of changed) {
          needs[x.id].told = { text: x.visible, at: now.toISOString() };
          const needsCharge = x.visible !== 'Fine' && RANK[x.band] > needs[x.id].lastChargedRank;
          if (needsCharge && causes.some((c) => c.id === x.id)) {
            needs[x.id].updatesToday += 1;
            needs[x.id].lastChargedRank = RANK[x.band];
          }
          if (x.raw === 'Fine') needs[x.id].lastChargedRank = 0;
        }
        if (changed.some((x) => x.id === 'bladder') && items.find((x) => x.id === 'bladder').visible !== 'Fine') {
          bladderToldAt = now.toISOString();
        }
        activeContextNote = pressing.map((p) => `${p.id}:${p.visible}`);
        out.push({
          min: s.min,
          sent: true,
          causes: causes.map((c) => c.id),
          activeContextNote,
          funUpdates: needs.fun.updatesToday,
          solitudeUpdates: needs.solitude.updatesToday,
          bladderUpdates: needs.bladder.updatesToday,
        });
      } else {
        out.push({
          min: s.min,
          sent: false,
          causes: [],
          activeContextNote,
          funUpdates: needs.fun.updatesToday,
          solitudeUpdates: needs.solitude.updatesToday,
          bladderUpdates: needs.bladder.updatesToday,
        });
      }
    }
    return out;
  }

  const trap1 = simulateTrap1();
  const trap2Capped = simulateTrap2(true);
  const fixed = simulateFixedMaslow(true);

  console.log('TRAP 1 (Maslow inside toldFact):', JSON.stringify(trap1, null, 2));
  console.log('TRAP 2 (Maslow only on rendered string, Bladder hits 6/6 cap):', JSON.stringify(trap2Capped, null, 2));
  console.log('FIXED MASLOW STATE MACHINE:', JSON.stringify(fixed, null, 2));

  // Numerical assertions proving Trap 1 & Trap 2 bugs and Fixed solution
  assert.equal(trap1[1].causes.includes('fun'), true, 'TRAP 1 BUG A: Hiding Fun at min 15 bypassed Bladder 30m grace & triggered note!');
  assert.equal(trap1[4].funUpdates, 3, 'TRAP 1 BUG B: Fun charged 3/4 daily updates (triple-charged!) from 1 bathroom trip!');
  assert.equal(trap2Capped[3].sent, true, 'TRAP 2 BUG A: Hidden Solitude at min 45 sent a PHANTOM duplicate [body] note without Solitude in it!');
  assert.deepEqual(trap2Capped[4].activeContextNote, ['bladder:bladder_strong'], 'TRAP 2 BUG B: After using toilet at min 55, Kin is STUCK with Bladder: at the limit in LLM context!');
  assert.equal(fixed[1].sent, false, 'FIX VERIFIED: Respects Bladder grace at min 15 without secondary-hiding leak');
  assert.equal(fixed[3].sent, false, 'FIX VERIFIED: Zero phantom note at min 45 while Solitude is suppressed');
  assert.equal(fixed[4].funUpdates, 1, 'FIX VERIFIED: Fun charged only 1/4 total across hide/unhide cycle (zero double-charging!)');
  assert.equal(fixed[4].solitudeUpdates, 1, 'FIX VERIFIED: Newly mild Solitude charged 1/4 when unveiled at min 55');
  assert.deepEqual(fixed[4].activeContextNote, ['fun:fun_mild', 'social:social_mild', 'solitude:solitude_mild', 'desire:desire_mild'], 'FIX VERIFIED: Cleanly clears Bladder and restores all 4 mild needs at min 55!');

  return { trap1, trap2Capped, fixed };
}

// ============================================================================
// RUN ALL 6 SCENARIOS
// ============================================================================
const s1 = runScenario1();
const s2 = runScenario2();
const s3 = runScenario3();
const s4 = runScenario4();
const s5 = runScenario5();
const s6 = runScenario6();

console.log('\n✅ ALL 6 MULTI-NEED CORRELATION & MASLOW SCENARIOS EXECUTED AND NUMERICALLY ASSERTED.');
