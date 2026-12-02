// Desire: libido base (none 0 / low 1.5 / medium 3 / high 5) × age × cycle × buzzed/tipsy, clamp [0.3, 8], then brakes;
// paused asleep and in the refractory period. 100 is satisfied, 0 urgent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, needIdsFor, applyIntimacy, mentalBodyFactor } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { normalizeEntry } from '../../src/core/state.js';
import { advance } from '../../src/core/tracker.js';
import { SP, UTC, prof, eng, D, H, mom, approx, sim, chunked, allNeeds, inRange } from './_helpers.js';

const AT = '2026-11-29T15:00:00Z';
const r = (p, extra) => -rateOf('desire', mom(p, extra)).perHour || 0;
const M35 = { libido: 'medium', age: 35 };

test('desire rateOf by hand: libido × age × cycle × alcohol, clamp', () => {
  approx(assert, r({ libido: 'medium', age: 28 }), 3.45, 1e-9);
  approx(assert, r({ libido: 'low', age: 28 }), 1.725, 1e-9);
  approx(assert, r({ libido: 'high', age: 28 }), 5.75, 1e-9);
  approx(assert, r(M35), 3, 1e-9);
  approx(assert, r({ libido: 'medium', age: 30 }), 3, 1e-9, '30 → ×1.0');
  approx(assert, r({ libido: 'medium', age: 45 }), 2.7, 1e-9);
  approx(assert, r({ libido: 'medium', age: 55 }), 2.25, 1e-9);
  approx(assert, r({ libido: 'medium', age: 65 }), 1.8, 1e-9);
  approx(assert, r({ libido: 'low', age: 65 }, { phase: 'period' }), 0.63, 1e-9);
  approx(assert, r(M35, { phase: 'fertile' }), 4.2, 1e-9);
  approx(assert, r(M35, { state: eng({ alcoholUnits: 1 }) }), 3.6, 1e-9, 'buzzed ×1.2');
  approx(assert, r(M35, { state: eng({ alcoholUnits: 4 }) }), 1.8, 1e-9, 'drunk ×0.6');
  approx(assert, r({ libido: 'high', age: 25 }, { phase: 'fertile' }), 8, 1e-9, '8.05 → 8');
  assert.equal(r({ libido: 'none' }), 0);
  assert.equal(r(M35, { asleep: true }), 0);
  assert.equal(r(M35, { state: eng({ refractoryUntil: '2026-11-29T16:00:00Z' }) }), 0);
});

test('desire rateOf: the brakes apply AFTER the clamp', () => {
  approx(assert, r(M35, { values: { energy: 14 } }), 0.6, 1e-9);
  approx(assert, r(M35, { values: { energy: 29 } }), 1.5, 1e-9);
  approx(assert, r(M35, { values: { mental: 24 } }), 1.5, 1e-9);
  approx(assert, r(M35, { health: { condition: 'cold', stage: 'peak' } }), 0.9, 1e-9);
  approx(assert, r(M35, { health: { condition: 'cold', stage: 'start' } }), 1.95, 1e-9);
  approx(assert, r(M35, { state: eng({ alcoholUnits: 6 }) }), 0.9, 1e-9, 'very drunk');
  approx(assert, r(M35, { state: eng({ hungoverUntil: '2026-11-29T18:00:00Z' }) }), 0.9, 1e-9);
  approx(assert, r(M35, { values: { bladder: 14 } }), 0.6, 1e-9);
  approx(assert, r(M35, { state: eng({ stuffedUntil: '2026-11-29T16:00:00Z' }) }), 2.1, 1e-9);
  approx(assert, r(M35, { values: { hygiene: 19 } }), 1.8, 1e-9);
  approx(assert, r(M35, { state: eng({ soilState: 'dirty' }) }), 1.8, 1e-9);
  approx(assert, r({ libido: 'high', age: 25 }, { phase: 'fertile', values: { energy: 25 } }), 4, 1e-9, 'clamp 8, then ×0.5');
});

