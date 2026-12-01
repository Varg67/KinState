import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHAPE_ANCHORS, PULL_A, PULL_M, SHAPE_HYSTERESIS, BAND_HYSTERESIS, FITNESS_MULT, FRAME_MUSCLE_MULT, WORKOUT_BURN, FITNESS_GAIN,
  FITNESS_GAIN_MAX, FITNESS_DECAY, FITNESS_DECAY_SICK, DIET_DELTA_A, NUTRITION_MULT, STRENGTH_M, OTHER_M, ACTIVITY_SEED_F,
  PRESUMED_PLAN, WALK_GAIN_BELOW, STIFF_AFTER_H, STIFF_WALK_AFTER_H, SORE_DELAY_H, SORE_HOURS, TREND_NOTE_H, modelStep,
  fitnessBand, bandWithHysteresis, fitnessMult, classifyRawShape, resolveShapeWithHysteresis, seedPhysical, presumedSlot,
  daySession, addDayExercise, stepPhysical, shapeDirection, dailyPhysical, isStiff, isSore, soreWindow, physicalEntry, bodyHeld,
} from '../src/core/physical.js';
import { addDays, infectionChance, lifestyleFlags, newIllness } from '../src/core/health.js';
import { seedCycle, cycleNumbers, recordIntimacy, isHeld } from '../src/core/cycle.js';
import { simulate, nextChanges, rateOf, applyExercise, computeDailyBalance, dailyDemand } from '../src/core/engine.js';
import { normalizeProfile, normalizeEntry, normalizeStatus, normalizePhysical } from '../src/core/state.js';
import { physicalNote, physicalText, PHYSICAL_PHRASES, PHYSICAL_KEY, PHYSICAL_TTL_HOURS } from '../src/core/notes.js';
import { advance, emptyEngine } from '../src/core/tracker.js';
import { startOfDay } from '../src/core/time.js';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const H = 3600e3;
const profile = (p = {}) => normalizeProfile(p);
const T0 = new Date('2026-01-01T00:00:00Z');

// ------------------------------------------------------------ the audit's model, through this module

const AUDIT_HUNGER = { sedentary: 0.9, normal: 1.0, active: 1.15, athletic: 1.3 };
const AUDIT_APPETITE = { light: 0.8, normal: 1.0, 'big-eater': 1.25 };
const AUDIT_BURN = { intense: 2.6, moderate: 1.6, light: 0.8 };
const r1 = (n) => Math.round(n * 10) / 10;

/** testSubsystem3Physical's simulatePhysical180Days, with the day's step done by stepPhysical. */
function auditRun({ setPointShape = 'average', frame = 'medium', appetite = 'normal', startFitness = 40, dailyScenario, days = 180 }) {
  let p = { ...SHAPE_ANCHORS[setPointShape], F: startFitness, band: fitnessBand(startFitness), shape: setPointShape, seedShape: setPointShape, seedActivity: 'normal', movedAt: null, trend: { shape: null, band: null } };
  const history = [];
  for (let day = 1; day <= days; day += 1) {
    const band = fitnessBand(p.F);
    const sc = dailyScenario(day, { band });
    if (sc.pregnantOrPostpartum) {
      p = stepPhysical(p, { profile: { frame }, held: true });
    } else {
      const demand = 10 * AUDIT_APPETITE[appetite] * AUDIT_HUNGER[band] + (sc.workout ? AUDIT_BURN[sc.workout] : 0);
      const net = (sc.intake ?? demand) - demand;
      const step = net <= -3.0 ? -2 : net <= -1.2 ? -1 : net < 1.2 ? 0 : net < 3.0 ? 1 : 2;
      const session = sc.workout ? { kind: sc.workout, focus: sc.focus || 'general' } : null;
      p = stepPhysical(p, { profile: { frame }, session, step, sick: Boolean(sc.sick) });
    }
    history.push({ day, A: r1(p.A), M: r1(p.M), F: r1(p.F), shape: p.shape, band }); // the audit keeps the day's starting band
  }
  return history;
}

test('physical: the calibrated constants of the model', () => {
  assert.deepEqual(SHAPE_ANCHORS, {
    slender: { A: 18, M: 22 }, lean: { A: 24, M: 58 }, athletic_muscular: { A: 32, M: 82 }, average: { A: 46, M: 40 },
    stocky: { A: 60, M: 74 }, curvy_soft: { A: 66, M: 32 }, plus_size: { A: 85, M: 30 },
  });
  assert.equal(PULL_A, 0.022);
  assert.equal(PULL_M, 0.018);
  assert.equal(SHAPE_HYSTERESIS, 2.5);
  assert.equal(BAND_HYSTERESIS, 2);
  assert.deepEqual(FITNESS_MULT, {
    sedentary: { hunger: 0.9, energy: 1.1 }, normal: {},
    active: { hunger: 1.15, energy: 0.9, thirst: 1.1 }, athletic: { hunger: 1.3, energy: 0.85, thirst: 1.2 },
  });
  assert.deepEqual(FRAME_MUSCLE_MULT, { narrow: 0.9, medium: 1.0, broad: 1.15 });
  assert.deepEqual(WORKOUT_BURN, { walk: 0, light: 0.8, moderate: 1.6, intense: 2.6 });
  assert.deepEqual(FITNESS_GAIN, { walk: 0.6, light: 0.9, moderate: 2.0, intense: 3.2 });
  assert.equal(FITNESS_GAIN_MAX, 4.0);
  assert.equal(WALK_GAIN_BELOW, 55);
  assert.deepEqual(PRESUMED_PLAN.active, ['moderate', 'walk', 'light', 'rest', 'moderate', 'walk', 'rest']);
  assert.equal(FITNESS_DECAY, 0.55);
  assert.equal(FITNESS_DECAY_SICK, 0.15);
  assert.deepEqual(DIET_DELTA_A, { '-2': [-0.85, -0.85], '-1': [-0.40, -0.40], 0: [0, -0.18], 1: [0.40, 0.12], 2: [0.85, 0.50] });
  assert.deepEqual(NUTRITION_MULT, { '-2': 0.2, '-1': 0.65, 0: 1.0, 1: 1.2, 2: 1.2 });
  assert.deepEqual(STRENGTH_M, { light: 0.5, moderate: 1.3, intense: 2.2 });
  assert.deepEqual(OTHER_M, { light: 0.5, moderate: 0.5, intense: 0.9 });
  // The model's own thresholds on the day's net (not the engine's ±1.5 / ±3.5 of lastBalanceStep).
  assert.deepEqual([-3.01, -3.0, -2.99, -1.2, -1.19, 0, 1.19, 1.2, 2.99, 3.0, NaN].map(modelStep), [-2, -2, -1, -1, 0, 0, 0, 1, 1, 2, 0]);
  assert.deepEqual(ACTIVITY_SEED_F, { sedentary: 15, normal: 40, active: 66, athletic: 92 });
  assert.equal(STIFF_AFTER_H, 60);
  assert.equal(STIFF_WALK_AFTER_H, 48);
  assert.equal(SORE_DELAY_H, 12);
  assert.equal(SORE_HOURS, 30);
  assert.equal(TREND_NOTE_H, 24);
  assert.deepEqual([0, 24.9, 25, 54.9, 55, 79.9, 80, 100].map(fitnessBand), ['sedentary', 'sedentary', 'normal', 'normal', 'active', 'active', 'athletic', 'athletic']);
  // Each plan's seed is in its band, and no plan has two rest days in a row (cyclically).
  for (const [band, plan] of Object.entries(PRESUMED_PLAN)) {
    assert.equal(plan.length, 7);
    assert.equal(fitnessBand(ACTIVITY_SEED_F[band]), band);
    if (band !== 'sedentary') for (let i = 0; i < 7; i += 1) assert.ok(!(plan[i] === 'rest' && plan[(i + 1) % 7] === 'rest'), `${band}: two rest days in a row`);
  }
});

