// Probes of the five last fixes: accident soilSince, intimacy soilSince, pass-out clears awakeOverrideUntil,
// caffeine crash window end, and the first activation's Thirst rate from the hydration habit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, applyDrink, applyIntimacy, HYDRATION_MULT } from '../../src/core/engine.js';
import { readAnswer, startingValues } from '../../src/core/bootstrap.js';
import { normalizeEntry } from '../../src/core/state.js';
import { UTC, prof, eng, D, H, mom, approx, chunked, inRange } from './_helpers.js';

const M = 60000;
const iso = (ms) => new Date(ms).toISOString();
const T = Date.parse('2026-11-29T12:00:00Z');
const run = (o) => simulate({ profile: prof(), tz: UTC, health: null, ...o });
const roundTrip = (state, values) => normalizeEntry(JSON.parse(JSON.stringify({ name: 'K', engine: { ...state, at: iso(T), values } }))).engine;

// ================================================================ Fix 1: accident sets soilSince

const ACC = prof({ bladderAccidents: true });
const accState = (extra = {}) => eng({ alcoholUnits: 8, soilState: 'sweaty', soilSince: iso(T - 3 * H), ...extra });

test('X1 accident at 12:35 (bladder 0 from 12:05): dirty, soilSince = 12:35, Hygiene 20, Bladder 100', () => {
  const r = run({ values: { bladder: 0, hygiene: 80 }, state: accState(), profile: ACC, from: D(iso(T)), to: D(iso(T + 35 * M)) });
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].at, iso(T + 35 * M));
  assert.equal(r.state.soilState, 'dirty');
  assert.equal(r.state.soilSince, iso(T + 35 * M));
  assert.equal(r.values.bladder, 100);
  assert.equal(r.values.hygiene, 20);
});

test('X1 dirty lasts 12 h from the accident (not 12 h from the older sweat): dirty through 00:30, clean from the 00:35 step', () => {
  const o = (h) => ({ values: { bladder: 0, hygiene: 80 }, state: accState(), profile: ACC, from: D(iso(T)), to: D(iso(T + h)) });
  // the old soilSince (09:00) would have expired dirt at 21:00
  assert.equal(run(o(9 * H + 5 * M)).state.soilState, 'dirty', '21:05');
  assert.equal(run(o(12 * H + 35 * M)).state.soilState, 'dirty', 'end of the 00:30 step');
  const after = run(o(12 * H + 40 * M));
  assert.equal(after.state.soilState, 'clean');
  assert.equal(after.state.soilSince, null);
  assert.equal(after.events.filter((e) => e.need === 'bladder').length, 1, 'one accident only');
  inRange(assert, after.values);
  const ch = chunked({ ...o(12 * H + 40 * M), tz: UTC });
  assert.equal(ch.state.soilState, 'clean');
  assert.equal(chunked({ ...o(12 * H + 35 * M), tz: UTC }).state.soilState, 'dirty');
});

test('X1 accident while already dirty (soilSince 11 h before) restarts the 12 h; clean before → dirty from the accident', () => {
  const r = run({ values: { bladder: 0, hygiene: 50 }, state: accState({ soilState: 'dirty', soilSince: iso(T - 11 * H) }), profile: ACC, from: D(iso(T)), to: D(iso(T + 2 * H)) });
  assert.equal(r.state.soilState, 'dirty');
  assert.equal(r.state.soilSince, iso(T + 35 * M));
  const c = run({ values: { bladder: 0 }, state: accState({ soilState: 'clean', soilSince: null }), profile: ACC, from: D(iso(T)), to: D(iso(T + H)) });
  assert.equal(c.state.soilState, 'dirty');
  assert.equal(c.state.soilSince, iso(T + 35 * M), 'no hygiene tracked: soil still set');
  const j = roundTrip(c.state, c.values);
  assert.equal(j.soilSince, iso(T + 35 * M));
});

// ================================================================ Fix 2: applyIntimacy restarts the sweat

