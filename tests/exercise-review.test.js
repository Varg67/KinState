// Adversarial review of exercise: malformed events, inherited keys, the ceiling with every Thirst multiplier, a second
// workout inside the windows, chunked runs against one run, sweat over sweat, and the gate on the pre-turn values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, applyExercise, applySceneEvents } from '../src/core/engine.js';
import { normalizeEntry } from '../src/core/state.js';
import { UTC, prof, eng, D, H, mom, approx, inRange, chunked } from './needs/_helpers.js';

const AT = '2026-11-29T15:00:00Z';
const at = D(AT);
const iso = (ms) => new Date(ms).toISOString();
const later = (h) => new Date(at.getTime() + h * H);
const full = () => ({ hunger: 80, thirst: 80, energy: 80, hygiene: 80, mental: 50, fun: 50, social: 50, solitude: 80 });

test('review: an exercise event without a valid intensity is ignored and fun/social of the same turn still apply', () => {
  for (const bad of [undefined, null, '', 'extreme', 'Moderate', 5]) {
    const v = full();
    const s = eng();
    const r = applySceneEvents({ values: v, state: s, profile: prof(), at,
      events: [{ kind: 'exercise', intensity: bad }, { kind: 'fun', engagement: 'loved', duration: 'medium' }, { kind: 'social', mode: 'in_person', tone: 'warm', duration: 'medium' }] });
    assert.deepEqual(r.applied, ['social', 'fun'], `intensity ${String(bad)}`);
    assert.ok(v.fun > 50 && v.social > 50);
    assert.equal(v.energy, 80);
    assert.equal(s.lastExercise, null);
    assert.equal(s.postWorkoutThirstUntil, null);
  }
});

test('review: a malformed workout before a valid one: the valid one applies, once', () => {
  const v = full();
  const s = eng();
  const r = applySceneEvents({ values: v, state: s, profile: prof(), at,
    events: [{ kind: 'exercise', intensity: 'huge' }, { kind: 'exercise', intensity: 'light' }, { kind: 'exercise', intensity: 'intense' }, { kind: 'fun', engagement: 'loved', duration: 'short' }] });
  assert.deepEqual(r.applied, ['exercise']);
  assert.equal(v.energy, 72, 'only the first valid one (light)');
  assert.equal(v.fun, 50);
  assert.equal(s.lastExercise.intensity, 'light');
});

test('review: inherited keys as intensity (constructor, toString, __proto__) apply nothing and never make NaN', () => {
  for (const bad of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const v = full();
    const s = eng();
    assert.equal(applyExercise({ values: v, state: s, intensity: bad, at }), false, bad);
    assert.deepEqual(v, full());
    assert.equal(s.lastExercise, null);
    const w = full();
    const r = applySceneEvents({ values: w, state: eng(), profile: prof(), at, events: [{ kind: 'exercise', intensity: bad }] });
    assert.deepEqual(r.applied, []);
    inRange(assert, w);
  }
});

test('review: Thirst with every multiplier stays under the 14 ceiling, then × 0.33 asleep', () => {
  const s = eng({ alcoholDehydrateUntil: iso(later(2).getTime()) });
  applyExercise({ values: full(), state: s, intensity: 'light', at });
  const p = { hydration: 'forgets-to-drink' };
  // 7 × 1.2 × 1.3 × 1.25 = 13.65: below the ceiling, every factor counted once
  approx(assert, rateOf('thirst', mom(p, { state: s, at })).perHour, -13.65, 1e-9);
  const r = rateOf('thirst', mom(p, { state: s, at }));
  assert.equal(r.factors.filter((f) => f.label === 'After a workout').length, 1, 'not applied twice');
  // with a stomach bug at its peak (× 1.5) the raw 20.475 clamps to 14
  const sick = { condition: 'stomach', stage: 'peak' };
  assert.equal(rateOf('thirst', mom(p, { state: s, at, health: sick })).perHour, -14);
  approx(assert, rateOf('thirst', mom(p, { state: s, at, health: sick, asleep: true })).perHour, -14 * 0.33, 1e-9);
  // Hunger: big eater × pms × workout, clamped at 16
  const h = rateOf('hunger', mom({ appetite: 'big-eater' }, { state: s, at, phase: 'pms' }));
  assert.ok(-h.perHour <= 16 && -h.perHour > 10);
});

test('review: a second workout inside the windows moves both ends to 2 h and 2.5 h after it, never earlier', () => {
  const s = eng();
  const v = full();
  applyExercise({ values: v, state: s, intensity: 'intense', at });
  applyExercise({ values: v, state: s, intensity: 'light', at: later(1) });
  assert.equal(s.postWorkoutThirstUntil, iso(later(3).getTime()));
  assert.equal(s.postWorkoutHungerUntil, iso(later(3.5).getTime()));
  assert.equal(s.lastExercise.intensity, 'light');
  // the light one does not sweat: the 4 h of the intense one still count from 15:00
  assert.equal(s.soilState, 'sweaty');
  assert.equal(s.soilSince, AT.replace('Z', '.000Z'));
  // a moderate one sweats again, and fresh sweat restarts the 4 h (as intimacy does)
  applyExercise({ values: v, state: s, intensity: 'moderate', at: later(2) });
  assert.equal(s.soilSince, iso(later(2).getTime()));
  assert.equal(v.energy, 80 - 25 - 8 - 15);
  inRange(assert, v);
});

