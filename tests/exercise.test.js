// Exercise in a scene: Energy by intensity, sweat and Thirst on moderate and intense, the post-workout Hunger and
// Thirst windows, the gated +Mental, its place among one turn's events, and the new engine fields on disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rateOf, simulate, applyExercise, applySceneEvents, SWEAT_HYGIENE,
} from '../src/core/engine.js';
import { normalizeEntry } from '../src/core/state.js';
import { emptyEngine } from '../src/core/tracker.js';
import { UTC, prof, eng, D, H, mom, approx, inRange } from './needs/_helpers.js';

const AT = '2026-11-29T15:00:00Z';
const at = D(AT);
const iso = (ms) => new Date(ms).toISOString();
const full = () => ({ hunger: 80, thirst: 80, energy: 80, hygiene: 80, mental: 50, fun: 50, social: 50, solitude: 80 });

test('exercise: light costs 8 Energy, gives +10 Mental, no sweat and no Thirst drop', () => {
  const v = full();
  const s = eng();
  assert.equal(applyExercise({ values: v, state: s, intensity: 'light', focus: 'cardio', at }), true);
  assert.equal(v.energy, 72);
  assert.equal(v.mental, 60);
  assert.equal(v.thirst, 80);
  assert.equal(v.hygiene, 80);
  assert.equal(s.soilState, 'clean');
  assert.equal(s.soilSince, null);
  assert.deepEqual(s.lastExercise, { at: AT.replace('Z', '.000Z'), intensity: 'light', focus: 'cardio' });
  assert.equal(s.postWorkoutThirstUntil, iso(at.getTime() + 2 * H));
  assert.equal(s.postWorkoutHungerUntil, iso(at.getTime() + 2.5 * H));
});

test('exercise: moderate costs 15 Energy, sweats (Hygiene −20) and Thirst −15, +10 Mental', () => {
  const v = full();
  const s = eng();
  applyExercise({ values: v, state: s, intensity: 'moderate', focus: 'strength', at });
  assert.equal(v.energy, 65);
  assert.equal(v.hygiene, 80 - SWEAT_HYGIENE);
  assert.equal(v.thirst, 65);
  assert.equal(v.mental, 60);
  assert.equal(s.soilState, 'sweaty');
  assert.equal(s.soilSince, iso(at.getTime()));
  assert.equal(s.lastExercise.focus, 'strength');
});

test('exercise: intense costs 25 Energy, sweats, Thirst −15, and gives no Mental', () => {
  const v = full();
  const s = eng();
  applyExercise({ values: v, state: s, intensity: 'intense', at });
  assert.equal(v.energy, 55);
  assert.equal(v.hygiene, 60);
  assert.equal(v.thirst, 65);
  assert.equal(v.mental, 50);
  assert.equal(s.soilState, 'sweaty');
  assert.equal(s.lastExercise.focus, 'general', 'no focus given: general');
});

test('exercise: values clamp at 0, an already dirty Kin stays dirty, an unknown intensity applies nothing', () => {
  const v = { energy: 10, thirst: 5, hygiene: 10, mental: 50 };
  const dirtySince = iso(at.getTime() - H);
  const s = eng({ soilState: 'dirty', soilSince: dirtySince });
  applyExercise({ values: v, state: s, intensity: 'intense', at });
  assert.deepEqual([v.energy, v.thirst, v.hygiene], [0, 0, 0]);
  assert.equal(s.soilState, 'dirty');
  assert.equal(s.soilSince, dirtySince);
  inRange(assert, v);
  const w = full();
  const s2 = eng();
  assert.equal(applyExercise({ values: w, state: s2, intensity: 'extreme', at }), false);
  assert.deepEqual(w, full());
  assert.equal(s2.lastExercise, null);
  assert.equal(s2.postWorkoutThirstUntil, null);
});