test('desire simulate: 1 h, the night is paused, 12 h, refractory, chunking', () => {
  approx(assert, sim({ values: { desire: 100 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.desire, 96.55, 1e-6);
  assert.equal(sim({ values: { desire: 60 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.desire, 60);
  approx(assert, sim({ values: { desire: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.desire, 100 - 4 * 3.45, 1e-6);
  const v = { desire: 20, energy: 80, hygiene: 80, thirst: 80, mental: 50, fun: 50 }; const s = eng();
  applyIntimacy({ values: v, state: s, profile: prof(M35), at: D(AT) });
  assert.equal(s.refractoryUntil, '2026-11-29T18:00:00.000Z');
  // the intimacy left soilState 'sweaty', which no longer brakes Desire: the full 3 / h after the refractory period
  const x = sim({ values: { desire: v.desire }, state: s, profile: prof(M35), from: D(AT), to: D('2026-11-29T19:00:00Z') });
  approx(assert, x.values.desire, 100 - 3, 1e-6);
  const base = { values: { desire: 100 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T10:04:00Z'); const to = D('2026-11-30T10:04:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.desire, one.values.desire, 0.3);
  inRange(assert, one.values);
});

test('applyIntimacy: full and solo, refractory by libido, side effects', () => {
  const at = D(AT);
  for (const [libido, h] of [['high', 2], ['medium', 3], ['low', 4]]) {
    const s = eng(); applyIntimacy({ values: { desire: 0 }, state: s, profile: prof({ libido }), at });
    assert.equal(s.refractoryUntil, new Date(at.getTime() + h * H).toISOString());
  }
  const v = { desire: 10, energy: 50, hygiene: 50, thirst: 50, mental: 50, fun: 50 }; const s = eng({ soilState: 'dirty', highDesireSince: AT });
  applyIntimacy({ values: v, state: s, profile: prof(), at });
  assert.deepEqual(v, { desire: 100, energy: 38, hygiene: 35, thirst: 40, mental: 65, fun: 65 });
  assert.equal(s.soilState, 'dirty');
  assert.equal(s.highDesireSince, null);
  const w = { desire: 50 }; const s2 = eng(); applyIntimacy({ values: w, state: s2, profile: prof(), kind: 'solo', at });
  assert.equal(w.desire, 100);
  assert.equal(s2.refractoryUntil, null);
});

test('libido none: Desire is not tracked at all', () => {
  assert.equal(needIdsFor(prof({ libido: 'none' })).includes('desire'), false);
  const e = advance(normalizeEntry({ name: 'K', phase: 'tracking', needs: { hunger: { value: 70 } } }), { profile: prof({ libido: 'none' }), tz: UTC, now: D(AT) });
  assert.equal('desire' in e.needs, false);
  assert.equal('desire' in e.engine.values, false);
  approx(assert, mentalBodyFactor({ values: {}, state: eng() }, 0), 1, 1e-9, 'absent desire is not < 15');
  // turning libido on later: Desire appears at 100
  const e2 = advance(e, { profile: prof({ libido: 'medium' }), tz: UTC, now: D('2026-11-29T15:15:00Z') });
  assert.equal(e2.needs.desire.value, 99, 'starts at 100, then 15 min at 3.45/h = 99.14');
});

test('desire bands, nextChanges, bodyNote words', () => {
  assert.equal(factOf('desire', 49.49), 'Desire a bit high');
  assert.equal(factOf('desire', 29.49), 'High desire');
  assert.equal(factOf('desire', 14.49), 'Very high desire');
  const n = nextChanges({ values: { desire: 59.9 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.desire, { text: 'Desire a bit high', at: '2026-11-29T18:05:00.000Z' }); // 10.4/3.45 h = 180.9 min → 185
  assert.equal(bodyNote({ needs: allNeeds({ desire: 40 }), note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC }).text, '[body, 3:00 PM] Desire: a bit high');
  assert.equal(bodyNote({ needs: allNeeds({ desire: 20 }), note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC }).text, '[body, 3:00 PM] Desire: high desire · You can act on this naturally in the scene or mention it if it fits.');
});

test('desire edge cases: 0 stays 0, zero-length, backwards', () => {
  assert.equal(sim({ values: { desire: 0 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.desire, 0);
  assert.equal(sim({ values: { desire: 50 }, from: D(AT), to: D(AT) }).values.desire, 50);
  assert.equal(sim({ values: { desire: 50 }, from: D(AT), to: D('2026-11-29T01:00:00Z') }).values.desire, 50);
});