test('physical: the audit\'s multi-week outcomes, through this module', () => {
  // 1) A recurring surplus on the couch: average → curvy_soft → plus_size, never muscular.
  const couch = auditRun({ dailyScenario: (_d, s) => ({ intake: 10 * AUDIT_HUNGER[s.band] + 3.5 }) });
  assert.deepEqual([...new Set(couch.map((h) => h.shape))], ['average', 'curvy_soft', 'plus_size']);
  assert.equal(couch.findIndex((h) => h.shape === 'curvy_soft') + 1, 22);
  assert.equal(couch.findIndex((h) => h.shape === 'plus_size') + 1, 101);
  // 2) Strength 4×/week in balance: lean around month 1, athletic_muscular around month 2.5; 90 days off → average.
  const lifting = [1, 3, 5, 6];
  const lifter = auditRun({
    dailyScenario: (d, s) => (d <= 90
      ? { workout: lifting.includes(d % 7) ? 'intense' : null, focus: 'strength', intake: 10 * AUDIT_HUNGER[s.band] + (lifting.includes(d % 7) ? 2.6 : 0) }
      : {}),
  });
  assert.deepEqual([...new Set(lifter.slice(0, 90).map((h) => h.shape))], ['average', 'lean', 'athletic_muscular']);
  assert.equal(lifter.findIndex((h) => h.band === 'active') + 1, 14);
  assert.equal(lifter.findIndex((h) => h.band === 'athletic') + 1, 44);
  assert.equal(lifter.findIndex((h) => h.shape === 'lean') + 1, 34);
  assert.equal(lifter.findIndex((h) => h.shape === 'athletic_muscular') + 1, 50);
  assert.deepEqual(lifter[89], { day: 90, A: 41.9, M: 83.1, F: 100, shape: 'athletic_muscular', band: 'athletic' });
  assert.deepEqual(lifter[179], { day: 180, A: 45.4, M: 48.4, F: 50.5, shape: 'average', band: 'normal' }, 'back to the set-point');
  // 3) A broad frame lifting on a surplus → stocky.
  const power = auditRun({
    frame: 'broad',
    dailyScenario: (d, s) => ({ workout: lifting.includes(d % 7) ? 'intense' : null, focus: 'strength', intake: 10 * AUDIT_HUNGER[s.band] + (lifting.includes(d % 7) ? 4.8 : 2.0) }),
  });
  assert.equal(power[85].shape, 'stocky');
  // 4) A sustained deficit → slender in about 26 days.
  const diet = auditRun({ dailyScenario: (_d, s) => ({ intake: 10 * AUDIT_HUNGER[s.band] - 3.4 }) });
  assert.equal(diet.findIndex((h) => h.shape === 'slender') + 1, 26);
  // 5) A curvy light eater with a 6-day flu stays curvy_soft.
  const curvy = auditRun({
    setPointShape: 'curvy_soft', appetite: 'light',
    dailyScenario: (d, s) => {
      const base = 10 * 0.8 * AUDIT_HUNGER[s.band];
      return d >= 40 && d <= 45 ? { sick: true, intake: base * 0.6 } : { intake: base };
    },
  });
  assert.ok(curvy.every((h) => h.shape === 'curvy_soft'));
});

test('physical: the shape and the band never flicker at a boundary', () => {
  // average ↔ lean at M = 52 (A < 46): M going 51.5 / 52.5 / 51.5 ... stays average.
  let shape = 'average';
  for (let i = 0; i < 20; i += 1) {
    shape = resolveShapeWithHysteresis(40, i % 2 ? 52.5 : 51.5, shape);
    assert.equal(shape, 'average');
  }
  assert.equal(classifyRawShape(40, 52.5), 'lean');
  assert.equal(resolveShapeWithHysteresis(40, 55.1, 'average'), 'lean', 'past 2.5 it moves');
  assert.equal(resolveShapeWithHysteresis(40, 50, 'lean'), 'lean', 'and does not move back within 2.5');
  // The band: F 54 ↔ 56 stays normal; 57 is active; 53.5 then still active.
  let band = 'normal';
  for (const F of [54, 56, 54.5, 56.9, 55]) { band = bandWithHysteresis(F, band); assert.equal(band, 'normal'); }
  band = bandWithHysteresis(57, band);
  assert.equal(band, 'active');
  assert.equal(bandWithHysteresis(53.5, band), 'active');
  assert.equal(bandWithHysteresis(52.9, band), 'normal');
});

test('physical: nothing changes in 2 days, whatever the days are (weeks, not days)', () => {
  const extremes = [
    { session: { kind: 'intense', focus: 'strength' }, step: 2 },
    { session: { kind: 'intense', focus: 'general' }, step: -2 },
    { session: null, step: 2 },
    { session: null, step: -2 },
  ];
  for (const shape of Object.keys(SHAPE_ANCHORS)) {
    for (const level of Object.keys(ACTIVITY_SEED_F)) {
      for (const x of extremes) {
        const p0 = seedPhysical(null, profile({ bodyShape: shape, activityLevel: level }), T0);
        let p = p0;
        for (let d = 0; d < 2; d += 1) p = stepPhysical(p, { profile: profile({ frame: 'broad' }), ...x });
        assert.equal(p.shape, p0.shape, `${shape}/${level}`);
        assert.equal(p.band, p0.band, `${shape}/${level}`);
      }
    }
  }
});

/** A Kin followed by `simulate` in runs cut at `cuts`, with workouts at `acts` ({ at, intensity, focus }). */
function series({ p, tz = 'UTC', kinId, from, to, cuts, acts = [], health: h0 = null, state: s0 = null }) {
  const at = (x) => x.at;
  const stops = [...new Set([...cuts, ...acts.map(at), to])].filter((t) => t > from && t <= to).sort((a, b) => a - b);
  let state = s0 || { ...emptyEngine(), physical: seedPhysical(null, p, new Date(from)) };
  let values = { hunger: 70, energy: 70, thirst: 70 };
  let health = h0;
  let t = from;
  const seen = [];
  for (const stop of stops) {
    ({ values, state, health } = simulate({ values, state, from: new Date(t), to: new Date(stop), profile: p, tz, kinId, health }));
    for (const a of acts.filter((x) => x.at === stop)) applyExercise({ values, state, intensity: a.intensity, focus: a.focus, at: new Date(stop) });
    seen.push({ t: stop, band: state.physical.band, shape: state.physical.shape, F: state.physical.F, stiff: isStiff(state, stop) });
    t = stop;
  }
  return { state, seen };
}
const everyFrom = (from, to, ms) => { const out = []; for (let t = from + ms; t < to; t += ms) out.push(t); return out; };

test('physical: with no chat at all, the presumed routine holds each band for six months, and the body stays on its shape', () => {
  const from = T0.getTime() + 12 * H;
  const to = from + 182 * 24 * H;
  for (const [level, lo, hi] of [['active', 60, 75], ['athletic', 86, 100], ['normal', 35, 46], ['sedentary', 14, 20]]) {
    const p = profile({ activityLevel: level, bodyShape: level === 'athletic' ? 'athletic_muscular' : 'average' });
    const { state, seen } = series({ p, kinId: `hold-${level}`, from, to, cuts: everyFrom(from, to, 24 * H) });
    assert.ok(seen.every((x) => x.band === level), `${level}: the band holds`);
    const Fs = seen.slice(7).map((x) => x.F);
    assert.ok(Math.min(...Fs) >= lo && Math.max(...Fs) <= hi, `${level}: F ${Math.min(...Fs)}–${Math.max(...Fs)}`);
    assert.ok(seen.every((x) => x.shape === p.bodyShape), `${level}: the shape holds`);
    // No meal was recorded: the balance reads a strong deficit, and the body takes it as a neutral day.
    assert.equal(state.lastBalanceStep, 'strong_deficit');
    if (level !== 'athletic') {
      assert.ok(Math.abs(state.physical.A - 46) < 1e-6, 'A stays on the anchor');
      assert.ok(Math.abs(state.physical.M - 40) < (level === 'active' ? 6 : 1e-6), `M near the anchor: ${state.physical.M}`);
    }
  }
});