test('X2 intimacy: sweaty since 3h50 before → soilSince = now, sweaty until the 4 h from now', () => {
  const v = { desire: 20, hygiene: 70, energy: 60, thirst: 60, mental: 50, fun: 50 };
  const s = eng({ soilState: 'sweaty', soilSince: iso(T - 3 * H - 50 * M) });
  applyIntimacy({ values: v, state: s, profile: prof(), at: D(iso(T)) });
  assert.equal(s.soilState, 'sweaty');
  assert.equal(s.soilSince, iso(T));
  assert.equal(v.hygiene, 55);
  const o = (h) => ({ values: { hygiene: 55 }, state: s, from: D(iso(T)), to: D(iso(T + h)) });
  assert.equal(run(o(15 * M)).state.soilState, 'sweaty', 'old clock would have dried at 12:10');
  assert.equal(run(o(4 * H)).state.soilState, 'sweaty');
  assert.equal(run(o(4 * H + 5 * M)).state.soilState, 'clean');
});

test('X2 intimacy: dirty stays dirty with its soilSince; clean → sweaty now; solo changes nothing', () => {
  const d = eng({ soilState: 'dirty', soilSince: iso(T - 2 * H) });
  applyIntimacy({ values: { hygiene: 50 }, state: d, profile: prof(), at: D(iso(T)) });
  assert.equal(d.soilState, 'dirty');
  assert.equal(d.soilSince, iso(T - 2 * H));
  const c = eng();
  applyIntimacy({ values: { hygiene: 10 }, state: c, profile: prof(), at: D(iso(T)) });
  assert.equal(c.soilState, 'sweaty');
  assert.equal(c.soilSince, iso(T));
  const so = eng({ soilState: 'sweaty', soilSince: iso(T - H) });
  applyIntimacy({ values: { desire: 10 }, state: so, profile: prof(), kind: 'solo', at: D(iso(T)) });
  assert.equal(so.soilSince, iso(T - H));
});

// ================================================================ Fix 3: pass-out clears awakeOverrideUntil

test('X3 pass-out at 06:40 inside the window: override and its Until both cleared; survives JSON; chunked = one-shot', () => {
  const base = { values: { energy: 0 }, state: eng({ awakeOverride: true, awakeSince: '2026-11-28T10:00:00Z' }), profile: prof(), tz: UTC, health: null };
  const r = simulate({ ...base, from: D('2026-11-29T06:00:00Z'), to: D('2026-11-29T06:45:00Z') });
  assert.equal(r.state.asleep, true);
  assert.equal(r.state.sleepSource, 'exhaustion');
  assert.equal(r.state.sleepSince, '2026-11-29T06:40:00.000Z');
  assert.equal(r.state.awakeOverride, false);
  assert.equal(r.state.awakeOverrideUntil, null);
  const j = roundTrip(r.state, r.values);
  assert.equal(j.awakeOverrideUntil, null);
  const ch = chunked({ ...base, from: D('2026-11-29T06:00:00Z'), to: D('2026-11-29T12:00:00Z') });
  const one = simulate({ ...base, from: D('2026-11-29T06:00:00Z'), to: D('2026-11-29T12:00:00Z') });
  assert.equal(ch.state.awakeOverrideUntil, null);
  assert.deepEqual(ch.events.map((e) => e.at), one.events.map((e) => e.at));
  approx(assert, ch.values.energy, one.values.energy, 1e-6);
});

test('X3 after the pass-out, the next night sleeps on schedule at 23:00 (no override recreated)', () => {
  const r = run({ values: { energy: 0 }, state: eng({ awakeOverride: true, awakeSince: '2026-11-28T10:00:00Z' }),
    from: D('2026-11-29T06:00:00Z'), to: D('2026-11-29T23:30:00Z') });
  assert.equal(r.state.asleep, true);
  assert.equal(r.state.sleepSince, '2026-11-29T23:00:00.000Z');
  assert.equal(r.state.awakeOverrideUntil, null);
  inRange(assert, r.values);
});

// ================================================================ Fix 4: caffeine crash window

/** Glass of coffee at 12:00 awake, Energy 80 → 90, loan 5, crash 16:00–17:30. */
function coffee(at = T, v = { energy: 80 }, s = eng()) {
  applyDrink({ values: v, state: s, profile: prof(), amount: 'glass', type: 'caffeinated', at: D(iso(at)) });
  return { v, s };
}
/** 5-minute chunks, returning the per-step Energy drops. */
function steps(values, state, from, to) {
  const drops = [];
  let v = values; let s = state;
  for (let t = from; t < to; t += 5 * M) {
    const r = run({ values: v, state: s, from: D(iso(t)), to: D(iso(t + 5 * M)) });
    drops.push({ at: iso(t), drop: v.energy - r.values.energy, asleep: r.state.asleep });
    v = r.values; s = r.state;
  }
  return { drops, v, s };
}