test('review: the windows through 15-minute runs equal one run, and the multiplier does not stick after the end', () => {
  const s = eng({ awakeSince: iso(at.getTime() - 2 * H) });
  const v0 = { hunger: 90, thirst: 90 };
  applyExercise({ values: v0, state: s, intensity: 'light', at });
  const one = simulate({ values: v0, state: s, from: at, to: later(4), profile: prof(), tz: UTC, health: null });
  const many = chunked({ values: v0, state: s, from: at, to: later(4), profile: prof(), tz: UTC });
  approx(assert, many.values.thirst, one.values.thirst, 1e-6);
  approx(assert, many.values.hunger, one.values.hunger, 1e-6);
  approx(assert, one.values.thirst, 90 - 2 * 8.75 - 2 * 7, 1e-6);
  approx(assert, one.values.hunger, 90 - 2.5 * 12.5 - 1.5 * 10, 1e-6);
  // the stored windows survive a JSON round trip of the whole entry and still drive the rate
  const back = normalizeEntry(JSON.parse(JSON.stringify({ engine: s }))).engine;
  assert.equal(rateOf('thirst', mom({}, { state: back, at: later(1) })).perHour, -8.75);
});

test('review: the +Mental gate reads the pre-turn Energy even when a meal or drink comes in the same turn', () => {
  // Energy 24 before the turn: halved, whatever else the turn does
  const v = { ...full(), energy: 24 };
  applySceneEvents({ values: v, state: eng(), profile: prof(), at, events: [{ kind: 'exercise', intensity: 'moderate' }, { kind: 'meal', portion: 'normal' }] });
  assert.equal(v.mental, 55);
  assert.equal(v.energy, 9);
  // Energy 25 before, 10 after the cost: the full +10
  const w = { ...full(), energy: 25 };
  applySceneEvents({ values: w, state: eng(), profile: prof(), at, events: [{ kind: 'exercise', intensity: 'moderate' }] });
  assert.equal(w.mental, 60);
  // a workout is not a social interaction: low Solitude does not zero it
  const x = { ...full(), solitude: 5 };
  applySceneEvents({ values: x, state: eng({ inSocialSince: AT }), profile: prof(), at, events: [{ kind: 'exercise', intensity: 'light' }] });
  assert.equal(x.mental, 60);
});

test('review: a workout with missing need values does not invent them or make NaN', () => {
  const v = { energy: 50 };
  const s = eng();
  assert.equal(applyExercise({ values: v, state: s, intensity: 'intense', focus: null, at }), true);
  assert.deepEqual(v, { energy: 25 });
  assert.equal(s.lastExercise.focus, 'general');
  assert.equal(s.soilState, 'sweaty');
});

test('a workout and a shower in one turn: the shower ends it, so the Kin is clean', async () => {
  const { applySceneEvents } = await import('../src/core/engine.js');
  const { emptyEngine } = await import('../src/core/tracker.js');
  const { normalizeProfile } = await import('../src/core/state.js');
  const at = new Date('2026-11-29T15:00:00Z');
  const values = { hygiene: 50, energy: 80, thirst: 70, mental: 50 };
  const state = { ...emptyEngine() };
  const { applied } = applySceneEvents({ values, state, profile: normalizeProfile({}), events: [{ kind: 'hygiene', action: 'shower' }, { kind: 'exercise', intensity: 'moderate' }], at });
  assert.deepEqual(applied, ['exercise', 'hygiene']);
  assert.equal(values.hygiene, 100);
  assert.equal(state.soilState, 'clean');
});

test('one sweat per turn: a "sweaty" event with a moderate workout takes −20, not −40', async () => {
  const { applySceneEvents } = await import('../src/core/engine.js');
  const { emptyEngine } = await import('../src/core/tracker.js');
  const { normalizeProfile } = await import('../src/core/state.js');
  const at = new Date('2026-11-29T15:00:00Z');
  const run = (events) => { const values = { hygiene: 80, energy: 80, thirst: 70, mental: 50 }; applySceneEvents({ values, state: { ...emptyEngine() }, profile: normalizeProfile({}), events, at }); return values.hygiene; };
  assert.equal(run([{ kind: 'hygiene', action: 'sweaty' }, { kind: 'exercise', intensity: 'moderate' }]), 60);
  assert.equal(run([{ kind: 'hygiene', action: 'sweaty' }, { kind: 'hygiene', action: 'sweaty' }]), 60);
  assert.equal(run([{ kind: 'hygiene', action: 'sweaty' }, { kind: 'exercise', intensity: 'light' }]), 60, 'a light workout does not sweat, the event does');
});