test('physical: every shape and every activity level hold for a year on the presumed routine alone (any Kin)', () => {
  for (const level of Object.keys(ACTIVITY_SEED_F)) {
    for (const shape of Object.keys(SHAPE_ANCHORS)) {
      const p = profile({ bodyShape: shape, activityLevel: level });
      for (const kinId of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
        let phys = seedPhysical(null, p, T0);
        for (let d = 0; d < 365; d += 1) {
          phys = stepPhysical(phys, { profile: p, session: daySession({ real: null, phys, profile: p, kinId, day: addDays('2026-01-01', d) }), step: 0 });
          assert.equal(phys.band, level, `${shape}/${level}/${kinId} day ${d}`);
          assert.equal(phys.shape, shape, `${shape}/${level}/${kinId} day ${d}`);
        }
      }
    }
  }
});

test('physical: a workout read from a scene replaces that day\'s presumed session (never both)', () => {
  const p = profile({ activityLevel: 'active' });
  const kinId = 'k-replace';
  // A day whose presumed slot is moderate, and one that is a rest day.
  let modDay = null;
  let restDay = null;
  for (let d = 0; d < 7; d += 1) {
    const day = addDays('2026-01-02', d);
    if (presumedSlot('active', kinId, day) === 'moderate') modDay = day;
    if (presumedSlot('active', kinId, day) === 'rest' && !restDay) restDay = day;
  }
  assert.ok(modDay && restDay);
  const run = (day, act) => {
    const from = T0.getTime();
    const noon = Date.parse(`${day}T12:00:00Z`);
    const to = Date.parse(`${addDays(day, 1)}T01:00:00Z`);
    const { A, M, F, band, shape } = series({ p, kinId, from, to, cuts: [noon], acts: act ? [{ at: noon, ...act }] : [] }).state.physical;
    return { A, M, F, band, shape }; // the stiff clock differs: a real workout counts at its own time
  };
  const presumed = run(modDay);
  assert.deepEqual(run(modDay, { intensity: 'moderate', focus: 'general' }), presumed, 'the same session, counted once');
  assert.ok(run(modDay, { intensity: 'light', focus: 'general' }).F < presumed.F, 'a lighter real workout replaces the presumed one');
  assert.ok(run(restDay, { intensity: 'moderate', focus: 'general' }).F > run(restDay).F, 'on a rest day it adds');
  // The same accounting: daySession takes the real one first, the hardest of the day, strength if any was.
  // Review 6: the hardest workout keeps its own focus; a light strength session does not make an intense run strength.
  let ex = addDayExercise(null, 'light', 'strength');
  ex = addDayExercise(ex, 'intense', 'cardio');
  assert.deepEqual(ex, { intensity: 'intense', strength: false });
  assert.deepEqual(addDayExercise(addDayExercise(null, 'intense', 'cardio'), 'light', 'strength'), { intensity: 'intense', strength: false });
  assert.deepEqual(addDayExercise(addDayExercise(null, 'moderate', 'cardio'), 'moderate', 'strength'), { intensity: 'moderate', strength: true });
  ex = addDayExercise(ex, 'intense', 'strength');
  const phys = seedPhysical(null, p, T0);
  assert.deepEqual(daySession({ real: ex, phys, profile: p, kinId, day: modDay }), { kind: 'intense', focus: 'strength', real: true });
  assert.deepEqual(daySession({ real: null, phys, profile: p, kinId, day: modDay }), { kind: 'moderate', focus: 'general', real: false });
  assert.equal(daySession({ real: null, phys, profile: p, kinId, day: modDay, sick: true }), null, 'nothing presumed while ill');
  assert.equal(daySession({ real: null, phys, profile: p, kinId, day: modDay, held: true }), null, 'pregnant (told): nothing presumed');
  assert.equal(daySession({ real: null, phys, profile: p, kinId: null, day: modDay }), null, 'nothing presumed without a Kin');
  assert.equal(daySession({ real: null, phys, profile: profile({ activityLevel: 'active', bodyShape: 'stocky' }), kinId, day: modDay }).focus, 'strength');
  // The balance sees the day's burn and the band's appetite.
  assert.equal(computeDailyBalance(11.5, p, { fitnessMult: 1.15 }), 'balanced');
  assert.equal(computeDailyBalance(12, p, { fitnessMult: 1.15, workoutPts: WORKOUT_BURN.intense }), 'mild_deficit');
  assert.equal(computeDailyBalance(12, p, { fitnessMult: 1.15 }), 'balanced');
});

test('physical: stiff after 60 h without moving, cleared by any workout, paused while ill or pregnant', () => {
  const p = profile({ activityLevel: 'sedentary' });
  const from = T0.getTime() + 8 * H;
  const at = (h) => from + h * H;
  const { state } = series({ p, kinId: 'k-stiff', from, to: at(59), cuts: [] });
  assert.equal(isStiff(state, at(59)), false);
  assert.equal(isStiff(state, at(60.1)), true);
  assert.equal(isStiff(state, at(61), { ill: true }), false, 'not while ill');
  assert.equal(isStiff(state, at(61), { held: true }), false, 'not while pregnant');
  const moved = { ...state, lastExercise: { at: new Date(at(61)).toISOString(), intensity: 'light', focus: 'general' } };
  assert.equal(isStiff(moved, at(62)), false, 'a walk or a workout clears it');
  // A day ill restarts the clock at its end: no stiffness the moment the illness is over.
  const sick = { ...emptyEngine(), physical: seedPhysical(null, p, new Date(from)) };
  dailyPhysical({ state: sick, profile: p, at: new Date(at(96)), net: null, intake: 0, session: null, sick: true });
  assert.equal(sick.physical.movedAt, new Date(at(96)).toISOString());
  // Through simulate: a sedentary Kin with the flu for days is not stiff the day it is over.
  const flu = newIllness('flu', 0, p, new Date(from));
  const r = series({ p, kinId: 'k-stiff-flu', from, to: at(100), cuts: [], health: flu });
  assert.ok(Date.parse(r.state.physical.movedAt) >= at(88), 'the clock followed the days ill');
  // A Kin that walks (normal) is never stiff, a month long.
  const walker = series({ p: profile(), kinId: 'k-walk', from, to: at(30 * 24), cuts: everyFrom(from, at(30 * 24), 6 * H) });
  assert.ok(walker.seen.every((x) => !x.stiff));
  const idle = series({ p, kinId: 'k-idle', from, to: at(30 * 24), cuts: everyFrom(from, at(30 * 24), 6 * H) });
  assert.ok(idle.seen.some((x) => x.stiff), 'a sedentary Kin with no chat does get stiff');
});

