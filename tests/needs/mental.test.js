// Mental: base 3.5/h awake × resilience × max(scene/work, tense 1.6) × bodily strain (smooth curve toward 1.9),
// clamp [1.5, 14]; asleep +10 × quality; quiet_rest +8 / strain, never above what sleep gives.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, mentalBodyFactor, isWorking, applyDrink, applyHygiene, applyIntimacy, applySocialActivity } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { startingValues } from '../../src/core/bootstrap.js';
import { SP, UTC, prof, eng, D, mom, approx, sim, chunked, allNeeds, inRange, mBody } from './_helpers.js';

const r2 = (n) => Math.round(n * 100) / 100;

const AT = '2026-11-29T15:00:00Z'; // Sunday
const r = (p, extra) => rateOf('mental', mom(p, extra)).perHour; // signed
const tense = (min = 0) => eng({ lastChatActivityAt: new Date(D(AT).getTime() - min * 60000).toISOString(), socialMode: 'text', socialTone: 'tense' });

test('mental rateOf by hand: resilience, work load, scene, tense conflict', () => {
  approx(assert, r(), -3.5, 1e-9);
  approx(assert, r({ cognitiveResilience: 'sensitive' }), -4.2, 1e-9);
  approx(assert, r({ cognitiveResilience: 'resilient' }), -2.8, 1e-9);
  approx(assert, r({}, { inWorkSchedule: true }), -4.9, 1e-9);
  approx(assert, r({ workLoad: 'light' }, { inWorkSchedule: true }), -3.85, 1e-9);
  approx(assert, r({ workLoad: 'heavy' }, { inWorkSchedule: true }), -5.95, 1e-9);
  approx(assert, r({}, { state: eng({ cognitiveMode: 'focused_work' }), inWorkSchedule: true }), -5.25, 1e-9, 'scene replaces work');
  approx(assert, r({}, { state: eng({ cognitiveMode: 'intense_strain' }) }), -6.3, 1e-9);
  approx(assert, r({}, { state: tense(0) }), -5.6, 1e-9);
  approx(assert, r({}, { state: { ...tense(0), cognitiveMode: 'intense_strain' } }), -6.3, 1e-9, 'max(1.8, 1.6)');
  approx(assert, r({}, { state: tense(20) }), -3.5, 1e-9, 'holdover: not active');
});

test('mentalBodyFactor: every additive term, then the smooth curve toward 1.9', () => {
  const f = (values, extra = {}) => mentalBodyFactor({ values, state: eng(), ...extra }, D(AT).getTime());
  approx(assert, f({}), 1, 1e-9);
  approx(assert, f({ energy: 29 }), mBody(0.3), 1e-9);
  approx(assert, f({ hunger: 14 }), mBody(0.25), 1e-9);
  approx(assert, f({ thirst: 14 }), mBody(0.25), 1e-9);
  approx(assert, f({ hygiene: 14 }), mBody(0.1), 1e-9);
  approx(assert, f({ desire: 14 }), mBody(0.15), 1e-9);
  approx(assert, f({}, { health: { condition: 'headache', stage: 'start' } }), mBody(0.175), 1e-9);
  approx(assert, f({}, { phase: 'pms' }), mBody(0.1), 1e-9);
  approx(assert, f({}, { phase: 'pms', profile: { symptoms: 'intense' } }), mBody(0.2), 1e-9);
  approx(assert, f({}, { phase: 'period_heavy' }), mBody(0.15), 1e-9, 'cramps, moderate');
  approx(assert, f({}, { phase: 'period_heavy', profile: { symptoms: 'intense' } }), mBody(0.3), 1e-9, 'strong cramps');
  approx(assert, f({}, { phase: 'period_heavy', profile: { symptoms: 'mild' } }), 1, 1e-9, 'no cramps');
  approx(assert, f({}, { phase: 'period_light' }), 1, 1e-9, 'no cramps on the light days');
  approx(assert, f({}, { phase: 'period_heavy', profile: { symptoms: 'intense', contraception: 'pill' } }), mBody(0.15), 1e-9, 'the pill halves them');
  approx(assert, mentalBodyFactor({ values: {}, state: eng({ alcoholUnits: 2 }) }, 0), mBody(0.3), 1e-9);
  approx(assert, f({ bladder: 1, energy: 1, hunger: 1, thirst: 1, solitude: 1 }), mBody(1.45), 1e-9);
  assert.ok(f({ bladder: 1, energy: 1, hunger: 1, thirst: 1, solitude: 1 }) < 1.9);
});

test('mental rateOf: strain multiplies, the ceiling 14 holds, quiet rest divides, asleep +10 × q', () => {
  approx(assert, r({}, { values: { energy: 20 }, phase: 'period' }), -r2(3.5 * mBody(0.45)), 1e-9);
  approx(assert, r({ cognitiveResilience: 'sensitive' }, { values: { energy: 1, bladder: 1, hunger: 1 }, state: eng({ cognitiveMode: 'intense_strain' }) }), -r2(3.5 * 1.2 * 1.8 * mBody(0.95)), 1e-9);
  approx(assert, r({}, { state: eng({ cognitiveMode: 'quiet_rest' }) }), 8, 1e-9);
  approx(assert, r({}, { state: eng({ cognitiveMode: 'quiet_rest' }), values: { energy: 20, hygiene: 10, desire: 10, social: 10, fun: 10 } }), r2(8 / mBody(0.85)), 1e-9, '8 / strain');
  approx(assert, r({}, { asleep: true, sleepQuality: 0.85 }), 8.5, 1e-9);
});