test('exercise: moderate sweat dries after 4 h through simulate', () => {
  const v = full();
  const s = eng({ awakeSince: iso(at.getTime() - 6 * H) });
  applyExercise({ values: v, state: s, intensity: 'moderate', at });
  const mid = simulate({ values: v, state: s, from: at, to: new Date(at.getTime() + 3.5 * H), profile: prof(), tz: UTC, health: null });
  assert.equal(mid.state.soilState, 'sweaty');
  const end = simulate({ values: v, state: s, from: at, to: new Date(at.getTime() + 4.25 * H), profile: prof(), tz: UTC, health: null });
  assert.equal(end.state.soilState, 'clean');
  assert.equal(end.state.soilSince, null);
});

test('exercise: Thirst × 1.25 for 2 h and Hunger × 1.25 for 2.5 h in rateOf, shown as "After a workout"', () => {
  const s = eng();
  applyExercise({ values: full(), state: s, intensity: 'light', at });
  const rate = (id, offH) => rateOf(id, mom({}, { state: s, at: new Date(at.getTime() + offH * H) }));
  assert.equal(rate('thirst', 0).perHour, -8.75);
  assert.equal(rate('hunger', 0).perHour, -12.5);
  assert.ok(rate('thirst', 1).factors.some((f) => f.label === 'After a workout' && f.value === '× 1.25'));
  assert.ok(rate('hunger', 1).factors.some((f) => f.label === 'After a workout'));
  assert.equal(rate('thirst', 1.99).perHour, -8.75);
  assert.equal(rate('thirst', 2).perHour, -7, 'window ends at 2 h');
  assert.ok(!rate('thirst', 2).factors.some((f) => f.label === 'After a workout'));
  assert.equal(rate('hunger', 2.49).perHour, -12.5);
  assert.equal(rate('hunger', 2.5).perHour, -10, 'window ends at 2.5 h');
  // before the floor/ceiling clamp, and the asleep multiplier after it
  const asleep = rateOf('thirst', mom({}, { state: s, at, asleep: true }));
  approx(assert, asleep.perHour, -8.75 * 0.33, 1e-9);
  const big = rateOf('hunger', mom({ appetite: 'big-eater' }, { state: { ...s, mealProfile: 'sugary', mealProfileUntil: iso(at.getTime() + H) }, at }));
  assert.ok(-big.perHour <= 16, 'still capped by the ceiling');
});

test('exercise: the windows through simulate: Thirst 2 h at 8.75 then 7; Hunger 2.5 h at 12.5 then 10', () => {
  const s = eng({ awakeSince: iso(at.getTime() - 2 * H) });
  const v0 = { hunger: 90, thirst: 90 };
  applyExercise({ values: v0, state: s, intensity: 'light', at });
  const run = (h) => simulate({ values: v0, state: s, from: at, to: new Date(at.getTime() + h * H), profile: prof(), tz: UTC, health: null }).values;
  approx(assert, run(2).thirst, 90 - 17.5, 1e-6);
  approx(assert, run(3).thirst, 90 - 17.5 - 7, 1e-6);
  approx(assert, run(2.5).hunger, 90 - 31.25, 1e-6);
  approx(assert, run(3).hunger, 90 - 31.25 - 5, 1e-6);
});

test('exercise: +Mental gates: Tipsy gives 0, low Energy before the turn halves it, its own cost does not', () => {
  const v = full();
  applyExercise({ values: v, state: eng({ alcoholUnits: 2.0 }), intensity: 'light', at });
  assert.equal(v.mental, 50, 'Tipsy: no gain');
  const tired = { ...full(), energy: 20 };
  applyExercise({ values: tired, state: eng(), intensity: 'light', at });
  assert.equal(tired.mental, 55, 'Energy 20 before: half');
  assert.equal(tired.energy, 12);
  // Energy 30 before; the moderate cost leaves 15, but the gate reads the snapshot
  const r = { ...full(), energy: 30 };
  applySceneEvents({ values: r, state: eng(), profile: prof(), at, events: [{ kind: 'exercise', intensity: 'moderate' }] });
  assert.equal(r.energy, 15);
  assert.equal(r.mental, 60);
  // gated on the live values instead, it would be halved
  const live = { ...full(), energy: 15 };
  applyExercise({ values: live, state: eng(), intensity: 'light', at, snapshot: { energy: 15 } });
  assert.equal(live.mental, 55);
});