test('physical: a sedentary Kin with no chat cycles: fine, stiff about 2 days, a walk; for a year, still sedentary', () => {
  const p = profile({ activityLevel: 'sedentary' });
  const from = T0.getTime() + 8 * H;
  const to = from + 365 * 24 * H;
  const { state, seen } = series({ p, kinId: 'k-sed-year', from, to, cuts: everyFrom(from, to, 6 * H) });
  assert.ok(seen.every((x) => x.band === 'sedentary'), 'a year of walks keeps it sedentary');
  assert.ok(state.physical.F < 20, `F ${state.physical.F}`);
  // Stiff stretches: none longer than 2 days plus the rest of that day; and it always ends (the walk).
  let run = 0;
  let longest = 0;
  let episodes = 0;
  for (const x of seen) {
    if (x.stiff) { if (!run) episodes += 1; run += 6; longest = Math.max(longest, run); } else run = 0;
  }
  assert.ok(longest <= 72, `stiff ${longest} h at most`);
  assert.ok(longest >= 48, 'stiff for 2 full days first');
  assert.ok(episodes >= 70 && episodes <= 75, `one episode every 5 days: ${episodes}`);
  // The walk is the presumed session of a rest day once stiff for 2 full days, and only then.
  const phys = seedPhysical(null, p, T0);
  const end = Date.parse('2026-01-10T00:00:00Z');
  const sess = (movedH) => daySession({ real: null, phys, profile: p, kinId: 'k', day: '2026-01-09', movedMs: end - movedH * H, endMs: end });
  assert.equal(sess(107.9), null);
  assert.deepEqual(sess(108), { kind: 'walk', focus: 'general', real: false });
  assert.equal(daySession({ real: null, phys, profile: p, kinId: 'k', day: '2026-01-09', movedMs: end - 200 * H, endMs: end, sick: true }), null, 'not while ill');
  assert.equal(daySession({ real: null, phys, profile: p, kinId: 'k', day: '2026-01-09', movedMs: end - 200 * H, endMs: end, held: true }), null, 'not while pregnant');
  assert.deepEqual(daySession({ real: { intensity: 'intense', strength: false }, phys, profile: p, kinId: 'k', day: '2026-01-09', movedMs: end - 200 * H, endMs: end }), { kind: 'intense', focus: 'general', real: true }, 'a real workout replaces it');
  // Without a Kin (a look ahead) it is not presumed either.
  assert.equal(daySession({ real: null, phys, profile: p, kinId: null, day: '2026-01-09', movedMs: end - 200 * H, endMs: end }), null);
});

test('physical: the sedentary walks fall on the same days however the runs are cut, UTC and across a DST change', () => {
  const p = profile({ activityLevel: 'sedentary' });
  for (const tz of ['UTC', 'America/New_York']) {
    const from = Date.parse('2026-02-20T15:00:00Z');
    const to = from + 30 * 24 * H;
    const walks = (cuts) => {
      const out = [];
      let state = { ...emptyEngine(), physical: seedPhysical(null, p, new Date(from)) };
      let values = { hunger: 70 };
      let t = from;
      for (const stop of [...cuts, to]) {
        const before = state.physical.movedAt;
        ({ values, state } = simulate({ values, state, from: new Date(t), to: new Date(stop), profile: p, tz, kinId: 'k-sed-det' }));
        if (state.physical.movedAt !== before) out.push(state.physical.movedAt);
        t = stop;
      }
      return { out: [...new Set(out)], physical: state.physical };
    };
    const long = walks(everyFrom(from, to, 10 * 24 * H));
    const quarter = walks(everyFrom(from, to, 15 * 60000));
    const odd = walks(everyFrom(from, to, 6 * H + 11 * 60000));
    assert.deepEqual(quarter.physical, long.physical, `${tz}: 15 min = long`);
    assert.deepEqual(odd.physical, long.physical, `${tz}: 6 h 11 min = long`);
    assert.deepEqual(odd.out, quarter.out);
    assert.ok(quarter.out.length >= 5, `${tz}: walks ${quarter.out.length}`);
  }
});

test('physical: sore the next day for 30 h after an intense workout, only for a sedentary or normal Kin', () => {
  const at = new Date('2026-01-05T18:00:00Z');
  for (const [level, sore] of [['sedentary', true], ['normal', true], ['active', false], ['athletic', false]]) {
    const state = { ...emptyEngine(), physical: seedPhysical(null, profile({ activityLevel: level }), at) };
    applyExercise({ values: { energy: 80 }, state, intensity: 'intense', at });
    assert.equal(Boolean(state.soreFrom), sore, level);
    if (sore) {
      assert.equal(isSore(state, at.getTime() + 11.9 * H), false, 'not the same evening');
      assert.equal(isSore(state, at.getTime() + 12 * H), true, 'the next morning');
      assert.equal(isSore(state, at.getTime() + 41.9 * H), true);
      assert.equal(isSore(state, at.getTime() + 42 * H), false, '30 h later it is gone');
    }
  }
  const state = { ...emptyEngine(), physical: seedPhysical(null, profile(), at) };
  applyExercise({ values: {}, state, intensity: 'moderate', at });
  assert.equal(state.soreFrom, null, 'only an intense workout');
  assert.equal(soreWindow(null, 'intense', at).soreFrom, new Date(at.getTime() + 12 * H).toISOString(), 'no physical state yet reads as normal');
});

/** A Kin that conceives (state with a pregnancy), found by trying Kins. */
function pregnantState() {
  const p = normalizeProfile({ cycle: true, cycleLength: 28, lastPeriod: '2026-01-01', pregnancyEnabled: true });
  for (let i = 0; i < 60; i += 1) {
    const kinId = `preg-${i}`;
    let cs = { ...seedCycle(p, null), viable: true };
    const { ovDay } = cycleNumbers(cs, p);
    for (const off of [-2, -1, 0]) cs = recordIntimacy(cs, p, addDays(cs.start, ovDay - 1 + off), { kinId, protected: false });
    if (cs.pregnancy) return { p, kinId, cs };
  }
  throw new Error('no Kin conceived');
}

test('physical: a told pregnancy pauses the whole body (C12.2 rule 1): nothing moves, whatever is trained', () => {
  const p0 = seedPhysical(null, profile({ activityLevel: 'active' }), T0);
  let p = p0;
  for (let d = 0; d < 60; d += 1) p = stepPhysical(p, { profile: {}, step: 2, held: true, session: { kind: 'intense', focus: 'strength' } });
  assert.deepEqual(p, p0); assert.notEqual(p, p0); // a copy: the caller's object is never written to
  // Through simulate, on a surplus every day (meals recorded): the body does not move while pregnant.
  const { p: pp, kinId, cs: untold } = pregnantState();
  assert.ok(isHeld(untold));
  // Untold, nothing changes for the body (the Kin must not be able to tell): stiffness is not paused either.
  assert.equal(bodyHeld(untold), false);
  const cs = { ...untold, pregnancy: { ...untold.pregnancy, told: true, toldBy: 'test', toldOn: untold.pregnancy.conceivedOn } };
  assert.equal(bodyHeld(cs), true);
  assert.equal(bodyHeld({ postpartumUntil: '2026-05-01' }), true);
  const from = Date.parse(`${cs.pregnancy.conceivedOn}T12:00:00Z`);
  let state = { ...emptyEngine(), cycleState: cs, physical: seedPhysical(null, pp, new Date(from)) };
  let values = { hunger: 70 };
  let t = from;
  for (let d = 0; d < 40; d += 1) {
    state = { ...state, dailyIntake: 18 };
    ({ values, state } = simulate({ values, state, from: new Date(t), to: new Date(t + 24 * H), profile: pp, tz: 'UTC', kinId }));
    t += 24 * H;
  }
  assert.ok(isHeld(state.cycleState));
  assert.equal(state.lastBalanceStep, 'strong_surplus');
  assert.equal(state.physical.A, 46);
  assert.equal(state.physical.shape, 'average');
});

test('physical: the band\'s immunity ×0.8 is applied once, from the band (a recent workout no longer adds it)', () => {
  const at = Date.parse('2026-12-01T00:00:00Z');
  const workout = { at: '2026-11-30T10:00:00Z', intensity: 'intense', focus: 'general' };
  const fit = { physical: { band: 'athletic' }, lastExercise: workout };
  assert.ok(Math.abs(infectionChance(profile(), lifestyleFlags({ state: fit, atMs: at })) - 0.016 * 0.8) < 1e-15);
  assert.equal(infectionChance(profile(), lifestyleFlags({ state: { physical: { band: 'normal' }, lastExercise: workout }, atMs: at })), 0.016);
  assert.equal(lifestyleFlags({ state: { physical: { band: 'active' } }, atMs: at }).activeRoutine, true);
  assert.equal(lifestyleFlags({ state: { physical: { band: 'constructor' } }, atMs: at }).activeRoutine, false);
});