test('X4 awake crash: full loan 5 spread over 16:00–17:30 (+3.333/h), cleared at 17:30', () => {
  const { v, s } = coffee();
  assert.equal(v.energy, 90);
  const o = (h) => run({ values: v, state: s, from: D(iso(T)), to: D(iso(T + h)) });
  approx(assert, o(4 * H).values.energy, 70, 1e-9);
  assert.equal(o(4 * H).state.caffeineLoan, 5);
  approx(assert, o(4.75 * H).values.energy, 90 - 5 * 4.75 - 2.5, 1e-6);
  approx(assert, o(4.75 * H).state.caffeineLoan, 2.5, 1e-6);
  const end = o(5.5 * H);
  approx(assert, end.values.energy, 57.5, 1e-6);
  assert.equal(end.state.caffeineLoan, 0);
  assert.equal(end.state.caffeineCrashAt, null);
  approx(assert, o(6 * H).values.energy, 55, 1e-6);
  const st = steps(v, s, T + 4 * H, T + 5.5 * H);
  for (const d of st.drops) approx(assert, d.drop, (5 + 5 / 1.5) / 12, 1e-6, d.at);
});

test('X4 crash with the coffee off the 5-minute grid (12:02) and 15-min chunks = one long simulate', () => {
  const { v, s } = coffee(T + 2 * M);
  const from = D(iso(T + 2 * M)); const to = D(iso(T + 2 * M + 7 * H));
  const one = run({ values: v, state: s, from, to });
  const ch = chunked({ values: v, state: s, from, to, profile: prof(), tz: UTC });
  const ch7 = chunked({ values: v, state: s, from, to, profile: prof(), tz: UTC, chunkMin: 7 });
  const expected = 90 - 5 * 7 - 5;
  approx(assert, one.values.energy, expected, 1e-6);
  approx(assert, ch.values.energy, expected, 1e-6);
  approx(assert, ch7.values.energy, expected, 1e-4);
  for (const r of [one, ch, ch7]) { assert.equal(r.state.caffeineLoan, 0); assert.equal(r.state.caffeineCrashAt, null); }
});

test('X4 15-min advance with normalizeEntry (JSON) each quarter = one long simulate; loan state mid-crash survives JSON', () => {
  const { v, s } = coffee();
  let vv = v; let ss = s;
  for (let t = T; t < T + 6 * H; t += 15 * M) {
    const r = run({ values: vv, state: ss, from: D(iso(t)), to: D(iso(t + 15 * M)) });
    const j = roundTrip(r.state, r.values);
    vv = j.values; ss = j;
    if (t + 15 * M === T + 4.75 * H) {
      approx(assert, j.caffeineLoan, 2.5, 1e-6);
      assert.equal(j.caffeineCrashAt, iso(T + 4 * H));
    }
  }
  approx(assert, vv.energy, 55, 1e-5);
  assert.equal(ss.caffeineLoan, 0);
  assert.equal(ss.caffeineCrashAt, null);
});

test('X4 two coffees (12:00 and 13:00): loan 5 + 3 = 8, crash moved to 17:00–18:30, nothing charged 16:00–17:00', () => {
  const { v, s } = coffee();
  const a = run({ values: v, state: s, from: D(iso(T)), to: D(iso(T + H)) });
  applyDrink({ values: a.values, state: a.state, profile: prof(), amount: 'glass', type: 'caffeinated', at: D(iso(T + H)) });
  approx(assert, a.values.energy, 91, 1e-9);
  assert.equal(a.state.caffeineLoan, 8);
  assert.equal(a.state.caffeineCrashAt, iso(T + 5 * H));
  const o = (h) => run({ values: a.values, state: a.state, from: D(iso(T + H)), to: D(iso(T + H + h)) });
  approx(assert, o(4 * H).values.energy, 71, 1e-6, '17:00');
  approx(assert, o(5.5 * H).values.energy, 91 - 27.5 - 8, 1e-6, '18:30');
  assert.equal(o(5.5 * H).state.caffeineLoan, 0);
  assert.equal(o(5.5 * H).state.caffeineCrashAt, null);
});

