// Thirst: base 7/h awake, floor 4, ceiling 14, ×0.33 asleep (clamp BEFORE asleep).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applyDrink, applyMeal, applyIntimacy } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { SP, UTC, prof, eng, D, mom, approx, sim, chunked, allNeeds, inRange } from './_helpers.js';

const r = (p, extra) => -rateOf('thirst', mom(p, extra)).perHour;
const DEHY = eng({ alcoholDehydrateUntil: '2026-11-29T16:00:00Z' });

test('thirst rateOf: hand-derived rates (alcohol, flu, stomach, asleep)', () => {
  assert.equal(r(), 7);
  approx(assert, r({}, { asleep: true }), 2.31, 1e-9);
  approx(assert, r({}, { state: DEHY }), 9.1, 1e-9);
  approx(assert, r({}, { state: eng({ alcoholDehydrateUntil: '2026-11-29T14:00:00Z' }) }), 7, 1e-9, 'window over');
  approx(assert, r({}, { health: { condition: 'flu', stage: 'peak' } }), 8.4, 1e-9);
  approx(assert, r({}, { health: { condition: 'flu', stage: 'recovery' } }), 7.7, 1e-9);
  approx(assert, r({}, { health: { condition: 'stomach', stage: 'peak' } }), 10.5, 1e-9);
  approx(assert, r({}, { health: { condition: 'stomach', stage: 'peak' }, state: DEHY }), 13.65, 1e-9);
  approx(assert, r({}, { health: { condition: 'stomach', stage: 'peak' }, state: DEHY, asleep: true }), 13.65 * 0.33, 1e-9);
  assert.equal(r({}, { phase: 'pms' }), 7, 'cycle has no thirst effect');
});

test('thirst rateOf: the profile’s hydration habit changes Thirst (the profile asks it)', () => {
  // state.js CHOICES.hydration = hydrated / normal / forgets-to-drink; spec 4.4: "Sede 2 a 13 (depende do hábito)".
  const vals = ['hydrated', 'normal', 'forgets-to-drink'].map((h) => r({ hydration: h }));
  assert.notDeepEqual(vals, [7, 7, 7], `hydration has no effect on the rate: ${vals}`);
});