test('physical: the band\'s multipliers are in rateOf and the factor list', () => {
  const m = (band) => ({ asleep: false, sleepQuality: 1, values: {}, health: null, phase: null, profile: profile(), state: { physical: { band } }, at: T0 });
  const hunger = rateOf('hunger', m('active'));
  assert.ok(hunger.factors.some((f) => f.label === 'Fitness: active' && f.value === '× 1.15'));
  assert.ok(Math.abs(-hunger.perHour - 10 * 1.15) < 1e-9);
  assert.ok(Math.abs(-rateOf('energy', m('athletic')).perHour - 5 * 0.85) < 1e-9);
  assert.ok(Math.abs(-rateOf('thirst', m('athletic')).perHour - 7 * 1.2) < 1e-9);
  assert.ok(Math.abs(-rateOf('energy', m('sedentary')).perHour - 5 * 1.1) < 1e-9);
  assert.ok(Math.abs(-rateOf('hunger', m('sedentary')).perHour - 9) < 1e-9);
  assert.ok(!rateOf('hunger', m('normal')).factors.some((f) => f.label.startsWith('Fitness')));
  assert.ok(!rateOf('thirst', m('sedentary')).factors.some((f) => f.label.startsWith('Fitness')));
  assert.equal(fitnessMult({ band: '__proto__' }, 'hunger'), null);
  assert.equal(fitnessMult({ band: 'active' }, 'toString'), null);
});

test('physical: the same body however the runs are cut (long, 15 min, 6 h 11 min), UTC, São Paulo and across a DST change', () => {
  // 2026-02-20 → 2026-03-13 crosses New York's change to summer time (8 March).
  for (const tz of ['UTC', 'America/Sao_Paulo', 'America/New_York']) {
    for (const p of [profile({ activityLevel: 'active', bodyShape: 'stocky' }), profile({ activityLevel: 'sedentary' })]) {
      const from = Date.parse('2026-02-20T15:00:00Z');
      const to = from + 21 * 24 * H;
      const acts = [];
      for (let d = 0; d < 21; d += 3) acts.push({ at: startOfDay(new Date(Date.parse(addDays('2026-02-21', d)) + 15 * H), tz).getTime() + 18 * H, intensity: d % 2 ? 'intense' : 'moderate', focus: 'strength' });
      const kinId = `det-${p.activityLevel}`;
      const long = series({ p, tz, kinId, from, to, cuts: everyFrom(from, to, 10 * 24 * H), acts }).state;
      const quarter = series({ p, tz, kinId, from, to, cuts: everyFrom(from, to, 15 * 60000), acts }).state;
      const odd = series({ p, tz, kinId, from, to, cuts: everyFrom(from, to, 6 * H + 11 * 60000), acts }).state;
      for (const k of ['physical', 'soreFrom', 'soreUntil', 'dayExercise']) {
        assert.deepEqual(quarter[k], long[k], `${tz} ${p.activityLevel} ${k}: 15 min = long`);
        assert.deepEqual(odd[k], long[k], `${tz} ${p.activityLevel} ${k}: 6 h 11 min = long`);
      }
      assert.ok(long.physical.F !== ACTIVITY_SEED_F[p.activityLevel], 'something moved');
    }
  }
});

test('physical: a look ahead (nextChanges) and a simulate without a Kin presume and save nothing', () => {
  const p = profile({ activityLevel: 'athletic' });
  const state = { ...emptyEngine(), physical: seedPhysical(null, p, T0), dayExercise: { intensity: 'moderate', strength: false }, day: '2026-01-01' };
  const copy = structuredClone(state);
  nextChanges({ values: { hunger: 60, energy: 60 }, state, now: new Date('2026-01-01T20:00:00Z'), profile: p, tz: 'UTC', health: null });
  assert.deepEqual(state, copy);
  const r = simulate({ values: { hunger: 60 }, state, from: new Date('2026-01-01T20:00:00Z'), to: new Date('2026-01-09T20:00:00Z'), profile: p, tz: 'UTC' });
  assert.deepEqual(r.state.physical, state.physical, 'no Kin: the body is not moved');
  assert.deepEqual(state, copy);
});

test('physical: built-in names never pass (profile, state, sessions, plans)', () => {
  const bad = normalizeProfile({ frame: 'constructor', bodyShape: '__proto__', activityLevel: 'toString' });
  assert.deepEqual([bad.frame, bad.bodyShape, bad.activityLevel], ['medium', 'average', 'normal']);
  const seeded = seedPhysical(null, { bodyShape: 'constructor', activityLevel: 'hasOwnProperty' }, T0);
  assert.deepEqual([seeded.shape, seeded.F], ['average', 40]);
  assert.equal(normalizePhysical({ A: 1, M: 1, F: 1, seedShape: '__proto__', seedActivity: 'normal' }), null);
  assert.equal(normalizePhysical({ A: 1, M: 1, F: 1, seedShape: 'lean', seedActivity: 'constructor' }), null);
  assert.equal(addDayExercise(null, 'constructor', 'strength'), null);
  assert.equal(daySession({ real: { intensity: 'toString' }, phys: null, profile: profile(), kinId: null, day: '2026-01-01' }), null);
  assert.ok(['rest', 'walk'].includes(presumedSlot('__proto__', 'k', '2026-01-01')), 'an unknown band reads the normal plan');
  const p = seedPhysical(null, profile(), T0);
  const odd = stepPhysical({ ...p, seedShape: 'constructor' }, { profile: { frame: 'valueOf' }, session: { kind: 'constructor', focus: 'strength' }, step: '__proto__' });
  assert.ok([odd.A, odd.M, odd.F].every(Number.isFinite));
  assert.equal(shapeDirection('constructor', 'lean'), null);
  const t = physicalText({ sore: false, stiff: false, trend: ['constructor', 'toString'] });
  assert.equal(t, null);
});

test('physical: the saved state is normalized; a damaged or missing one re-seeds; times in the future are not believed', () => {
  // An old entry without physical: seeded on the first run with a Kin.
  const entry = normalizeEntry({ phase: 'tracking', needs: { hunger: { value: 70 } }, engine: { ...emptyEngine(), at: '2026-01-02T10:00:00Z', values: { hunger: 70 } } });
  assert.equal(entry.engine.physical, null);
  const now = new Date('2026-01-02T10:00:00Z');
  const a = normalizeEntry(advance(entry, { profile: profile({ activityLevel: 'active', bodyShape: 'lean' }), tz: 'UTC', now, kinId: 'k-mig' }));
  assert.deepEqual(a.engine.physical, { A: 24, M: 58, F: 66, band: 'active', shape: 'lean', seedShape: 'lean', seedActivity: 'active', movedAt: now.toISOString(), trend: { shape: null, band: null } });
  assert.deepEqual(a.physical, { band: 'active', fitness: 66, shape: 'lean', setPoint: 'lean', stiff: false, sore: false, trend: [] });
  // Without a Kin, nothing is seeded.
  assert.equal(advance(entry, { profile: profile(), tz: 'UTC', now }).physical, null);
  // Damaged values.
  assert.equal(normalizePhysical({ A: 'x', M: 1, F: 1, seedShape: 'lean', seedActivity: 'normal' }), null);
  assert.equal(normalizePhysical(null), null);
  const clamped = normalizePhysical({ A: 140, M: -3, F: '55', seedShape: 'lean', seedActivity: 'normal', band: 'nope', shape: 'nope', trend: { shape: { dir: 'sideways', at: '2026-01-01T00:00:00Z' }, band: { dir: 'fitter', at: 'x' } } });
  assert.deepEqual(clamped, { A: 100, M: 0, F: 55, band: 'active', shape: 'lean', seedShape: 'lean', seedActivity: 'normal', movedAt: null, trend: { shape: null, band: null } });
  const st = normalizeStatus(JSON.stringify({ kins: { k: { physical: { band: 'athletic', fitness: 300, shape: 'x', setPoint: 'lean', stiff: 'yes', sore: true, trend: ['fitter', 'fitter', 'bogus'] } } } }));
  assert.deepEqual(st.kins.k.physical, { band: 'athletic', fitness: 100, shape: 'average', setPoint: 'lean', stiff: false, sore: true, trend: ['fitter'] });
  // Far-future times: a movement ahead, a sore window ahead, a change dated ahead.
  const future = '2027-06-01T00:00:00Z';
  const damaged = normalizeEntry({
    ...a,
    engine: {
      ...a.engine,
      physical: { ...a.engine.physical, movedAt: future, trend: { shape: { dir: 'looser', at: future }, band: null } },
      soreFrom: future, soreUntil: '2027-06-02T06:00:00Z', lastExercise: { at: future, intensity: 'light', focus: 'general' },
    },
  });
  const later = new Date('2026-01-05T12:00:00Z');
  const healed = advance(damaged, { profile: profile({ activityLevel: 'sedentary', bodyShape: 'lean' }), tz: 'UTC', now: later, kinId: 'k-mig' });
  assert.equal(healed.engine.soreFrom, null);
  assert.equal(healed.engine.lastExercise, null);
  assert.equal(healed.engine.physical.trend.shape, null);
  assert.ok(Date.parse(healed.engine.physical.movedAt) <= later.getTime());
});