test('X4 second coffee inside the first crash (16:30): remaining 3.333 + 3 = 6.333 postponed to 20:30–22:00; total 8', () => {
  const { v, s } = coffee();
  const a = run({ values: v, state: s, from: D(iso(T)), to: D(iso(T + 4.5 * H)) });
  approx(assert, a.state.caffeineLoan, 5 - 5 / 3, 1e-6);
  applyDrink({ values: a.values, state: a.state, profile: prof(), amount: 'glass', type: 'caffeinated', at: D(iso(T + 4.5 * H)) });
  approx(assert, a.state.caffeineLoan, 5 - 5 / 3 + 3, 1e-6);
  assert.equal(a.state.caffeineCrashAt, iso(T + 8.5 * H));
  const r = run({ values: a.values, state: a.state, from: D(iso(T + 4.5 * H)), to: D(iso(T + 10 * H)) });
  approx(assert, r.values.energy, 90 + 6 - 5 * 10 - 8, 1e-6);
  assert.equal(r.state.caffeineLoan, 0);
});

/** Coffee at 12:00, nap (scene) from 15:30 waking at `wake`; returns per-step drops from 15:30 to 18:00. */
function napThrough(wakeMs) {
  const { s } = coffee();
  const s2 = { ...s, asleep: true, sleepSource: 'scene', sleepSince: iso(T + 3.5 * H), sceneWakeAt: iso(wakeMs), sleepQuality: 1, sleepStartEnergy: 50 };
  return steps({ energy: 50 }, s2, T + 3.5 * H, T + 6 * H);
}

test('X4 nap 15:30–16:30 covers the first third of the window: sleep absorbs a third, the rest (3.333) is charged 16:30–17:30', () => {
  const { drops, v, s } = napThrough(T + 4.5 * H);
  const awake = drops.filter((d) => !d.asleep);
  assert.equal(awake[0].at, iso(T + 4.5 * H), 'wakes at 16:30');
  // asleep 1 h: +10 → 60; awake 16:30–18:00 at 5/h = −7.5; crash charged = the rest
  const charged = 60 - 7.5 - v.energy;
  approx(assert, charged, 10 / 3, 1e-5, 'pro rata: the slept third is absorbed (fix after the third audit)');
  for (const d of awake.filter((x) => x.at < iso(T + 5.5 * H))) approx(assert, d.drop, (5 + 10 / 3) / 12, 1e-6, `spread, ${d.at}`);
  assert.equal(s.caffeineLoan, 0);
  assert.equal(s.caffeineCrashAt, null);
});

test('X4 (fixed) nap waking at 17:25 (5 min before the window ends): the whole loan 5 lands in one 5-minute step', () => {
  const { drops, s } = napThrough(T + 5 * H + 25 * M);
  const first = drops.find((d) => !d.asleep);
  assert.equal(first.at, iso(T + 5 * H + 25 * M));
  assert.equal(s.caffeineLoan, 0);
  // Expectation of the fix ("not charged at once after waking"): at most the pro-rata share of the remaining window.
  const extra = first.drop - 5 / 12;
  assert.ok(extra <= 5 * (5 / 90) + 1e-6, `crash charged in the first awake 5-minute step: ${extra.toFixed(4)} (≈ +60/h)`);
});

test('X4 window passing while asleep is cleared once at the window end, both one-shot and in 15-min chunks', () => {
  const { s } = coffee();
  const s2 = { ...s, asleep: true, sleepSource: 'scene', sleepSince: iso(T + 3.5 * H), sceneWakeAt: iso(T + 5.75 * H), sleepQuality: 1, sleepStartEnergy: 50 };
  const base = { values: { energy: 50 }, state: s2, profile: prof(), tz: UTC, health: null };
  const at = (h) => simulate({ ...base, from: D(iso(T + 3.5 * H)), to: D(iso(T + h)) }).state;
  approx(assert, at(5.5 * H - 5 * M).caffeineLoan, 5 * 5 / 90, 1e-6, 'absorbed by sleep step by step: 5 min of the 90 left');
  assert.equal(at(5.5 * H).caffeineLoan, 0);
  assert.equal(at(5.5 * H).caffeineCrashAt, null);
  const ch = chunked({ ...base, from: D(iso(T + 3.5 * H)), to: D(iso(T + 6 * H)) });
  assert.equal(ch.state.caffeineLoan, 0);
  approx(assert, ch.values.energy, 50 + 22.5 - 1.25, 1e-6);
});