test('mental simulate: work hours on a Monday vs Sunday, the night, 12 h, chunking', () => {
  // Monday 30 Nov 10:00 local = 13:00Z (work 09–18)
  approx(assert, sim({ values: { mental: 80 }, from: D('2026-11-30T13:00:00Z'), to: D('2026-11-30T14:00:00Z'), tz: SP }).values.mental, 75.1, 1e-6);
  approx(assert, sim({ values: { mental: 80 }, from: D('2026-11-29T13:00:00Z'), to: D('2026-11-29T14:00:00Z'), tz: SP }).values.mental, 76.5, 1e-6);
  // Sunday 21:00 → Monday 09:00 local: 43 → 100 (cap) → 93
  approx(assert, sim({ values: { mental: 50 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.mental, 93, 1e-6);
  // Monday 08:00 → 19:00 local: 1 h free, 9 h work, 1 h free → 100 − 3.5 − 44.1 − 3.5 = 48.9
  approx(assert, sim({ values: { mental: 100 }, from: D('2026-11-30T11:00:00Z'), to: D('2026-11-30T22:00:00Z'), tz: SP }).values.mental, 48.9, 1e-6);
  const base = { values: { mental: 100 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-30T11:03:00Z'); const to = D('2026-11-30T22:03:00Z');
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.mental, simulate({ ...base, from, to, health: null }).values.mental, 0.2);
});

test('isWorking: a night shift (22:00–06:00) on a weekday continues past midnight into Saturday', () => {
  const p = prof({ workFrom: '22:00', workTo: '06:00', sleepFrom: '08:00', sleepTo: '16:00' });
  assert.equal(isWorking(D('2026-11-28T01:00:00Z'), p, SP), true, 'Friday 22:00 local');
  assert.equal(isWorking(D('2026-11-28T05:00:00Z'), p, SP), true, 'Saturday 02:00 local, same Friday shift');
});

test('isWorking: no phantom shift on Monday 00:00–06:00 when Sunday 22:00 was not a work start', () => {
  const p = prof({ workFrom: '22:00', workTo: '06:00', sleepFrom: '08:00', sleepTo: '16:00' });
  assert.equal(isWorking(D('2026-11-29T01:00:00Z'), p, SP), false, 'Saturday 22:00 local');
  assert.equal(isWorking(D('2026-11-30T05:00:00Z'), p, SP), false, 'Monday 02:00 local, after a Sunday that had no shift');
});

test('mental refills: caffeine +5 × dose, shower +8, intimacy +15, warm social +delta/4', () => {
  const at = D(AT);
  const v = { mental: 50, energy: 50 }; const s = eng();
  applyDrink({ values: v, state: s, profile: prof(), amount: 'sip', type: 'caffeinated', at });
  applyDrink({ values: v, state: s, profile: prof(), amount: 'sip', type: 'caffeinated', at });
  approx(assert, v.mental, 60, 1e-9, 'two sips = 1 dose-equivalent: both at ×1.0');
  const w = { mental: 95 }; applyHygiene({ values: w, state: eng(), action: 'shower', at }); assert.equal(w.mental, 100);
  const x = { mental: 50, desire: 0 }; applyIntimacy({ values: x, state: eng(), profile: prof(), at }); assert.equal(x.mental, 65);
  const y = { mental: 50, social: 0 }; applySocialActivity({ values: y, state: eng(), mode: 'call', tone: 'warm', duration: 'long', at }); assert.equal(y.mental, 60);
  assert.equal(startingValues({ mental: 'drained' }, at, {}).answers.mental.start, 16);
});

test('mental bands, nextChanges (Sunday vs Monday work), bodyNote', () => {
  assert.equal(factOf('mental', 49.49), 'Head feels a bit tired, could use a short break');
  assert.equal(factOf('mental', 14.49), "Mentally fried, can't focus or process much right now");
  const sun = nextChanges({ values: { mental: 59.9 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(sun.mental, { text: 'Head feels a bit tired, could use a short break', at: '2026-11-29T18:00:00.000Z' }); // 178.3 min → 180
  const mon = nextChanges({ values: { mental: 59.9 }, state: eng(), now: D('2026-11-30T13:00:00Z'), profile: prof(), tz: SP, health: null });
  assert.deepEqual(mon.mental, { text: 'Head feels a bit tired, could use a short break', at: '2026-11-30T15:10:00.000Z' }); // 127.3 min → 130
  assert.equal(bodyNote({ needs: allNeeds({ mental: 40 }), note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC }).text,
    '[body, 3:00 PM] Mental: head feels a bit tired, could use a short break (40)');
});

test('mental edge cases: 0 and 100, zero-length, backwards, huge gap in range', () => {
  assert.equal(sim({ values: { mental: 0 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.mental, 0);
  assert.equal(sim({ values: { mental: 100 }, from: D('2026-11-29T23:00:00Z'), to: D('2026-11-30T06:00:00Z') }).values.mental, 100);
  assert.equal(sim({ values: { mental: 44 }, from: D(AT), to: D(AT) }).values.mental, 44);
  inRange(assert, sim({ values: { mental: 50, energy: 50, hunger: 50 }, from: D(AT), to: D('2026-12-20T15:00:00Z'), tz: SP }).values);
});