test('physical: editing the shape or the activity level re-seeds that part only; the run never writes settings', async () => {
  const p = profile({ activityLevel: 'active', bodyShape: 'lean' });
  let phys = seedPhysical(null, p, T0);
  phys = { ...phys, A: 30, M: 50, F: 70 };
  const reshaped = seedPhysical(phys, profile({ activityLevel: 'active', bodyShape: 'curvy_soft' }), T0);
  assert.deepEqual([reshaped.A, reshaped.M, reshaped.shape, reshaped.F], [66, 32, 'curvy_soft', 70]);
  const relevel = seedPhysical({ ...phys, movedAt: '2025-12-20T00:00:00.000Z' }, profile({ activityLevel: 'sedentary', bodyShape: 'lean' }), T0);
  assert.deepEqual([relevel.A, relevel.M, relevel.F, relevel.band], [30, 50, 15, 'sedentary']);
  // Review 8: a re-seed never touches the stiff clock (the result does not depend on when the edit lands).
  assert.equal(relevel.movedAt, '2025-12-20T00:00:00.000Z');
  assert.equal(seedPhysical(phys, profile({ activityLevel: 'active', bodyShape: 'lean', frame: 'broad' }), T0), phys, 'the frame does not re-seed');
  // Through the program.
  const fake = fakeKindroid({ profile: { activityLevel: 'active', bodyShape: 'lean' } });
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  const settingsBefore = fake.files.get('settings.json');
  assert.equal(fake.entry().engine.physical.seedShape, 'lean');
  assert.equal(fake.entry().physical.band, 'active');
  fake.settings({ profiles: { k1: { activityLevel: 'athletic', bodyShape: 'lean' } } });
  fake.advance(15);
  await run({ trigger: 'schedule' });
  assert.equal(fake.entry().engine.physical.F, 92);
  assert.equal(fake.entry().physical.band, 'athletic');
  assert.ok(!fake.calls.some((c) => c[0] === 'put' && c[1] === 'settings.json'));
  assert.notEqual(fake.files.get('settings.json'), settingsBefore, 'only the test changed it');
});

test('physical: the exact phrases told to the Kin', () => {
  assert.deepEqual(PHYSICAL_PHRASES, {
    sore: 'Sore muscles from a hard workout.',
    stiff: 'Stiff from days without a walk or any exercise.',
    looser: 'Clothes fit a bit looser than a few weeks ago.',
    tighter: 'Clothes fit a bit tighter than a few weeks ago.',
    toned: 'Noticeably more toned than a few weeks ago.',
    less_toned: 'Noticeably less toned than a few weeks ago.',
    fitter: 'Noticeably fitter than a few weeks ago.',
    less_fit: 'Noticeably less fit than a few weeks ago.',
  });
  const e = (x) => ({ band: 'normal', fitness: 40, shape: 'average', setPoint: 'average', stiff: false, sore: false, trend: [], ...x });
  assert.equal(physicalText(null), null);
  assert.equal(physicalText(e({})), null, 'an ordinary day says nothing');
  assert.equal(physicalText(e({ sore: true })), '[physical] Sore muscles from a hard workout.');
  assert.equal(physicalText(e({ stiff: true })), '[physical] Stiff from days without a walk or any exercise.');
  assert.equal(physicalText(e({ sore: true, trend: ['looser', 'fitter'] })), '[physical] Sore muscles from a hard workout. Clothes fit a bit looser than a few weeks ago. Noticeably fitter than a few weeks ago.');
  assert.equal(physicalText(e({ trend: ['tighter'] })), '[physical] Clothes fit a bit tighter than a few weeks ago.');
  assert.equal(physicalText(e({ trend: ['less_toned', 'less_fit'] })), '[physical] Noticeably less toned than a few weeks ago. Noticeably less fit than a few weeks ago.');
  assert.equal(physicalText(e({ trend: ['toned'] })), '[physical] Noticeably more toned than a few weeks ago.');
  assert.equal(PHYSICAL_KEY, 'physical');
  assert.equal(PHYSICAL_TTL_HOURS, 4);
  // Which way a shape change reads.
  assert.equal(shapeDirection('average', 'lean'), 'looser');
  assert.equal(shapeDirection('average', 'slender'), 'looser');
  assert.equal(shapeDirection('average', 'curvy_soft'), 'tighter');
  assert.equal(shapeDirection('curvy_soft', 'plus_size'), 'tighter');
  assert.equal(shapeDirection('lean', 'athletic_muscular'), 'toned');
  assert.equal(shapeDirection('athletic_muscular', 'average'), 'less_toned');
});

test('physical note: plan B, renewed 30 min before its 4 h lapse; a long-term change is told for 24 h, then lapses', () => {
  const at = Date.parse('2026-03-01T00:00:00Z');
  const entry = (x) => ({ band: 'normal', fitness: 40, shape: 'lean', setPoint: 'average', stiff: false, sore: false, trend: [], ...x });
  const first = physicalNote({ physical: entry({ trend: ['looser'] }), note: null, now: new Date(at) });
  assert.deepEqual(first, { text: '[physical] Clothes fit a bit looser than a few weeks ago.', key: '[physical] Clothes fit a bit looser than a few weeks ago.', changed: true });
  const note = { key: first.key, at: new Date(at).toISOString() };
  assert.equal(physicalNote({ physical: entry({ trend: ['looser'] }), note, now: new Date(at + 3.4 * H) }), null);
  assert.equal(physicalNote({ physical: entry({ trend: ['looser'] }), note, now: new Date(at + 3.5 * H) }).changed, false, 'a renewal');
  // The trend window, from the physical state itself.
  const state = { physical: { ...seedPhysical(null, profile(), new Date(at)), shape: 'lean', trend: { shape: { dir: 'looser', at: new Date(at).toISOString() }, band: null } } };
  assert.deepEqual(physicalEntry(state, at + 23.9 * H).trend, ['looser']);
  assert.deepEqual(physicalEntry(state, at + 24 * H).trend, [], 'after 24 h it is no longer told');
  assert.equal(physicalNote({ physical: physicalEntry(state, at + 24 * H), note, now: new Date(at + 24 * H) }), null);
  // The rollover records the change, dated at the start of the day.
  const p = profile();
  const s = { ...emptyEngine(), physical: { ...seedPhysical(null, p, T0), A: 28, M: 40, shape: 'average' } };
  dailyPhysical({ state: s, profile: p, at: new Date(at), net: -4, intake: 3, session: null });
  assert.equal(s.physical.shape, 'slender');
  assert.deepEqual(s.physical.trend.shape, { dir: 'looser', at: new Date(at).toISOString() });
  // A day without meals is neutral; with meals, the real balance counts.
  const n = { ...emptyEngine(), physical: seedPhysical(null, p, T0) };
  dailyPhysical({ state: n, profile: p, at: new Date(at), net: -10, intake: 0, session: null });
  assert.equal(n.physical.A, 46);
  dailyPhysical({ state: n, profile: p, at: new Date(at), net: -8, intake: 2, session: null });
  assert.ok(n.physical.A < 46);
});