test('thirst simulate: 1 h, 8 h night, 12 h across the window (São Paulo)', () => {
  approx(assert, sim({ values: { thirst: 100 }, from: D('2026-11-29T15:00:00Z'), to: D('2026-11-29T16:00:00Z') }).values.thirst, 93, 1e-6);
  approx(assert, sim({ values: { thirst: 100 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.thirst, 100 - 8 * 2.31, 1e-6);
  approx(assert, sim({ values: { thirst: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.thirst, 100 - 14 - 18.48 - 14, 1e-6);
});

test('thirst simulate: the 2.5 h alcohol window then base rate; hangover −15 on waking', () => {
  const at = D('2026-11-29T15:00:00Z');
  const v = { thirst: 80 }; const s = eng();
  applyDrink({ values: v, state: s, profile: prof(), amount: 'glass', type: 'alcoholic', alcohol: 'strong', at });
  assert.equal(v.thirst, 80, 'strong spirits do not hydrate');
  const x = sim({ values: v, state: s, from: at, to: D('2026-11-29T18:00:00Z') });
  approx(assert, x.values.thirst, 80 - 2.5 * 9.1 - 0.5 * 7, 1e-6);
  // hangover: night 23:00–07:00 SP, session peak 4u, cleared
  const h = simulate({ values: { thirst: 100 }, state: eng({ alcoholPeakUnits: 4, alcoholUnits: 0 }), from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:05:00Z'), profile: prof(), tz: SP, health: null });
  approx(assert, h.values.thirst, 100 - 18.48 - 15 - 7 / 12, 1e-6);
  assert.equal(h.state.hungoverUntil, '2026-11-29T15:00:00.000Z');
});

test('thirst simulate: 24 h stays in [0,100]; step size does not bias', () => {
  const day = sim({ values: { thirst: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-30T00:00:00Z'), tz: SP });
  // 0→2Z awake 14, 2→10Z asleep 18.48, 10Z→24Z awake 14 h × 7 = 98 → 0
  assert.equal(day.values.thirst, 0);
  inRange(assert, day.values);
  const base = { values: { thirst: 100 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T22:03:00Z'); const to = D('2026-11-30T09:03:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, chunked({ ...base, from, to, chunkMin: 15 }).values.thirst, one.values.thirst, 0.3);
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.thirst, one.values.thirst, 0.3);
});

test('applyDrink: hydration by amount and type, bladder diuresis, caps, dehydratedSince', () => {
  const at = D('2026-11-29T15:00:00Z');
  const one = (amount, type, alcohol = 'none', thirst = 20, bladder = 80) => {
    const v = { thirst, bladder }; const s = eng({ dehydratedSince: '2026-11-29T13:00:00Z' });
    applyDrink({ values: v, state: s, profile: prof(), amount, type, alcohol, at });
    return { v, s };
  };
  assert.equal(one('sip', 'regular').v.thirst, 30);
  assert.equal(one('glass', 'regular').v.thirst, 50);
  assert.equal(one('bottle', 'regular').v.thirst, 80);
  assert.equal(one('large', 'regular').v.thirst, 100, 'capped');
  assert.equal(one('glass', 'caffeinated').v.thirst, 44);
  assert.equal(one('glass', 'alcoholic', 'light').v.thirst, 29);
  assert.equal(one('bottle', 'alcoholic', 'medium').v.thirst, 38);
  assert.equal(one('glass', 'alcoholic', 'strong').v.thirst, 20);
  assert.equal(one('glass', 'regular').v.bladder, 70);
  assert.equal(one('glass', 'caffeinated').v.bladder, 65);
  assert.equal(one('large', 'alcoholic', 'light').v.bladder, 80 - 52.5);
  assert.equal(one('glass', 'regular').s.dehydratedSince, null, '50 ≥ 30 clears');
  assert.equal(one('sip', 'regular', 'none', 10).s.dehydratedSince, '2026-11-29T13:00:00Z', '20 < 30 keeps it');
  assert.equal(one('glass', 'alcoholic', 'light').s.alcoholDehydrateUntil, '2026-11-29T17:30:00.000Z');
  const v = { thirst: 50 }; applyDrink({ values: v, state: eng(), profile: prof(), amount: 'pint', type: 'regular', at });
  assert.equal(v.thirst, 50, 'unknown amount is a no-op');
});

test('thirst side effects from other refills: a meal without a drink, intimacy', () => {
  const at = D('2026-11-29T15:00:00Z');
  const v = { hunger: 20, thirst: 5 }; applyMeal({ values: v, state: eng(), portion: 'heavy', at });
  assert.equal(v.thirst, 0, 'clamped at 0');
  const w = { thirst: 50, desire: 10 }; applyIntimacy({ values: w, state: eng(), profile: prof(), at });
  assert.equal(w.thirst, 40);
});

test('thirst bands, nextChanges and bodyNote', () => {
  assert.equal(factOf('thirst', 49.5), 'Fine');
  assert.equal(factOf('thirst', 49.49), 'Thirsty');
  assert.equal(factOf('thirst', 29.49), 'Very thirsty');
  assert.equal(factOf('thirst', 14.49), 'Dizzy with thirst');
  const n = nextChanges({ values: { thirst: 58 }, state: eng(), now: D('2026-11-29T15:00:00Z'), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.thirst, { text: 'Thirsty', at: '2026-11-29T16:15:00.000Z' }); // 8.5/7 h = 72.9 min → step 75
  const now = D('2026-11-29T15:00:00Z');
  const b = bodyNote({ needs: allNeeds({ thirst: 38 }), note: null, bladderToldAt: null, engine: eng({ lastDrinkAt: '2026-11-29T12:00:00Z' }), now, tz: UTC });
  assert.equal(b.text, '[body, 3:00 PM] Thirst: thirsty (38, last drank 3 h ago)');
});

test('thirst edge cases: absent thirst with a drink, 0, zero-length, backwards', () => {
  const at = D('2026-11-29T15:00:00Z');
  const v = { bladder: 80 }; applyDrink({ values: v, state: eng(), profile: prof(), amount: 'glass', type: 'regular', at });
  assert.equal('thirst' in v, false);
  assert.equal(sim({ values: { thirst: 0 }, from: at, to: D('2026-11-29T18:00:00Z') }).values.thirst, 0);
  assert.equal(sim({ values: { thirst: 42 }, from: at, to: at }).values.thirst, 42);
  assert.equal(sim({ values: { thirst: 42 }, from: at, to: D('2026-11-29T10:00:00Z') }).values.thirst, 42);
});
