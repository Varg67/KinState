// Hunger: base 10/h awake, floor 5, ceiling 16, ×0.5 asleep (clamp BEFORE asleep).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applyMeal, computeDailyBalance, MAX_GAP_H } from '../../src/core/engine.js';
import { bandOf, factOf, uiVal } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { SP, UTC, prof, eng, D, H, mom, approx, sim, chunked, allNeeds, needState, inRange } from './_helpers.js';

const r = (p, extra) => -rateOf('hunger', mom(p, extra)).perHour;
const NO_SLEEP = { sleepFrom: '00:00', sleepTo: '00:00' };

test('hunger rateOf: hand-derived rates for profile, meal profile, cycle and health', () => {
  assert.equal(r(), 10);
  assert.equal(r({ appetite: 'light' }), 8);
  assert.equal(r({ appetite: 'big-eater' }), 12.5);
  assert.equal(r({}, { phase: 'pms' }), 12);
  assert.equal(r({}, { phase: 'period' }), 10, 'period has no hunger effect');
  const until = '2026-11-29T16:00:00Z';
  assert.equal(r({}, { state: eng({ mealProfile: 'sugary', mealProfileUntil: until }) }), 12);
  assert.equal(r({}, { state: eng({ mealProfile: 'rich', mealProfileUntil: until }) }), 9);
  assert.equal(r({}, { state: eng({ mealProfile: 'sugary', mealProfileUntil: '2026-11-29T14:00:00Z' }) }), 10, 'expired window');
  assert.equal(r({}, { health: { condition: 'flu', stage: 'peak' } }), 6);
  assert.equal(r({}, { health: { condition: 'flu', stage: 'start' } }), 8); // 1 + (0.6-1)*0.5 = 0.8
  assert.equal(r({}, { health: { condition: 'stomach', stage: 'peak' } }), 10, 'stomach does not change the hunger rate');
});

test('hunger rateOf: floor/ceiling clamp applied to the awake rate BEFORE the ×0.5 asleep', () => {
  const sug = { state: eng({ mealProfile: 'sugary', mealProfileUntil: '2026-11-29T16:00:00Z' }), phase: 'pms' };
  approx(assert, r({ appetite: 'big-eater' }, sug), 16, 1e-9, 'big×pms×sugary 18 → ceiling 16');
  approx(assert, r({ appetite: 'big-eater' }, { ...sug, asleep: true }), 8, 1e-9, 'asleep: 16×0.5');
  approx(assert, r({ appetite: 'light' }, { health: { condition: 'flu', stage: 'peak' } }), 5, 1e-9, '4.8 → floor 5');
  approx(assert, r({ appetite: 'light' }, { health: { condition: 'flu', stage: 'peak' }, asleep: true }), 2.5, 1e-9, 'floor 5 × 0.5');
  assert.equal(r({}, { asleep: true }), 5);
});

