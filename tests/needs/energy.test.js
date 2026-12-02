// Energy: base 5/h awake, floor 3, ceiling 11; asleep +10 × sleep quality; caffeine crash added after the clamp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applyDrink, applyIntimacy, MAX_GAP_H } from '../../src/core/engine.js';
import { factOf, uiVal } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { readAnswer } from '../../src/core/bootstrap.js';
import { normalizeEntry } from '../../src/core/state.js';
import { bootstrapRecord, startTracking, advance } from '../../src/core/tracker.js';
import { SP, UTC, prof, eng, D, H, mom, approx, sim, chunked, allNeeds, inRange } from './_helpers.js';

const r = (p, extra) => -rateOf('energy', mom(p, extra)).perHour;
const AT = '2026-11-29T15:00:00Z';

test('energy rateOf awake: each multiplier by hand', () => {
  assert.equal(r(), 5);
  approx(assert, r({ age: 50 }), 5.25, 1e-9);
  approx(assert, r({ age: 60 }), 5.5, 1e-9);
  approx(assert, r({}, { values: { hunger: 10 } }), 5.75, 1e-9, 'prolonged hunger (<15)');
  approx(assert, r({}, { values: { hunger: 25 }, state: eng({ starvingSince: '2026-11-29T13:00:00Z' }) }), 5.75, 1e-9, '<30 for ≥ 1 h');
  approx(assert, r({}, { values: { hunger: 25 }, state: eng({ starvingSince: '2026-11-29T14:30:00Z' }) }), 5, 1e-9, '<30 for 30 min');
  approx(assert, r({}, { values: { thirst: 10 } }), 5.75, 1e-9);
  approx(assert, r({}, { state: eng({ stuffedUntil: '2026-11-29T16:00:00Z' }) }), 5.75, 1e-9);
  approx(assert, r({}, { state: eng({ mealProfile: 'rich', lastMealAt: '2026-11-29T14:00:00Z' }) }), 5.5, 1e-9);
  approx(assert, r({}, { state: eng({ hungoverUntil: '2026-11-29T18:00:00Z', alcoholUnits: 0 }) }), 6.25, 1e-9);
  approx(assert, r({}, { state: eng({ hungoverUntil: '2026-11-29T18:00:00Z', alcoholUnits: 1 }) }), 5, 1e-9, 'not hungover while ≥0.8u');
  approx(assert, r({}, { state: eng({ awakeSince: '2026-11-28T21:00:00Z' }) }), 6.25, 1e-9, 'awake 18 h');
  approx(assert, r({}, { health: { condition: 'cold', stage: 'peak' } }), 6.5, 1e-9);
  approx(assert, r({}, { health: { condition: 'flu', stage: 'peak' } }), 8, 1e-9);
  approx(assert, r({}, { health: { condition: 'flu', stage: 'start' } }), 6.5, 1e-9);
  approx(assert, r({}, { health: { condition: 'allergy', stage: 'peak' } }), 6, 1e-9);
  approx(assert, r({}, { health: { condition: 'headache', stage: 'peak' } }), 5.75, 1e-9);
  approx(assert, r({}, { phase: 'period' }), 6.25, 1e-9, 'the heavy days: × 1.25');
  approx(assert, r({}, { phase: 'period_light' }), 5.5, 1e-9, 'the light days: × 1.10');
  approx(assert, r({ contraception: 'pill' }, { phase: 'period_heavy' }), 5.625, 1e-9, 'the pill halves the symptoms');
  approx(assert, r({}, { phase: 't1' }), 6.5, 1e-9);
  approx(assert, r({}, { phase: 't3' }), 6.75, 1e-9);
});

test('energy rateOf: ceiling 11, then the caffeine crash is added on top; asleep gain × quality', () => {
  const all = { values: { hunger: 5, thirst: 5 }, phase: 'period', health: { condition: 'flu', stage: 'peak' },
    state: eng({ stuffedUntil: '2026-11-29T16:00:00Z', awakeSince: '2026-11-28T12:00:00Z' }) };
  approx(assert, r({ age: 70 }, all), 11, 1e-9);
  approx(assert, r({ age: 70 }, { ...all, caffeineCrashRate: 3 }), 14, 1e-9);
  assert.equal(rateOf('energy', mom({}, { asleep: true, sleepQuality: 0.85 })).perHour, 8.5);
  assert.equal(rateOf('energy', mom({}, { asleep: true, sleepQuality: 1.15, health: { condition: 'flu', stage: 'peak' } })).perHour, 11.5);
});