test('applySceneEvents: meal + exercise + fun applies the meal and the workout, not the fun', () => {
  const v = { ...full(), hunger: 30 };
  const s = eng();
  const r = applySceneEvents({
    values: v, state: s, profile: prof(), at,
    events: [{ kind: 'fun', engagement: 'loved', duration: 'medium' }, { kind: 'exercise', intensity: 'moderate', focus: 'cardio' },
      { kind: 'meal', portion: 'normal' }],
  });
  assert.deepEqual(r.applied, ['meal', 'exercise']);
  assert.ok(v.hunger > 30);
  assert.equal(v.fun, 50);
  assert.equal(s.funSession, null);
  assert.equal(v.energy, 65);
  assert.equal(s.soilState, 'sweaty');
  assert.deepEqual(s.lastExercise, { at: iso(at.getTime()), intensity: 'moderate', focus: 'cardio' });
  inRange(assert, v);
});

test('applySceneEvents: intimacy wins over exercise, which is then not applied', () => {
  const v = full();
  const s = eng();
  const r = applySceneEvents({ values: v, state: s, profile: prof(), at, events: [{ kind: 'exercise', intensity: 'intense' }, { kind: 'intimacy' }] });
  assert.deepEqual(r.applied, ['intimacy']);
  assert.equal(v.energy, 68, 'only intimacy’s −12');
  assert.equal(s.lastExercise, null);
  assert.equal(s.postWorkoutHungerUntil, null);
});

test('exercise fields: emptyEngine has them, they survive a JSON round trip, old and damaged files fall back', () => {
  const e = emptyEngine();
  assert.equal(e.lastExercise, null);
  assert.equal(e.postWorkoutThirstUntil, null);
  assert.equal(e.postWorkoutHungerUntil, null);
  const s = eng();
  applyExercise({ values: full(), state: s, intensity: 'moderate', focus: 'strength', at });
  const back = normalizeEntry(JSON.parse(JSON.stringify({ engine: s }))).engine;
  assert.deepEqual(back.lastExercise, s.lastExercise);
  assert.equal(back.postWorkoutThirstUntil, s.postWorkoutThirstUntil);
  assert.equal(back.postWorkoutHungerUntil, s.postWorkoutHungerUntil);
  const old = { ...emptyEngine() };
  delete old.lastExercise; delete old.postWorkoutThirstUntil; delete old.postWorkoutHungerUntil;
  const oldBack = normalizeEntry({ engine: old }).engine;
  assert.equal(oldBack.lastExercise, null);
  assert.equal(oldBack.postWorkoutThirstUntil, null);
  const bad = normalizeEntry({ engine: { ...emptyEngine(), lastExercise: { at: 'x', intensity: 'light' }, postWorkoutHungerUntil: 42 } }).engine;
  assert.equal(bad.lastExercise, null);
  assert.equal(bad.postWorkoutHungerUntil, null);
  const odd = normalizeEntry({ engine: { ...emptyEngine(), lastExercise: { at: AT, intensity: 'intense', focus: 'yoga' } } }).engine;
  assert.deepEqual(odd.lastExercise, { at: AT, intensity: 'intense', focus: 'general' });
  // nothing NaN after a workout and a day of time
  const v = full();
  const s2 = eng({ awakeSince: iso(at.getTime() - H) });
  applyExercise({ values: v, state: s2, intensity: 'intense', at });
  const r = simulate({ values: v, state: s2, from: at, to: new Date(at.getTime() + 24 * H), profile: prof(), tz: UTC, health: null });
  inRange(assert, r.values);
});