test('hunger simulate: 1 h awake, 8 h night (São Paulo), 12 h across the sleep window', () => {
  const a = sim({ values: { hunger: 100 }, from: D('2026-11-29T15:00:00Z'), to: D('2026-11-29T16:00:00Z') });
  approx(assert, a.values.hunger, 90, 1e-6);
  const night = sim({ values: { hunger: 100 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP });
  approx(assert, night.values.hunger, 60, 1e-6, '8 h × 5');
  // 21:00 → 09:00 local: 2 h awake (20) + 8 h asleep (40) + 2 h awake (20) = 80
  const x = sim({ values: { hunger: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP });
  approx(assert, x.values.hunger, 20, 1e-6);
});

test('hunger simulate: 24 h stays in [0,100], hits 0 at the hand-computed time and stays there', () => {
  const from = D('2026-11-29T07:00:00Z'); // UTC wake time
  const at16 = sim({ values: { hunger: 100 }, from, to: D('2026-11-29T16:00:00Z') });
  approx(assert, at16.values.hunger, 10, 1e-6);
  const at17 = sim({ values: { hunger: 100 }, from, to: D('2026-11-29T17:00:00Z') });
  assert.equal(at17.values.hunger, 0);
  const day = sim({ values: { hunger: 100 }, from, to: D('2026-11-30T07:00:00Z') });
  assert.equal(day.values.hunger, 0);
  inRange(assert, day.values);
});

test('hunger simulate: PMS → period across local midnight in São Paulo switches 12/h → 10/h', () => {
  // lastPeriod 2026-11-02, length 28: 29 Nov local = day 28 (pms), 30 Nov local = day 1 (period)
  const p = prof({ ...NO_SLEEP, cycle: true, cycleLength: 28, lastPeriod: '2026-11-02' });
  const x = simulate({ values: { hunger: 100 }, state: eng(), from: D('2026-11-30T02:00:00Z'), to: D('2026-11-30T04:00:00Z'), profile: p, tz: SP, health: null });
  approx(assert, x.values.hunger, 78, 1e-6, '1 h × 12 + 1 h × 10');
});

test('hunger simulate: step size does not bias (one 24 h run vs 15-min and 7-min chunks)', () => {
  const p = prof();
  const base = { values: { hunger: 100 }, state: eng(), profile: p, tz: SP };
  const from = D('2026-11-29T20:02:00Z');
  const to = D('2026-11-30T08:02:00Z');
  const one = simulate({ ...base, from, to, health: null });
  const c15 = chunked({ ...base, from, to, chunkMin: 15 });
  const c7 = chunked({ ...base, from, to, chunkMin: 7 });
  approx(assert, c15.values.hunger, one.values.hunger, 0.25, '15-min chunks');
  approx(assert, c7.values.hunger, one.values.hunger, 0.3, '7-min chunks (boundary quantization ≤ 1 step)');
});

test('applyMeal: portions, cap at 100, stuffed, stomach absorption, Thirst side effect, intake points', () => {
  const at = D('2026-11-29T12:00:00Z');
  for (const [portion, gain] of [['snack', 20], ['light', 40], ['normal', 60], ['heavy', 80]]) {
    const v = { hunger: 10 }; const s = eng();
    assert.equal(applyMeal({ values: v, state: s, portion, at }), gain);
    assert.equal(v.hunger, 10 + gain);
  }
  const v = { hunger: 60, thirst: 50 }; const s = eng({ dailyIntake: 1 });
  applyMeal({ values: v, state: s, portion: 'heavy', mealProfile: 'sugary', at });
  assert.equal(v.hunger, 100, 'capped');
  assert.equal(s.stuffedUntil, '2026-11-29T14:00:00.000Z', 'overflow 40 ≥ 30');
  assert.equal(v.thirst, 38, 'heavy without drink: −12');
  assert.equal(s.mealProfile, 'sugary');
  assert.equal(s.mealProfileUntil, '2026-11-29T14:00:00.000Z');
  assert.equal(s.dailyIntake, 1 + 4.5 + 0.5);
  const v2 = { hunger: 80, thirst: 50 }; const s2 = eng();
  applyMeal({ values: v2, state: s2, portion: 'normal', withDrink: true, at });
  assert.equal(v2.thirst, 50, 'withDrink: no thirst drop');
  assert.equal(s2.stuffedUntil, '2026-11-29T14:00:00.000Z', '80+60: overflow 40');
});

test('applyMeal: overflow exactly 30 sets stuffed, 29 does not; stomach absorption by stage', () => {
  const at = D('2026-11-29T12:00:00Z');
  const s = eng(); applyMeal({ values: { hunger: 50 }, state: s, portion: 'heavy', at });
  assert.equal(s.stuffedUntil, '2026-11-29T14:00:00.000Z', '50+80−100 = 30');
  const s2 = eng(); applyMeal({ values: { hunger: 49 }, state: s2, portion: 'heavy', at });
  assert.equal(s2.stuffedUntil, null);
  const s2b = eng(); applyMeal({ values: { hunger: 70 }, state: s2b, portion: 'normal', at });
  assert.equal(s2b.stuffedUntil, null, 'a normal meal stuffs only from Hunger 80 up');
  assert.equal(applyMeal({ values: { hunger: 0 }, state: eng(), portion: 'normal', health: { condition: 'stomach', stage: 'peak' }, at }), 30);
  assert.equal(applyMeal({ values: { hunger: 0 }, state: eng(), portion: 'normal', health: { condition: 'stomach', stage: 'start' }, at }), 45);
  const s3 = eng({ starvingSince: '2026-11-29T10:00:00Z' });
  applyMeal({ values: { hunger: 5 }, state: s3, portion: 'snack', at });
  assert.equal(s3.starvingSince, '2026-11-29T10:00:00Z', '5+20 = 25 < 30 keeps starving');
  const s4 = eng({ starvingSince: '2026-11-29T10:00:00Z' });
  applyMeal({ values: { hunger: 10 }, state: s4, portion: 'snack', at });
  assert.equal(s4.starvingSince, null, '30 clears');
});

test('applyMeal → simulate: a sugary meal raises the rate to 12/h for exactly 2 h', () => {
  const at = D('2026-11-29T12:00:00Z');
  const v = { hunger: 40 }; const s = eng();
  applyMeal({ values: v, state: s, portion: 'normal', mealProfile: 'sugary', at });
  const x = sim({ values: v, state: s, from: at, to: D('2026-11-29T15:00:00Z') });
  approx(assert, x.values.hunger, 100 - 24 - 10, 1e-6);
});

test('computeDailyBalance: demand 10 × appetite', () => {
  assert.equal(computeDailyBalance(10, prof()), 'balanced');
  assert.equal(computeDailyBalance(6.5, prof()), 'strong_deficit');
  assert.equal(computeDailyBalance(8.5, prof()), 'mild_deficit');
  assert.equal(computeDailyBalance(11.5, prof()), 'mild_surplus');
  assert.equal(computeDailyBalance(13.5, prof()), 'strong_surplus');
  assert.equal(computeDailyBalance(10, prof({ appetite: 'big-eater' })), 'mild_deficit');
});

test('hunger bands at 49.5/50, 29.5/30, 14.5/15 and the facts', () => {
  assert.equal(bandOf(49.5), 'ok');
  assert.equal(bandOf(49.49), 'mild');
  assert.equal(factOf('hunger', 49.49), 'Hungry');
  assert.equal(bandOf(29.5), 'mild');
  assert.equal(factOf('hunger', 29.49), 'Starving');
  assert.equal(bandOf(14.5), 'moderate');
  assert.equal(factOf('hunger', 14.49), 'Sick with hunger');
});

test('hunger nextChanges: hand-computed band times (awake, and across bedtime)', () => {
  const n = nextChanges({ values: { hunger: 60 }, state: eng(), now: D('2026-11-29T15:00:00Z'), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.hunger, { text: 'Hungry', at: '2026-11-29T16:05:00.000Z' }); // 49.5 at +63 min → step +65
  const n2 = nextChanges({ values: { hunger: 55 }, state: eng(), now: D('2026-11-29T01:30:00Z'), profile: prof(), tz: SP, health: null });
  assert.deepEqual(n2.hunger, { text: 'Hungry', at: '2026-11-29T02:10:00.000Z' }); // 50 at bedtime, then 5/h
  const n3 = nextChanges({ values: { hunger: 0 }, state: eng(), now: D('2026-11-29T15:00:00Z'), profile: prof(), tz: UTC, health: null });
  assert.equal(n3.hunger, null, 'already strong: nothing next');
});

test('hunger bodyNote: words, last meal, stuffed and Maslow', () => {
  const now = D('2026-11-29T15:00:00Z');
  const e = eng({ lastMealAt: '2026-11-29T11:00:00Z' });
  const b = bodyNote({ needs: allNeeds({ hunger: 34 }), note: null, bladderToldAt: null, engine: e, now, tz: UTC });
  assert.equal(b.text, '[body, 3:00 PM] Hunger: hungry (last ate 4 h ago)');
  const full = bodyNote({ needs: allNeeds({ hunger: 95 }), note: null, bladderToldAt: null, engine: eng({ stuffedUntil: '2026-11-29T16:00:00Z' }), now, tz: UTC });
  assert.equal(full.text, '[body, 3:00 PM] Hunger: uncomfortably full (ate a heavy meal recently)');
  const m = bodyNote({ needs: allNeeds({ hunger: 10, social: 40 }), note: null, bladderToldAt: null, engine: eng(), now, tz: UTC });
  assert.equal(m.text, '[body, 3:00 PM] Hunger: sick with hunger · You can act on this naturally in the scene or mention it if it fits.');
});

test('hunger edge cases: missing, 0, 100, zero-length, time backwards, huge gap', () => {
  const from = D('2026-11-29T15:00:00Z');
  const none = sim({ values: { thirst: 50 }, from, to: D('2026-11-29T16:00:00Z') });
  assert.equal('hunger' in none.values, false);
  assert.equal(sim({ values: { hunger: 0 }, from, to: D('2026-11-29T16:00:00Z') }).values.hunger, 0);
  assert.equal(sim({ values: { hunger: 100 }, from, to: from }).values.hunger, 100);
  assert.equal(sim({ values: { hunger: 77.7 }, from, to: D('2026-11-29T14:00:00Z') }).values.hunger, 77.7);
  const big = sim({ values: { hunger: 100, energy: 100 }, from, to: new Date(from.getTime() + 500 * H) });
  const cap = sim({ values: { hunger: 100, energy: 100 }, from, to: new Date(from.getTime() + MAX_GAP_H * H) });
  assert.deepEqual(big.values, cap.values, 'gap capped at MAX_GAP_H');
  inRange(assert, big.values);
});

test('awakeOverride (first activation "awake" just after bedtime): hunger runs at the awake rate all night', () => {
  // 23:05 local (02:05Z) → 07:00 local (10:00Z): asleep should be 7 h 55 min × 5 = 39.58; with the override it is × 10
  const from = D('2026-11-29T02:05:00Z');
  const to = D('2026-11-29T10:00:00Z');
  const withOverride = simulate({ values: { hunger: 100 }, state: eng({ awakeOverride: true }), from, to, profile: prof(), tz: SP, health: null });
  const plain = simulate({ values: { hunger: 100 }, state: eng(), from, to, profile: prof(), tz: SP, health: null });
  approx(assert, plain.values.hunger, 100 - 5 * (7 + 55 / 60), 1e-6);
  // Correct behavior: the Kin goes to sleep at some point of that night, so it must lose less than awake all night.
  assert.ok(withOverride.values.hunger > 100 - 10 * (7 + 55 / 60) + 1, `hunger ${withOverride.values.hunger}: awake rate all night`);
});