test('energy simulate: 1 h awake, a night refills, the 12 h example (São Paulo)', () => {
  approx(assert, sim({ values: { energy: 50 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.energy, 45, 1e-6);
  const night = sim({ values: { energy: 30 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP });
  assert.equal(night.values.energy, 100, '30 + 80 capped');
  // 21:00 → 09:00 local: 50 −10 → 40, +80 → 100 (cap), −10 → 90
  const x = sim({ values: { energy: 50 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP });
  approx(assert, x.values.energy, 90, 1e-6);
  assert.equal(x.events.length, 1);
  assert.equal(x.events[0].at, '2026-11-29T10:00:00.000Z');
});

test('energy simulate: exhaustion pass-out 40 min after 0, wakes once ≥180 min and ≥35', () => {
  const x = sim({ values: { energy: 0 }, from: D(AT), to: D('2026-11-29T20:00:00Z') });
  assert.equal(x.events.length, 1);
  // asleep from 15:40, +10/h → 35 at 19:10
  assert.equal(x.events[0].at, '2026-11-29T19:10:00.000Z');
  assert.equal(x.events[0].where, 'from exhaustion');
  approx(assert, x.values.energy, 35 - 50 / 60 * 5, 1e-6);
});

test('energy simulate: step size does not bias, including an exhaustion cycle', () => {
  const base = { values: { energy: 20 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T12:02:00Z'); const to = D('2026-11-30T12:02:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, chunked({ ...base, from, to, chunkMin: 15 }).values.energy, one.values.energy, 0.5);
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.energy, one.values.energy, 0.5);
});

test('caffeine: diminishing doses 1 / 0.6 / 0.3 / 0, loan 50 %, crash after 4 h over 1.5 h', () => {
  const at = D(AT);
  const v = { energy: 50, mental: 50 }; const s = eng();
  for (let i = 0; i < 4; i += 1) applyDrink({ values: v, state: s, profile: prof(), amount: 'glass', type: 'caffeinated', at });
  assert.equal(v.energy, 69);
  assert.equal(v.mental, 59.5);
  assert.equal(s.caffeineLoan, 9.5);
  assert.equal(s.caffeineCrashAt, '2026-11-29T19:00:00.000Z');
  const x = sim({ values: v, state: s, from: at, to: D('2026-11-29T20:30:00Z') });
  approx(assert, x.values.energy, 69 - 27.5 - 9.5, 1e-6);
  assert.equal(x.state.caffeineLoan, 0);
});

test('caffeine drunk while asleep gives no energy, so it must not create a crash loan', () => {
  const v = { energy: 50 }; const s = eng({ asleep: true });
  const d = applyDrink({ values: v, state: s, profile: prof(), amount: 'glass', type: 'caffeinated', at: D(AT) });
  assert.equal(v.energy, 50);
  assert.equal(s.caffeineLoan, 0, `loan ${s.caffeineLoan} for energy never received (reported energyGain ${d.energyGain})`);
});

test('energy refill side effects: intimacy −12', () => {
  const v = { energy: 10, desire: 0 }; applyIntimacy({ values: v, state: eng(), profile: prof(), at: D(AT) });
  assert.equal(v.energy, 0);
});

test('energy bands, nextChanges (awake, and after a night) and bodyNote', () => {
  assert.equal(factOf('energy', 49.49), 'Tired');
  assert.equal(factOf('energy', 29.49), 'Exhausted');
  assert.equal(factOf('energy', 14.49), 'Falling asleep');
  const n = nextChanges({ values: { energy: 60 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.energy, { text: 'Tired', at: '2026-11-29T17:10:00.000Z' }); // 10.5/5 = 126 min → step 130
  // 52 at 22:50 UTC: falls 10 min, sleeps to 100, then 100 → 49.5 takes 10.1 h after 07:00 → 17:10 next day
  const n2 = nextChanges({ values: { energy: 52 }, state: eng(), now: D('2026-11-29T22:50:00Z'), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n2.energy, { text: 'Tired', at: '2026-11-30T17:10:00.000Z' });
  const now = D(AT);
  const b = bodyNote({ needs: allNeeds({ energy: 40 }), note: null, bladderToldAt: null, engine: eng({ awakeSince: '2026-11-29T05:00:00Z' }), now, tz: UTC });
  assert.equal(b.text, '[body, 3:00 PM] Energy: tired (awake 10 h)');
  const b2 = bodyNote({ needs: allNeeds({ energy: 20 }), note: null, bladderToldAt: null, engine: eng({ awakeSince: '2026-11-29T05:00:00Z', lastSleepHours: 5 }), now, tz: UTC });
  assert.equal(b2.text, '[body, 3:00 PM] Energy: exhausted (awake 10 h, slept 5 h last night) · You can act on this naturally in the scene or mention it if it fits.');
  const asleep = bodyNote({ needs: allNeeds({ energy: 20 }), note: null, bladderToldAt: null, engine: eng({ asleep: true, sleepSince: '2026-11-29T13:00:00Z' }), now, tz: UTC });
  assert.equal(asleep.text, '[body, 3:00 PM] Currently asleep (since 1:00 PM).');
});

test('energy edge cases: 100 asleep stays 100, huge gap stays finite and in range', () => {
  assert.equal(sim({ values: { energy: 100 }, from: D('2026-11-29T23:00:00Z'), to: D('2026-11-30T06:00:00Z') }).values.energy, 100);
  const x = sim({ values: { energy: 100, hunger: 100, thirst: 100 }, from: D(AT), to: new Date(D(AT).getTime() + (MAX_GAP_H + 50) * H), tz: SP });
  inRange(assert, x.values);
});

// ------------------------------------------------------------ the suspect: awakeOverride from the first activation
const BOOT = JSON.stringify({
  sleep: { state: 'awake', slept_h: 8, ended_h: 3, quality: 'okay', naps_h: 0 }, // energy 100 − 15 = 85
  full_meal: { h: 3, portion: 'normal' },
});

test('SUSPECT awakeOverride: activation "awake" at 23:05 local — the Kin should still sleep that night', () => {
  const at = D('2026-11-29T02:05:00Z'); // 23:05 in São Paulo, inside 23:00–07:00
  const p = prof();
  const rec = bootstrapRecord({ facts: readAnswer(BOOT), at, profile: p });
  const entry = normalizeEntry({ name: 'K', phase: 'bootstrap', bootstrap: rec });
  let e = startTracking(entry, { profile: p, tz: SP, now: at });
  assert.equal(e.engine.awakeOverride, true);
  // the 15-minute runs through the night
  for (let t = at.getTime() + 15 * 60000; t <= D('2026-11-29T10:00:00Z').getTime(); t += 15 * 60000) {
    e = normalizeEntry(advance(e, { profile: p, tz: SP, now: new Date(t) }));
    if (e.engine.asleep) break;
  }
  assert.equal(e.engine.asleep, true, `never slept that night; at 07:00 local energy = ${e.needs.energy.value}, hunger = ${e.needs.hunger.value}`);
});

test('awakeOverride (fixed): over 23:05 → 07:00 local, 2 h awake then asleep (energy 60, hunger 100)', () => {
  const from = D('2026-11-29T02:05:00Z'); const to = D('2026-11-29T10:00:00Z');
  const w = simulate({ values: { hunger: 100, energy: 60 }, state: eng({ awakeOverride: true }), from, to, profile: prof(), tz: SP, health: null });
  const p = simulate({ values: { hunger: 100, energy: 60 }, state: eng(), from, to, profile: prof(), tz: SP, health: null });
  approx(assert, p.values.energy, 100, 1e-6);
  // After the fix the override holds 2 h (23:05–01:05 awake), then the Kin sleeps until 07:00 (5 h 55 min).
  approx(assert, w.values.energy, Math.min(100, 60 - 5 * 2 + 10 * (5 + 55 / 60)), 1e-6, 'override: 2 h awake, then asleep');
  approx(assert, w.values.hunger, 100 - 10 * 2 - 5 * (5 + 55 / 60), 1e-6);
  approx(assert, p.values.hunger, 100 - 5 * (7 + 55 / 60), 1e-6);
  assert.equal(w.state.asleep, true, 'asleep at the end of the interval (07:00 is its last instant)');
});

test('SUSPECT nap: activation "napping" in the afternoon — the nap should end within ~2 h', () => {
  const at = D('2026-11-29T18:00:00Z'); // 15:00 local
  const p = prof();
  const boot = JSON.stringify({ sleep: { state: 'napping', slept_h: 5, ended_h: 10, quality: 'okay', naps_h: 0.5 } });
  const rec = bootstrapRecord({ facts: readAnswer(boot), at, profile: p });
  let e = startTracking(normalizeEntry({ name: 'K', phase: 'bootstrap', bootstrap: rec }), { profile: p, tz: SP, now: at });
  assert.equal(e.engine.asleep, true);
  assert.equal(e.engine.sleepSource, 'scene');
  const start = e.needs.energy.value;
  for (let t = at.getTime() + 15 * 60000; t <= at.getTime() + 3 * H; t += 15 * 60000) e = normalizeEntry(advance(e, { profile: p, tz: SP, now: new Date(t) }));
  assert.equal(e.engine.asleep, false, `still napping 3 h later (energy ${start} → ${e.needs.energy.value})`);
});