test('physical note: through the runs, a sedentary Kin is told it is stiff; renewals do not count; illness silences it', async () => {
  const fake = fakeKindroid({ profile: { activityLevel: 'sedentary' } });
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  assert.equal(fake.tells().filter((c) => c[2].key === 'physical').length, 0, 'nothing on an ordinary day');
  fake.advance(61 * 60);
  fake.calls.length = 0;
  await run({ trigger: 'schedule' });
  const told = fake.tells().filter((c) => c[2].key === 'physical');
  assert.equal(told.length, 1);
  assert.equal(told[0][1], '[physical] Stiff from days without a walk or any exercise.');
  assert.equal(told[0][2].ttl, 4);
  // Told after body, health and cycle.
  const keys = fake.tells().map((c) => c[2].key);
  assert.equal(keys[keys.length - 1], 'physical');
  assert.equal(fake.entry().physical.stiff, true);
  let renewals = 0;
  let lastSent = fake.clock().getTime();
  for (let i = 0; i < 18; i += 1) {
    const before = fake.entry();
    fake.advance(15);
    fake.calls.length = 0;
    await run({ trigger: 'schedule' });
    const after = fake.entry();
    const phys = fake.tells().filter((c) => c[2].key === 'physical');
    if (phys.length) {
      lastSent = fake.clock().getTime();
      if (fake.tells().length === 1 && before.engine.day === after.engine.day) {
        assert.equal(after.tellsToday, before.tellsToday, 'a renewal is not a new note');
        renewals += 1;
      }
    }
    assert.ok(fake.clock().getTime() - lastSent < 4 * H, 'never lapses while it holds');
  }
  assert.ok(renewals >= 1);
  // Ill: not stiff, and the note is let go.
  const st = fake.status();
  st.kins.k1.health = newIllness('flu', 0.5, profile(), fake.clock());
  fake.files.set('status.json', JSON.stringify(st));
  fake.advance(15);
  fake.calls.length = 0;
  await run({ trigger: 'schedule' });
  assert.equal(fake.entry().physical.stiff, false);
  assert.equal(fake.tells().filter((c) => c[2].key === 'physical').length, 0);
  assert.equal(fake.entry().engine.physicalNote, null);
});

test('physical: the status entry keeps the shape the screen reads, and the screen shows it', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../screen/app.js', import.meta.url), 'utf8');
  assert.match(app, /Fitness and body/);
  assert.match(app, /Build and fitness/);
  assert.doesNotMatch(app, /PRESUMED_PLAN|stepPhysical/, 'the screen does not carry the physical engine');
  const fake = fakeKindroid({ profile: { activityLevel: 'athletic', bodyShape: 'athletic_muscular', frame: 'broad' } });
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  const n = normalizeEntry(fake.entry());
  assert.deepEqual(Object.keys(n.physical), ['band', 'fitness', 'shape', 'setPoint', 'stiff', 'sore', 'trend']);
  assert.deepEqual(n.physical, { band: 'athletic', fitness: 92, shape: 'athletic_muscular', setPoint: 'athletic_muscular', stiff: false, sore: false, trend: [] });
  assert.ok(n.needs.hunger.factors.some((f) => f.label === 'Fitness: athletic'));
});

// ------------------------------------------------------------ the independent review's findings

/** A Kin whose pregnancy is told, from the cycle module (conceived, then told by a test on the conception day). */
function toldPregnancy() {
  const { p, kinId, cs } = pregnantState();
  return { p, kinId, cs: { ...cs, pregnancy: { ...cs.pregnancy, told: true, toldBy: 'test', toldOn: cs.pregnancy.conceivedOn } } };
}

test('review 1: a told pregnancy and its postpartum (280 + 42 days) move neither F nor the band, for every activity level, even training', () => {
  const { p: base, kinId, cs } = toldPregnancy();
  for (const level of Object.keys(ACTIVITY_SEED_F)) {
    const p = normalizeProfile({ ...base, activityLevel: level });
    const from = Date.parse(`${cs.pregnancy.conceivedOn}T12:00:00Z`);
    let state = { ...emptyEngine(), cycleState: cs, physical: seedPhysical(null, p, new Date(from)) };
    const start = state.physical;
    let values = { hunger: 70 };
    let t = from;
    let heldDays = 0;
    for (let d = 0; d < 340; d += 1) {
      if (d % 2 === 0 && bodyHeld(state.cycleState)) applyExercise({ values, state, intensity: 'intense', focus: 'strength', at: new Date(t) });
      ({ values, state } = simulate({ values, state, from: new Date(t), to: new Date(t + 24 * H), profile: p, tz: 'UTC', kinId }));
      t += 24 * H;
      if (bodyHeld(state.cycleState)) {
        heldDays += 1;
        assert.equal(state.physical.F, start.F, `${level}: F frozen on day ${d}`);
        assert.equal(state.physical.band, level);
        assert.deepEqual(state.physical.trend, { shape: null, band: null }, `${level}: nothing to tell`);
      }
    }
    assert.ok(heldDays >= 280 + 42 - 30, `${level}: held ${heldDays} days`);
  }
});

test('review 2: the presumed plan is the profile\'s: after real training stops, a Kin detrains back to its profile\'s band', () => {
  for (const level of ['sedentary', 'normal']) {
    const p = profile({ activityLevel: level });
    const from = T0.getTime() + 12 * H;
    const trainTo = from + 42 * 24 * H;
    const to = trainTo + 150 * 24 * H;
    const acts = [];
    for (let d = 0; d < 42; d += 1) if ([0, 1, 3, 5].includes(d % 7)) acts.push({ at: from + d * 24 * H + 6 * H, intensity: 'intense', focus: 'general' });
    const { seen, state } = series({ p, kinId: `detrain-${level}`, from, to, cuts: everyFrom(from, to, 24 * H), acts });
    const peak = seen.filter((x) => x.t <= trainTo + 24 * H);
    assert.ok(peak.some((x) => x.band === 'active' || x.band === 'athletic'), `${level}: the training raised the band`);
    assert.equal(state.physical.band, level, `${level}: back to the profile's band`);
    assert.equal(daySession({ real: null, phys: { ...state.physical, band: 'athletic' }, profile: p, kinId: 'x', day: '2026-01-01' })?.kind ?? null,
      daySession({ real: null, phys: state.physical, profile: p, kinId: 'x', day: '2026-01-01' })?.kind ?? null, 'the plan ignores the band now');
  }
});

/**
 * The audit's scenarios through the engine (simulate and its rollover): each day a scene workout at noon, and the
 * day's meal points set to the day's demand + `offset`. A sedentary profile with F set to the audit's 40, so nothing
 * is presumed but the stiff walk (which moves no A or M).
 */
