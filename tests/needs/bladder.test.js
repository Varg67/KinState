// Bladder: base 12/h awake, floor 8, ceiling 22, ×0.3 asleep; stomach ×1.5; accidents only when allowed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applyDrink, applyHygiene, mentalBodyFactor, bedtimeQuality } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { SP, UTC, prof, eng, D, mom, approx, sim, chunked, allNeeds, needState, inRange, mBody } from './_helpers.js';

const r = (p, extra) => -rateOf('bladder', mom(p, extra)).perHour;
const AT = '2026-11-29T15:00:00Z';

test('bladder rateOf by hand', () => {
  assert.equal(r(), 12);
  approx(assert, r({}, { asleep: true }), 3.6, 1e-9);
  approx(assert, r({}, { health: { condition: 'stomach', stage: 'peak' } }), 18, 1e-9);
  approx(assert, r({}, { health: { condition: 'stomach', stage: 'start' } }), 15, 1e-9);
  approx(assert, r({}, { health: { condition: 'stomach', stage: 'peak' }, asleep: true }), 5.4, 1e-9);
  assert.equal(r({}, { health: { condition: 'flu', stage: 'peak' } }), 12);
  assert.equal(r({}, { state: eng({ alcoholUnits: 6 }) }), 12, 'alcohol acts only at the drink');
});

test('bladder simulate: 1 h, night, 12 h (São Paulo); 24 h in range; chunking', () => {
  approx(assert, sim({ values: { bladder: 100 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.bladder, 88, 1e-6);
  approx(assert, sim({ values: { bladder: 100 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.bladder, 71.2, 1e-6);
  approx(assert, sim({ values: { bladder: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.bladder, 23.2, 1e-6);
  const day = sim({ values: { bladder: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-30T00:00:00Z'), tz: SP });
  assert.equal(day.values.bladder, 0);
  inRange(assert, day.values);
  const base = { values: { bladder: 100 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T23:03:00Z'); const to = D('2026-11-30T08:03:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.bladder, one.values.bladder, 0.5);
});

test('bladder at 0: no relief unless accidents are allowed AND very drunk or stomach illness', () => {
  const plain = sim({ values: { bladder: 0 }, state: eng({ alcoholUnits: 8 }), from: D(AT), to: D('2026-11-29T18:00:00Z') });
  assert.equal(plain.values.bladder, 0);
  const p = prof({ bladderAccidents: true });
  const acc = sim({ values: { bladder: 0, hygiene: 80 }, state: eng({ alcoholUnits: 8 }), profile: p, from: D(AT), to: D('2026-11-29T15:35:00Z') });
  // zero recorded at 15:05, 30 min later (15:35) the accident
  assert.equal(acc.events.length, 1);
  assert.equal(acc.events[0].at, '2026-11-29T15:35:00.000Z');
  assert.equal(acc.values.bladder, 100);
  assert.equal(acc.values.hygiene, 20);
  assert.equal(acc.state.soilState, 'dirty');
  const sick = sim({ values: { bladder: 0 }, profile: p, from: D(AT), to: D('2026-11-29T16:35:00Z'), health: { condition: 'stomach', stage: 'peak' } });
  approx(assert, sick.values.bladder, 100 - 18, 1e-6, 'accident at 15:35 then 1 h at 18/h');
});

test('bladder refills/side effects: drinks lower it; a shower is for Hygiene and should leave Bladder alone', () => {
  const at = D(AT);
  const v = { bladder: 50, thirst: 50 }; applyDrink({ values: v, state: eng(), profile: prof(), amount: 'bottle', type: 'alcoholic', alcohol: 'medium', at });
  assert.equal(v.bladder, 20);
  const w = { bladder: 5 }; applyDrink({ values: w, state: eng(), profile: prof(), amount: 'glass', type: 'regular', at });
  assert.equal(w.bladder, 0, 'clamped');
  const h = { hygiene: 20, bladder: 30 }; applyHygiene({ values: h, state: eng(), action: 'shower', at });
  assert.equal(h.hygiene, 100);
  assert.equal(h.bladder, 30, `shower set Bladder to ${h.bladder}`);
});

test('bladder cross-links: < 15 strains Mental (+0.40), brakes Desire ×0.2, < 30 lowers bedtime quality ×0.85', () => {
  approx(assert, mentalBodyFactor({ values: { bladder: 14 }, state: eng() }, 0), mBody(0.4), 1e-9);
  approx(assert, mentalBodyFactor({ values: { bladder: 14.5 }, state: eng() }, 0), 1, 1e-9, 'uiVal 15');
  approx(assert, -rateOf('desire', mom({ libido: 'medium', age: 35 }, { values: { bladder: 10 } })).perHour, 0.6, 1e-9);
  assert.equal(bedtimeQuality({ values: { bladder: 29 }, profile: prof(), at: D(AT) }), 0.85);
});

test('bladder bands, nextChanges and the body note (silent at 30 and up, 30-min grace)', () => {
  assert.equal(factOf('bladder', 49.49), 'Needs the bathroom');
  assert.equal(factOf('bladder', 29.49), 'Needs to go badly');
  assert.equal(factOf('bladder', 14.49), 'At the limit');
  const n = nextChanges({ values: { bladder: 60 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.bladder, { text: 'Needs the bathroom', at: '2026-11-29T15:55:00.000Z' }); // 10.5/12 h = 52.5 min
  const now = D(AT);
  assert.equal(bodyNote({ needs: allNeeds({ bladder: 35 }), note: null, bladderToldAt: null, engine: eng(), now, tz: UTC }), null, 'silent ≥ 30');
  assert.equal(bodyNote({ needs: allNeeds({ bladder: 25 }), note: null, bladderToldAt: null, engine: eng(), now, tz: UTC }).text, '[body, 3:00 PM] Bladder: needs to go badly · You can act on this naturally in the scene or mention it if it fits.');
  assert.equal(bodyNote({ needs: allNeeds({ bladder: 10 }), note: null, bladderToldAt: null, engine: eng(), now, tz: UTC }).text, '[body, 3:00 PM] Bladder: at the limit · You can act on this naturally in the scene or mention it if it fits.');
  const needs = allNeeds(); needs.bladder = needState(10, { told: { text: 'Needs to go badly', at: '2026-11-29T14:50:00Z' }, lastChargedRank: 2 });
  assert.equal(bodyNote({ needs, note: { text: 'x', at: '2026-11-29T14:50:00Z' }, bladderToldAt: '2026-11-29T14:50:00Z', engine: eng(), now, tz: UTC }), null, 'within 30-min grace');
});

test('bladder edge cases: absent, zero-length, backwards', () => {
  assert.equal('bladder' in sim({ values: { hunger: 50 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values, false);
  assert.equal(sim({ values: { bladder: 33 }, from: D(AT), to: D(AT) }).values.bladder, 33);
  assert.equal(sim({ values: { bladder: 33 }, from: D(AT), to: D('2026-11-29T01:00:00Z') }).values.bladder, 33);
});