test('X4 loan left after a JSON round-trip with a crashAt already 2 h past (asleep then): not charged, cleared on the first awake step', () => {
  const st = roundTrip(eng({ caffeineLoan: 5, caffeineCrashAt: iso(T - 4 * H) }), { energy: 60 });
  const r = run({ values: { energy: 60 }, state: st, from: D(iso(T)), to: D(iso(T + 5 * M)) });
  approx(assert, r.values.energy, 60 - 5 / 12, 1e-6);
  assert.equal(r.state.caffeineLoan, 0);
  assert.equal(r.state.caffeineCrashAt, null);
});

// ================================================================ Fix 5: first activation Thirst from the habit

const at = D('2026-11-29T15:00:00Z');
const thirstStart = (facts, hydration) => startingValues(readAnswer(JSON.stringify(facts)), at, { hydration });
const HAB = ['hydrated', 'normal', 'forgets-to-drink'];

test('X5 bootstrap rate = engine awake rate for each habit (5.95 / 7 / 8.4), asleep ×0.33', () => {
  for (const h of HAB) {
    approx(assert, -rateOf('thirst', mom({ hydration: h })).perHour, 7 * HYDRATION_MULT[h], 1e-9, h);
  }
});

test('X5 water glass 3 h ago, no sleep: 70 − 3 × rate → 52 / 49 / 45', () => {
  const f = { drink: { name: 'water', h: 3, amount: 'glass', type: 'regular' } };
  const got = HAB.map((h) => thirstStart(f, h).answers.thirst.start);
  assert.deepEqual(got, [52, 49, 45]);
  assert.equal(thirstStart(f, 'bogus').answers.thirst.start, 49, 'unknown habit = normal');
});

test('X5 glass 12 h ago, slept 8 h ending 2 h ago: lost = rate × (4 + 0.33 × 8) → 30 / 24 / 14, dehydratedSince below 30', () => {
  const f = { drink: { name: 'water', h: 12, amount: 'glass', type: 'regular' }, sleep: { state: 'awake', slept_h: 8, ended_h: 2, quality: 'okay', naps_h: 0 } };
  const r = HAB.map((h) => thirstStart(f, h));
  assert.deepEqual(r.map((x) => x.answers.thirst.start), [30, 24, 14]);
  assert.deepEqual(r.map((x) => x.body.dehydratedSince ?? null), [null, at.toISOString(), at.toISOString()]);
});

test('X5 main_sleep 5 h so far, drink 8 h ago: rate × 4.65 → 42 / 37 / 31', () => {
  const f = { drink: { name: 'water', h: 8, amount: 'glass', type: 'regular' }, sleep: { state: 'main_sleep', slept_h: 5 } };
  assert.deepEqual(HAB.map((h) => thirstStart(f, h).answers.thirst.start), [42, 37, 31]);
});

test('X5 coffee and alcohol: same hydration multipliers and caffeine/alcohol state as before; huge gaps clamp to 0', () => {
  const cof = (h, hab) => thirstStart({ drink: { name: 'coffee', h, amount: 'glass', type: 'caffeinated' } }, hab);
  assert.deepEqual(HAB.map((h) => cof(1, h).answers.thirst.start), [Math.round(64 - 5.95), 57, Math.round(64 - 8.4)]);
  const c1 = cof(1, 'forgets-to-drink').body;
  assert.equal(c1.caffeineLoan, 5);
  assert.equal(c1.caffeineCrashAt, new Date(at.getTime() + 3 * H).toISOString());
  const c5 = cof(5, 'hydrated').body;
  approx(assert, c5.caffeineLoan, 5 / 3, 1e-4);
  assert.equal(c5.caffeineCrashAt, at.toISOString());
  const alc = (alcohol, hab) => thirstStart({ drink: { name: 'x', h: 1, amount: 'glass', type: 'alcoholic', alcohol } }, hab);
  assert.deepEqual(HAB.map((h) => alc('strong', h).answers.thirst.start), [34, 33, 32]);
  assert.deepEqual(HAB.map((h) => alc('light', h).answers.thirst.start), [43, 42, 41]);
  const b = alc('light', 'hydrated').body;
  assert.equal(b.alcoholUnits, 0);
  assert.equal(b.alcoholPeakUnits, 0.8);
  assert.equal(b.alcoholDehydrateUntil, new Date(at.getTime() + 1.5 * H).toISOString());
  for (const h of HAB) {
    const far = thirstStart({ drink: { name: 'water', h: 336, amount: 'sip', type: 'regular' } }, h).answers.thirst.start;
    assert.equal(far, 0);
  }
});