function engineRun({ shape = 'average', frame = 'medium', days = 180, scenario }) {
  const p = profile({ activityLevel: 'sedentary', bodyShape: shape, frame });
  const from = T0.getTime();
  let state = { ...emptyEngine(), physical: { ...seedPhysical(null, p, T0), F: 40, band: 'normal' } };
  let values = { hunger: 70 };
  const history = [];
  for (let d = 1; d <= days; d += 1) {
    const noon = from + (d - 1) * 24 * H + 12 * H;
    ({ values, state } = simulate({ values, state, from: new Date(noon - 12 * H), to: new Date(noon), profile: p, tz: 'UTC', kinId: 'k-engine' }));
    const sc = scenario(d);
    if (sc.workout) applyExercise({ values, state, intensity: sc.workout, focus: sc.focus || 'general', at: new Date(noon) });
    const fit = fitnessMult(state.physical, 'hunger');
    const demand = dailyDemand(p, { fitnessMult: fit ? fit.mult : 1, workoutPts: sc.workout ? WORKOUT_BURN[sc.workout] : 0 });
    state = { ...state, dailyIntake: Math.max(0.01, demand + (sc.offset || 0)) };
    ({ values, state } = simulate({ values, state, from: new Date(noon), to: new Date(noon + 12 * H), profile: p, tz: 'UTC', kinId: 'k-engine' }));
    history.push({ day: d, shape: state.physical.shape, band: state.physical.band, F: r1(state.physical.F), A: r1(state.physical.A), M: r1(state.physical.M) });
  }
  return history;
}

test('review 3: the calibrated pace holds through the engine (simulate and its rollover), not only in the model', () => {
  const dayOf = (h, shape) => h.findIndex((x) => x.shape === shape) + 1;
  const couch = engineRun({ scenario: () => ({ offset: 3.5 }) });
  assert.deepEqual([...new Set(couch.map((h) => h.shape))], ['average', 'curvy_soft', 'plus_size']);
  assert.equal(dayOf(couch, 'curvy_soft'), 22);
  assert.equal(dayOf(couch, 'plus_size'), 101);
  const diet = engineRun({ days: 60, scenario: () => ({ offset: -3.4 }) });
  assert.equal(dayOf(diet, 'slender'), 26);
  const lifting = [1, 3, 5, 6];
  const lifter = engineRun({ scenario: (d) => (d <= 90 && lifting.includes(d % 7) ? { workout: 'intense', focus: 'strength' } : {}) });
  assert.equal(dayOf(lifter, 'lean'), 34);
  assert.equal(dayOf(lifter, 'athletic_muscular'), 50);
  assert.equal(lifter[89].shape, 'athletic_muscular');
  assert.equal(lifter[89].band, 'athletic');
  assert.ok(lifter.findIndex((h) => h.band === 'athletic') + 1 <= 50);
  assert.equal(lifter[179].shape, 'average', 'back to the set-point');
  const power = engineRun({ frame: 'broad', days: 90, scenario: (d) => (lifting.includes(d % 7) ? { workout: 'intense', focus: 'strength', offset: 2.2 } : { offset: 2.0 }) });
  assert.equal(power[85].shape, 'stocky');
  // The engine's own lastBalanceStep stays on its ±1.5 / ±3.5 (health and the cycle read it): −3.4 is a mild deficit
  // for it and a strong one for the body.
  assert.equal(computeDailyBalance(6.6, profile()), 'mild_deficit');
  assert.equal(modelStep(-3.4), -2);
});

test('review 4: a presumed session burns nothing in the day\'s balance; only a real workout does', () => {
  const p = profile({ activityLevel: 'active' });
  const kinId = 'k-burn';
  let modDay = null;
  for (let d = 0; d < 7 && !modDay; d += 1) if (presumedSlot('active', kinId, addDays('2026-01-02', d)) === 'moderate') modDay = addDays('2026-01-02', d);
  const run = (real) => {
    const start = Date.parse(`${modDay}T00:00:00Z`);
    let state = { ...emptyEngine(), physical: seedPhysical(null, p, new Date(start)), day: modDay };
    let values = { hunger: 70 };
    ({ values, state } = simulate({ values, state, from: new Date(start), to: new Date(start + 12 * H), profile: p, tz: 'UTC', kinId }));
    if (real) applyExercise({ values, state, intensity: 'moderate', at: new Date(start + 12 * H) });
    state = { ...state, dailyIntake: 11.5 }; // the band's demand, without any burn
    ({ state } = simulate({ values, state, from: new Date(start + 12 * H), to: new Date(start + 25 * H), profile: p, tz: 'UTC', kinId }));
    return state.lastBalanceStep;
  };
  assert.equal(run(false), 'balanced', 'the presumed moderate session is not a deficit');
  assert.equal(run(true), 'mild_deficit', 'a real one burns 1.6');
});

test('review 5: a band or shape that F, A and M do not support is read again, and told nothing', async () => {
  const p = profile({ activityLevel: 'normal' });
  const now = new Date('2026-01-10T10:00:00Z');
  const phys = { ...seedPhysical(null, p, now), band: 'athletic', shape: 'plus_size' };
  const entry = normalizeEntry({ phase: 'tracking', needs: { hunger: { value: 70 } }, engine: { ...emptyEngine(), at: now.toISOString(), values: { hunger: 70 }, physical: phys } });
  assert.equal(entry.engine.physical.band, 'athletic', 'normalization alone keeps it (the screen cannot import the model)');
  let e = advance(entry, { profile: p, tz: 'UTC', now, kinId: 'k-damaged' });
  assert.equal(e.engine.physical.band, 'normal');
  assert.equal(e.engine.physical.shape, 'average');
  e = advance(normalizeEntry(e), { profile: p, tz: 'UTC', now: new Date(now.getTime() + 3 * 24 * H), kinId: 'k-damaged' });
  assert.deepEqual(e.engine.physical.trend, { shape: null, band: null });
  assert.deepEqual(e.physical.trend, []);
  assert.equal(physicalText(e.physical), null);
  // Inside the hysteresis, a stored band or shape is kept.
  const near = advance(normalizeEntry({ ...entry, engine: { ...entry.engine, physical: { ...phys, F: 56, band: 'normal', A: 46, M: 51, shape: 'average' } } }), { profile: p, tz: 'UTC', now, kinId: 'k-damaged' });
  assert.equal(near.engine.physical.band, 'normal');
  assert.equal(near.engine.physical.shape, 'average');
});

test('review 6: muscle gain follows the hardest workout\'s own focus', () => {
  const p = profile();
  const at = new Date('2026-01-05T10:00:00Z');
  const state = { ...emptyEngine(), physical: seedPhysical(null, p, at) };
  applyExercise({ values: {}, state, intensity: 'light', focus: 'strength', at });
  applyExercise({ values: {}, state, intensity: 'intense', focus: 'cardio', at: new Date(at.getTime() + H) });
  const merged = daySession({ real: state.dayExercise, phys: state.physical, profile: p, kinId: 'k', day: '2026-01-05' });
  const asIs = { kind: 'intense', focus: 'general', real: true };
  assert.deepEqual(merged, asIs);
  assert.ok(stepPhysical(state.physical, { session: merged }).M < stepPhysical(state.physical, { session: { kind: 'intense', focus: 'strength' } }).M);
});

test('review 7: stiffness is not told during any condition at its peak (a headache, an allergy), only once it is over', () => {
  const p = profile({ activityLevel: 'sedentary' });
  const now = new Date('2026-01-10T10:00:00Z');
  const stiffPhys = { ...seedPhysical(null, p, new Date(now.getTime() - 70 * H)) };
  const at = (health) => advance(normalizeEntry({
    phase: 'tracking', needs: { hunger: { value: 70 } }, health,
    engine: { ...emptyEngine(), at: now.toISOString(), values: { hunger: 70 }, physical: stiffPhys },
  }), { profile: p, tz: 'UTC', now, kinId: 'k-peak' }).physical.stiff;
  assert.equal(at(null), true);
  for (const condition of ['headache', 'allergy']) {
    const ill = { ...newIllness(condition, 0.5, p, now), progress: 0.4 };
    assert.equal(at(ill), false, `${condition} at its peak`);
    assert.equal(at({ ...ill, progress: 0.05 }), true, `${condition} starting: still told`);
  }
});
