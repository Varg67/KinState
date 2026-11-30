// Probes of the 11 fixes (awakeOverride, nap, uiVal wake, caffeine asleep, shower, sweat/dirt, freshen_up, soil expiry,
// fun okay, night shift, hydration): boundaries, interactions, chunked runs and persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rateOf, simulate, isWorking, applyDrink, applyHygiene, applyFunActivity, applyIntimacy, SWEAT_HYGIENE, DIRT_HYGIENE,
  SOIL_LASTS_H, HYDRATION_MULT,
} from '../../src/core/engine.js';
import { uiVal } from '../../src/core/needs.js';
import { toldFact } from '../../src/core/notes.js';
import { readAnswer, startingValues } from '../../src/core/bootstrap.js';
import { normalizeEntry, normalizeStatus } from '../../src/core/state.js';
import { bootstrapRecord, startTracking, advance } from '../../src/core/tracker.js';
import { SP, UTC, prof, eng, D, H, mom, approx, chunked, inRange } from './_helpers.js';

const M = 60000;
const iso = (ms) => new Date(ms).toISOString();

/** The 15-minute runs of the real program: advance + normalizeEntry each quarter, collecting state transitions. */
function runQuarters(e, { profile, tz, from, to, stepMin = 15 }) {
  const log = [];
  for (let t = from + stepMin * M; t <= to; t += stepMin * M) {
    const prev = e.engine.asleep;
    e = normalizeEntry(JSON.parse(JSON.stringify(advance(e, { profile, tz, now: new Date(t) }))));
    if (e.engine.asleep !== prev) {
      // when it happened (sleepSince, or the wake event), not the run that first shows it (that run is up to 15 min later)
      const woke = e.engine.asleep ? null : (e.needs.energy.recent.find((r) => /^Slept/.test(r.what)) || {}).at;
      log.push({ at: e.engine.asleep ? e.engine.sleepSince : woke, asleep: e.engine.asleep, src: e.engine.sleepSource });
    }
  }
  return { e, log };
}

function activate(facts, at, profile, tz) {
  const rec = bootstrapRecord({ facts: readAnswer(JSON.stringify(facts)), at, profile });
  return startTracking(normalizeEntry({ name: 'K', phase: 'bootstrap', bootstrap: rec }), { profile, tz, now: at });
}

const AWAKE = { sleep: { state: 'awake', slept_h: 8, ended_h: 3, quality: 'okay', naps_h: 0 } };

// ================================================================ Fix 1: awakeOverride holds at most 2 h

test('F1 bootstrap sets awakeOverrideUntil = activation + 2 h, and it survives normalizeEntry + JSON', () => {
  const at = D('2026-11-29T02:05:00Z');
  const e = activate(AWAKE, at, prof(), SP);
  assert.equal(e.engine.awakeOverride, true);
  assert.equal(e.engine.awakeOverrideUntil, '2026-11-29T04:05:00.000Z');
  const back = normalizeStatus(JSON.stringify({ v: 1, kins: { k: e } })).kins.k;
  assert.equal(back.engine.awakeOverrideUntil, '2026-11-29T04:05:00.000Z');
  assert.equal(back.engine.awakeOverride, true);
});

test('F1 boundary: asleep exactly at activation + 2 h (01:05 local), not one step before', () => {
  const from = D('2026-11-29T02:05:00Z').getTime();
  const st = eng({ awakeOverride: true, awakeOverrideUntil: iso(from + 2 * H) });
  const a = simulate({ values: { energy: 60 }, state: st, from: D(iso(from)), to: D(iso(from + 2 * H)), profile: prof(), tz: SP, health: null });
  assert.equal(a.state.asleep, false, 'still awake through 01:00 local');
  assert.equal(a.state.awakeOverride, true);
  const b = simulate({ values: a.values, state: a.state, from: D(iso(from + 2 * H)), to: D(iso(from + 2 * H + 5 * M)), profile: prof(), tz: SP, health: null });
  assert.equal(b.state.asleep, true);
  assert.equal(b.state.sleepSince, iso(from + 2 * H));
  assert.equal(b.state.sleepSource, 'schedule');
  assert.equal(b.state.awakeOverride, false);
  assert.equal(b.state.awakeOverrideUntil, null);
});

test('F1 real 15-min runs from a 23:05 activation: one fall asleep at 01:05, one wake at 07:00, a second night normal', () => {
  const at = D('2026-11-29T02:05:00Z');
  const p = prof();
  const e0 = activate(AWAKE, at, p, SP);
  // the runs land on quarters: 02:05 + 15 min steps → 04:05Z is a run time
  const { e, log } = runQuarters(e0, { profile: p, tz: SP, from: at.getTime(), to: D('2026-11-30T11:05:00Z').getTime() });
  assert.deepEqual(log.map((x) => x.at), ['2026-11-29T04:05:00.000Z', '2026-11-29T10:00:00.000Z', '2026-11-30T02:00:00.000Z', '2026-11-30T10:00:00.000Z']);
  assert.equal(e.engine.sleepSince, null);
  assert.equal(e.engine.awakeOverride, false);
  assert.equal(e.engine.awakeOverrideUntil, null);
  const sleeps = e.needs.energy.recent.filter((r) => /^Slept/.test(r.what)).map((r) => r.at);
  assert.deepEqual(sleeps.slice(0, 2), ['2026-11-30T10:00:00.000Z', '2026-11-29T10:00:00.000Z'], 'one wake event per night at 07:00 local');
});

test('F1 activation at 06:00 local (window ends in 1 h): override cleared at 07:00, the Kin never sleeps that morning', () => {
  const from = D('2026-11-29T09:00:00Z');
  const r = simulate({ values: { energy: 80 }, state: eng({ awakeOverride: true, awakeOverrideUntil: '2026-11-29T11:00:00.000Z' }),
    from, to: D('2026-11-29T12:00:00Z'), profile: prof(), tz: SP, health: null });
  assert.equal(r.events.length, 0);
  assert.equal(r.state.asleep, false);
  assert.equal(r.state.awakeOverride, false);
  assert.equal(r.state.awakeOverrideUntil, null);
  approx(assert, r.values.energy, 80 - 5 * 3, 1e-6);
});

test('F1 activation outside the window (15:00 local): override dropped at once, sleeps at 23:00 local', () => {
  const at = D('2026-11-29T18:00:00Z');
  const p = prof();
  const e0 = activate(AWAKE, at, p, SP);
  const { log, e } = runQuarters(e0, { profile: p, tz: SP, from: at.getTime(), to: D('2026-11-30T03:00:00Z').getTime() });
  assert.equal(e.engine.awakeOverride, false);
  assert.equal(e.engine.awakeOverrideUntil, null);
  assert.deepEqual(log, [{ at: '2026-11-30T02:00:00.000Z', asleep: true, src: 'schedule' }]);
});

test('F1 old status.json (awakeOverride true, no awakeOverrideUntil): 2 h from the first run, then asleep', () => {
  const old = { name: 'K', phase: 'tracking', needs: {}, engine: { at: '2026-11-29T02:00:00.000Z', values: { energy: 60 }, awakeOverride: true, asleep: false } };
  const e0 = normalizeEntry(JSON.parse(JSON.stringify(old)));
  assert.equal(e0.engine.awakeOverrideUntil, null);
  const p = prof({ libido: 'none' });
  const { log, e } = runQuarters(e0, { profile: p, tz: SP, from: D('2026-11-29T02:00:00Z').getTime(), to: D('2026-11-29T05:00:00Z').getTime() });
  assert.deepEqual(log, [{ at: '2026-11-29T04:00:00.000Z', asleep: true, src: 'schedule' }]);
  assert.equal(e.engine.awakeOverrideUntil, null);
  inRange(assert, Object.fromEntries(Object.entries(e.needs).map(([k, n]) => [k, n.value])));
});

test('F1 + exhaustion: override with Energy 0 at 06:00 → passes out 06:40, wakes once when shown 35 (10:45)', () => {
  const r = simulate({ values: { energy: 0 }, state: eng({ awakeOverride: true, awakeSince: '2026-11-28T10:00:00Z' }),
    from: D('2026-11-29T06:00:00Z'), to: D('2026-11-29T11:00:00Z'),
    profile: prof({ sleepTrait: 'light-sleeper' }), tz: UTC, health: null });
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].at, '2026-11-29T10:45:00.000Z');
  assert.equal(r.events[0].where, 'from exhaustion');
  assert.equal(r.state.awakeOverride, false);
});

test('F1 + exhaustion: the stale awakeOverrideUntil left after a pass-out', () => {
  // pass-out at 06:40 sets awakeOverride = false but leaves awakeOverrideUntil; recorded, not asserted as a bug
  const r = simulate({ values: { energy: 0 }, state: eng({ awakeOverride: true, awakeSince: '2026-11-28T10:00:00Z' }),
    from: D('2026-11-29T06:00:00Z'), to: D('2026-11-29T07:00:00Z'), profile: prof(), tz: UTC, health: null });
  assert.equal(r.state.awakeOverride, false);
  assert.equal(r.state.awakeOverrideUntil, null, `awakeOverrideUntil left as ${r.state.awakeOverrideUntil}`);
});

test('F1 chunked (15 min) = one long simulate, override night 23:05 → 08:00 local', () => {
  const o = { values: { hunger: 90, thirst: 90, energy: 55, bladder: 90, mental: 70 }, state: eng({ awakeOverride: true }),
    from: D('2026-11-29T02:05:00Z'), to: D('2026-11-29T11:05:00Z'), profile: prof(), tz: SP, health: null };
  const one = simulate(o);
  const ch = chunked(o);
  for (const k of Object.keys(one.values)) approx(assert, ch.values[k], one.values[k], 1e-4, k);
  assert.deepEqual(ch.events.map((x) => x.at), one.events.map((x) => x.at));
  assert.equal(one.events.length, 1);
});

// ================================================================ Fix 2: nap from the first activation

const NAP = (naps_h) => ({ sleep: { state: 'napping', slept_h: 6, ended_h: 8, quality: 'okay', naps_h } });

test('F2 sceneWakeAt = activation + max(0.25, 1.5 − nap so far) h', () => {
  const at = D('2026-11-29T18:00:00Z');
  for (const [n, h] of [[0, 1], [0.5, 1], [1, 0.5], [1.25, 0.25], [1.5, 0.25], [3, 0.25]]) {
    const rec = bootstrapRecord({ facts: readAnswer(JSON.stringify(NAP(n))), at, profile: prof() });
    assert.equal(rec.body.sceneWakeAt, iso(at.getTime() + h * H), `naps_h ${n}`);
  }
});

test('F2 afternoon nap (0.5 h so far): wakes exactly at +1 h, one event "in the chat", sceneWakeAt cleared', () => {
  const at = D('2026-11-29T18:00:00Z'); // 15:00 local
  const p = prof();
  const e0 = activate(NAP(0.5), at, p, SP);
  assert.equal(e0.engine.sceneWakeAt, '2026-11-29T19:00:00.000Z');
  const { e, log } = runQuarters(e0, { profile: p, tz: SP, from: at.getTime(), to: at.getTime() + 3 * H });
  assert.deepEqual(log, [{ at: '2026-11-29T19:00:00.000Z', asleep: false, src: null }]);
  assert.equal(e.engine.sceneWakeAt, null);
  const ev = e.needs.energy.recent.find((r) => /^Slept/.test(r.what));
  assert.equal(ev.at, '2026-11-29T19:00:00.000Z');
  assert.equal(ev.where, 'in the chat');
  assert.equal(ev.what, 'Slept 1 h 30 min · slept well');
});

test('F2 nap that runs into the sleep window (activation 22:30 local) becomes the night: one wake at 07:00', () => {
  const at = D('2026-11-30T01:30:00Z'); // 22:30 local, nap ends 23:30 local (inside 23:00–07:00)
  const p = prof();
  const e0 = activate(NAP(0.5), at, p, SP);
  const { e, log } = runQuarters(e0, { profile: p, tz: SP, from: at.getTime(), to: D('2026-11-30T11:00:00Z').getTime() });
  assert.deepEqual(log, [{ at: '2026-11-30T10:00:00.000Z', asleep: false, src: null }]);
  // (the first activation's own "Slept 6 h · okay" record is 'before tracking')
  const evs = e.needs.energy.recent.filter((r) => /^Slept/.test(r.what) && r.where !== 'before tracking');
  assert.equal(evs.length, 1, JSON.stringify(e.needs.energy.recent));
  assert.equal(evs[0].where, 'on the profile’s schedule');
  assert.equal(evs[0].what, 'Slept 9 h · slept well', 'from 22:00 local (nap began 0.5 h before activation) to 07:00');
});

test('F2 sceneWakeAt exactly at sleepFrom (23:00 local) and exactly at sleepTo (07:00 local)', () => {
  const base = (sceneWakeAt, sleepSince) => eng({ asleep: true, sleepSource: 'scene', sceneWakeAt, sleepSince, sleepQuality: 1, sleepStartEnergy: 50 });
  // ends at 23:00 local = 02:00Z: the step at 02:00Z is inside the window → schedule, wakes at 07:00
  const a = simulate({ values: { energy: 50 }, state: base('2026-11-30T02:00:00.000Z', '2026-11-30T01:00:00.000Z'),
    from: D('2026-11-30T01:00:00Z'), to: D('2026-11-30T11:00:00Z'), profile: prof(), tz: SP, health: null });
  assert.deepEqual(a.events.map((x) => [x.at, x.where]), [['2026-11-30T10:00:00.000Z', 'on the profile’s schedule']]);
  // a nap started at 06:00 local inside the window, ending 07:00 local = 10:00Z → wakes at 07:00
  const b = simulate({ values: { energy: 50 }, state: base('2026-11-30T10:00:00.000Z', '2026-11-30T09:00:00.000Z'),
    from: D('2026-11-30T09:00:00Z'), to: D('2026-11-30T11:00:00Z'), profile: prof(), tz: SP, health: null });
  assert.deepEqual(b.events.map((x) => x.at), ['2026-11-30T10:00:00.000Z']);
  assert.equal(b.state.sceneWakeAt, null);
});

test('F2 nap wakes early at shown Energy 95 (before sceneWakeAt); chunked = one-shot', () => {
  const o = { values: { energy: 90 }, state: eng({ asleep: true, sleepSource: 'scene', sceneWakeAt: '2026-11-29T20:00:00.000Z', sleepSince: '2026-11-29T17:30:00.000Z', sleepQuality: 1, sleepStartEnergy: 85 }),
    from: D('2026-11-29T18:00:00Z'), to: D('2026-11-29T21:00:00Z'), profile: prof(), tz: SP, health: null };
  const one = simulate(o);
  // 90 + 10/h: 94.5 at 18:27 → first step start ≥ 94.5 is 18:30 (95.0)
  assert.deepEqual(one.events.map((x) => x.at), ['2026-11-29T18:30:00.000Z']);
  const ch = chunked(o);
  assert.deepEqual(ch.events.map((x) => x.at), ['2026-11-29T18:30:00.000Z']);
  approx(assert, ch.values.energy, one.values.energy, 1e-6);
});

test('F2 main_sleep from the first activation sets no sceneWakeAt', () => {
  const rec = bootstrapRecord({ facts: readAnswer(JSON.stringify({ sleep: { state: 'main_sleep', slept_h: 3, ended_h: 0, quality: 'okay', naps_h: 0 } })), at: D('2026-11-29T06:00:00Z'), profile: prof() });
  assert.equal(rec.body.sceneWakeAt ?? null, null);
});

// ================================================================ Fix 3: wake thresholds on the shown value

const exState = (sleepSince) => eng({ asleep: true, sleepSource: 'exhaustion', sleepSince, sleepQuality: 1, sleepStartEnergy: 0 });

test('F3 exhaustion wake: 34.5 (shown 35) wakes at the step; 34.49 (shown 34) does not', () => {
  const o = (e) => ({ values: { energy: e }, state: exState('2026-11-29T11:00:00.000Z'), from: D('2026-11-29T15:00:00Z'), to: D('2026-11-29T15:05:00Z'), profile: prof(), tz: UTC, health: null });
  assert.equal(simulate(o(34.5)).events.length, 1);
  assert.equal(simulate(o(34.5)).events[0].at, '2026-11-29T15:00:00.000Z');
  assert.equal(simulate(o(34.49)).events.length, 0);
  // the 180-minute minimum still holds: shown 35 after 175 min stays asleep
  const early = simulate({ ...o(40), state: exState('2026-11-29T12:05:00.000Z') });
  assert.equal(early.events.length, 0);
  const at180 = simulate({ ...o(40), state: exState('2026-11-29T12:00:00.000Z') });
  assert.equal(at180.events.length, 1);
});

test('F3 exhaustion inside the window at shown 35: becomes schedule, no wake until 07:00', () => {
  const r = simulate({ values: { energy: 34.5 }, state: exState('2026-11-29T02:00:00.000Z'),
    from: D('2026-11-29T05:00:00Z'), to: D('2026-11-29T08:00:00Z'), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(r.events.map((x) => [x.at, x.where]), [['2026-11-29T07:00:00.000Z', 'on the profile’s schedule']]);
});

test('F3 scene wake: 94.5 wakes, 94.49 does not (no sceneWakeAt, outside the window)', () => {
  const o = (e) => ({ values: { energy: e }, state: eng({ asleep: true, sleepSource: 'scene', sleepSince: '2026-11-29T14:00:00.000Z', sleepQuality: 1, sleepStartEnergy: 80 }),
    from: D('2026-11-29T15:00:00Z'), to: D('2026-11-29T15:05:00Z'), profile: prof(), tz: UTC, health: null });
  assert.equal(simulate(o(94.5)).events.length, 1);
  assert.equal(simulate(o(94.49)).events.length, 0);
});

// ================================================================ Fix 4: caffeine asleep

test('F4 caffeine while asleep: no Energy, no loan, no crash; awake it still makes a 50% loan', () => {
  const at = D('2026-11-29T03:00:00Z');
  const v = { energy: 50, mental: 50, thirst: 50, bladder: 80 };
  const s = eng({ asleep: true });
  const r = applyDrink({ values: v, state: s, profile: prof(), amount: 'glass', type: 'caffeinated', at });
  assert.equal(v.energy, 50);
  assert.equal(v.mental, 50);
  assert.equal(s.caffeineLoan, 0);
  assert.equal(s.caffeineCrashAt, null);
  assert.equal(r.energyGain, 10, 'reported gain (not applied)');
  const v2 = { energy: 50 };
  const s2 = eng();
  applyDrink({ values: v2, state: s2, profile: prof(), amount: 'glass', type: 'caffeinated', at });
  assert.equal(v2.energy, 60);
  assert.equal(s2.caffeineLoan, 5);
  assert.equal(s2.caffeineCrashAt, '2026-11-29T07:00:00.000Z');
});

test('F4 asleep caffeine then wake: Energy over the next 6 h equals no-caffeine (no crash)', () => {
  const st = eng({ asleep: true, sleepSource: 'schedule', sleepSince: '2026-11-29T00:00:00.000Z', sleepQuality: 1, sleepStartEnergy: 30 });
  const v = { energy: 90 };
  applyDrink({ values: v, state: st, profile: prof(), amount: 'large', type: 'caffeinated', at: D('2026-11-29T06:30:00Z') });
  const a = simulate({ values: v, state: st, from: D('2026-11-29T06:30:00Z'), to: D('2026-11-29T13:00:00Z'), profile: prof(), tz: UTC, health: null });
  const b = simulate({ values: { energy: 90 }, state: eng({ asleep: true, sleepSource: 'schedule', sleepSince: '2026-11-29T00:00:00.000Z', sleepQuality: 1, sleepStartEnergy: 30 }),
    from: D('2026-11-29T06:30:00Z'), to: D('2026-11-29T13:00:00Z'), profile: prof(), tz: UTC, health: null });
  approx(assert, a.values.energy, b.values.energy, 1e-9);
});

test('F4 awake caffeine, short nap (< 3 h) covering the whole crash window: sleep absorbs it, nothing charged at once', () => {
  // glass at 12:00 → +10, loan 5, crash 16:00–17:30. Nap 15:30–17:45 (< 180 min, so the loan is kept).
  const v = { energy: 60 };
  const s = eng();
  applyDrink({ values: v, state: s, profile: prof(), amount: 'glass', type: 'caffeinated', at: D('2026-11-29T12:00:00Z') });
  const s2 = { ...s, asleep: true, sleepSource: 'scene', sleepSince: '2026-11-29T15:30:00.000Z', sceneWakeAt: '2026-11-29T17:45:00.000Z', sleepQuality: 1, sleepStartEnergy: 50 };
  const r = simulate({ values: { energy: 50 }, state: s2, from: D('2026-11-29T15:30:00Z'), to: D('2026-11-29T17:50:00Z'), profile: prof(), tz: UTC, health: null });
  assert.equal(r.events.length, 1);
  // 2 h 15 min asleep: 50 + 22.5 = 72.5; then one 5-minute step awake: base 5/h + whatever the crash dumps
  const crashTaken = 72.5 - 5 / 12 - r.values.energy;
  approx(assert, crashTaken, 0, 1e-6, 'no 5-point drop in the single 5-minute step after waking (was 60 / h before the fix)');
  assert.equal(r.state.caffeineLoan, 0);
  assert.equal(r.state.caffeineCrashAt, null);
});

// ================================================================ Fixes 5–8: hygiene

test('F5 shower: Hygiene 100, Mental +8, Bladder untouched, soil clean, soilSince null', () => {
  const v = { hygiene: 10, mental: 50, bladder: 33 };
  const s = eng({ soilState: 'dirty', soilSince: '2026-11-29T10:00:00.000Z' });
  applyHygiene({ values: v, state: s, action: 'shower', at: D('2026-11-29T12:00:00Z') });
  assert.deepEqual(v, { hygiene: 100, mental: 58, bladder: 33 });
  assert.equal(s.soilState, 'clean');
  assert.equal(s.soilSince, null);
  assert.equal(s.lastShowerAt, '2026-11-29T12:00:00.000Z');
});

test('F6 sweat −20 and dirt −22, same as the first activation penalty; clamp at 0', () => {
  assert.equal(SWEAT_HYGIENE, 20);
  assert.equal(DIRT_HYGIENE, 22);
  const v = { hygiene: 80 };
  applyHygiene({ values: v, state: eng(), action: 'sweaty', at: D('2026-11-29T12:00:00Z') });
  assert.equal(v.hygiene, 60);
  applyHygiene({ values: v, state: eng(), action: 'dirty', at: D('2026-11-29T12:00:00Z') });
  assert.equal(v.hygiene, 38);
  const z = { hygiene: 15 };
  applyHygiene({ values: z, state: eng(), action: 'dirty', at: D('2026-11-29T12:00:00Z') });
  assert.equal(z.hygiene, 0);
  // first activation: shower 0 h ago, ordinary → 100 − 20 / − 22
  const at = D('2026-11-29T15:00:00Z');
  const sv = startingValues(readAnswer(JSON.stringify({ hygiene: { shower_h: 0, since: 'sweaty' } })), at, prof());
  const dv = startingValues(readAnswer(JSON.stringify({ hygiene: { shower_h: 0, since: 'dirty' } })), at, prof());
  assert.equal(sv.answers.hygiene.start, 80);
  assert.equal(dv.answers.hygiene.start, 78);
});

test('F7 freshen_up clears sweaty and dirty (+10), wash_hands clears neither', () => {
  for (const soil of ['sweaty', 'dirty']) {
    const v = { hygiene: 40 };
    const s = eng({ soilState: soil, soilSince: '2026-11-29T11:00:00.000Z' });
    applyHygiene({ values: v, state: s, action: 'freshen_up', at: D('2026-11-29T12:00:00Z') });
    assert.equal(v.hygiene, 50);
    assert.equal(s.soilState, 'clean');
    assert.equal(s.soilSince, null);
    const w = eng({ soilState: soil, soilSince: '2026-11-29T11:00:00.000Z' });
    applyHygiene({ values: { hygiene: 40 }, state: w, action: 'wash_hands', at: D('2026-11-29T12:00:00Z') });
    assert.equal(w.soilState, soil);
  }
});

test('F8 sweat dries at 4 h: sweaty through 3:55, clean from the step at 4:00 (one-shot and chunked)', () => {
  const t0 = D('2026-11-29T12:00:00Z').getTime();
  const v = { hygiene: 80 };
  const s = eng();
  applyHygiene({ values: v, state: s, action: 'sweaty', at: D(iso(t0)) });
  assert.equal(s.soilSince, iso(t0));
  const o = (h) => ({ values: { ...v }, state: { ...s }, from: D(iso(t0)), to: D(iso(t0 + h * H)), profile: prof(), tz: UTC, health: null });
  assert.equal(simulate(o(4)).state.soilState, 'sweaty', 'end of the 3:55 step');
  assert.equal(simulate(o(4 + 5 / 60)).state.soilState, 'clean');
  assert.equal(simulate(o(4 + 5 / 60)).state.soilSince, null);
  assert.equal(chunked(o(4.25)).state.soilState, 'clean');
  approx(assert, simulate(o(4)).values.hygiene, 80 - 20 - 12, 1e-6, 'value of Hygiene untouched by the expiry');
});

test('F8 dirt fades at 12 h; dirty after sweaty restarts the clock', () => {
  const t0 = D('2026-11-29T08:00:00Z').getTime();
  const v = { hygiene: 90 };
  const s = eng();
  applyHygiene({ values: v, state: s, action: 'sweaty', at: D(iso(t0)) });
  applyHygiene({ values: v, state: s, action: 'dirty', at: D(iso(t0 + 3 * H)) });
  assert.equal(s.soilSince, iso(t0 + 3 * H));
  const run = (h) => simulate({ values: v, state: s, from: D(iso(t0 + 3 * H)), to: D(iso(t0 + 3 * H + h * H)), profile: prof(), tz: UTC, health: null }).state.soilState;
  assert.equal(run(12), 'dirty');
  assert.equal(run(12 + 5 / 60), 'clean');
  // sweaty while dirty keeps dirt and its clock
  const s2 = { ...s };
  applyHygiene({ values: { hygiene: 50 }, state: s2, action: 'sweaty', at: D(iso(t0 + 5 * H)) });
  assert.equal(s2.soilState, 'dirty');
  assert.equal(s2.soilSince, iso(t0 + 3 * H));
});

test('F8 soil vs the Desire brake (×0.6) and the hygiene note: both end with the expiry', () => {
  const t0 = D('2026-11-29T12:00:00Z').getTime();
  const s = eng();
  const v = { hygiene: 90, desire: 80, energy: 90, mental: 90 };
  applyHygiene({ values: v, state: s, action: 'sweaty', at: D(iso(t0)) });
  const p = prof({ libido: 'medium', age: 35 });
  const a = simulate({ values: v, state: s, from: D(iso(t0)), to: D(iso(t0 + 4 * H)), profile: p, tz: UTC, health: null });
  approx(assert, 80 - a.values.desire, 3 * 0.6 * 4, 1e-6, 'braked while sweaty');
  assert.equal(toldFact('hygiene', a.values.hygiene, a.state), 'Sweaty from exertion');
  const b = simulate({ values: a.values, state: a.state, from: D(iso(t0 + 4 * H)), to: D(iso(t0 + 5 * H)), profile: p, tz: UTC, health: null });
  approx(assert, a.values.desire - b.values.desire, 3, 1e-6, 'no brake once dry');
  assert.equal(toldFact('hygiene', b.values.hygiene, b.state), 'Fine');
});

test('F8 persistence: soilSince survives normalizeEntry; an old file with soilState and no soilSince expires 4 h after its first run', () => {
  const e = normalizeEntry(JSON.parse(JSON.stringify({ name: 'K', engine: { at: '2026-11-29T12:00:00.000Z', values: { hygiene: 70 }, soilState: 'sweaty', soilSince: '2026-11-29T11:00:00.000Z' } })));
  assert.equal(e.engine.soilSince, '2026-11-29T11:00:00.000Z');
  const old = normalizeEntry({ name: 'K', engine: { at: '2026-11-29T12:00:00.000Z', values: { hygiene: 70 }, soilState: 'sweaty' } });
  assert.equal(old.engine.soilSince, null);
  const p = prof({ libido: 'none' });
  const r1 = runQuarters(old, { profile: p, tz: UTC, from: D('2026-11-29T12:00:00Z').getTime(), to: D('2026-11-29T15:45:00Z').getTime() });
  assert.equal(r1.e.engine.soilState, 'sweaty');
  assert.equal(r1.e.engine.soilSince, '2026-11-29T12:00:00.000Z');
  const r2 = runQuarters(r1.e, { profile: p, tz: UTC, from: D('2026-11-29T15:45:00Z').getTime(), to: D('2026-11-29T16:15:00Z').getTime() });
  assert.equal(r2.e.engine.soilState, 'clean');
});

test('F8 first activation "got sweaty": soilSince = activation, the note says sweaty, and 4 h later it is gone', () => {
  const at = D('2026-11-29T15:00:00Z');
  const p = prof({ libido: 'none' });
  const e0 = activate({ hygiene: { shower_h: 2, since: 'sweaty' } }, at, p, UTC);
  assert.equal(e0.engine.soilState, 'sweaty');
  assert.equal(e0.engine.soilSince, at.toISOString());
  const { e } = runQuarters(e0, { profile: p, tz: UTC, from: at.getTime(), to: at.getTime() + 4.25 * H });
  assert.equal(e.engine.soilState, 'clean');
});

test('F8 accident while sweaty: the dirt keeps the sweat clock (soilSince not renewed)', () => {
  // bladder 0, very drunk, accidents allowed: accident at +35 min; sweaty since 3 h before
  const from = D('2026-11-29T12:00:00Z').getTime();
  const st = eng({ alcoholUnits: 9, soilState: 'sweaty', soilSince: iso(from - 3 * H) });
  const p = prof({ bladderAccidents: true });
  const r = simulate({ values: { bladder: 0, hygiene: 60 }, state: st, from: D(iso(from)), to: D(iso(from + 10 * H)), profile: p, tz: UTC, health: null });
  const acc = r.events.find((x) => x.need === 'bladder');
  assert.ok(acc, 'an accident happened');
  // dirt should last 12 h from the accident; at +10 h it should still be dirty
  assert.equal(r.state.soilState, 'dirty', `soilState ${r.state.soilState}, soilSince ${r.state.soilSince}, accident at ${acc.at}`);
});

test('F8 intimacy while already sweaty: the new sweat does not renew soilSince (recorded)', () => {
  const t0 = D('2026-11-29T12:00:00Z').getTime();
  const s = eng({ soilState: 'sweaty', soilSince: iso(t0 - 3.5 * H) });
  const v = { hygiene: 70, desire: 20, energy: 80, thirst: 80, mental: 60, fun: 60 };
  applyIntimacy({ values: v, state: s, profile: prof(), at: D(iso(t0)) });
  const r = simulate({ values: v, state: s, from: D(iso(t0)), to: D(iso(t0 + 1 * H)), profile: prof(), tz: UTC, health: null });
  assert.equal(r.state.soilState, 'sweaty', 'sweaty from intimacy 1 h ago should still show');
});

// ================================================================ Fix 9: fun 'okay'

test('F9 "okay" gives nothing and leaves the session credit as it was', () => {
  const at = D('2026-11-29T15:00:00Z');
  const v = { fun: 40, mental: 50 };
  const s = eng();
  applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'short', at });
  assert.deepEqual(s.funSession, { credited: 10, updatedAt: at.toISOString() });
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'okay', duration: 'long', at: D('2026-11-29T15:15:00Z') }), 0);
  assert.deepEqual(s.funSession, { credited: 10, updatedAt: at.toISOString() }, 'untouched');
  assert.equal(v.fun, 50);
  // then mild/medium at 15:30 credits 20 − 10 = 10 (the session is still live: 30 min ≤ 45)
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'medium', at: D('2026-11-29T15:30:00Z') }), 10);
  // an unknown engagement word behaves like okay
  const s2 = eng();
  assert.equal(applyFunActivity({ values: { fun: 40 }, state: s2, engagement: 'meh', duration: 'long', at }), 0);
  assert.equal(s2.funSession, null);
});

test('F9 "okay" does not keep a session alive past 45 min', () => {
  const v = { fun: 40, mental: 50 };
  const s = eng();
  applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'medium', at: D('2026-11-29T15:00:00Z') });
  applyFunActivity({ values: v, state: s, engagement: 'okay', duration: 'medium', at: D('2026-11-29T15:40:00Z') });
  // 15:50: 50 min after the last credit → fresh session, full 20
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'medium', at: D('2026-11-29T15:50:00Z') }), 20);
});

// ================================================================ Fix 10: night shift

test('F10 night shift 22:00–06:00 by weekday (UTC): Fri night → Sat morning yes; Sun night no; Mon 00:00–06:00 no', () => {
  const p = prof({ workFrom: '22:00', workTo: '06:00' });
  const cases = [
    ['2026-11-27T21:59:00Z', false], // Fri before
    ['2026-11-27T22:00:00Z', true], // Fri start
    ['2026-11-28T02:00:00Z', true], // Sat 02:00, Fri's shift
    ['2026-11-28T05:59:00Z', true],
    ['2026-11-28T06:00:00Z', false], // end exclusive
    ['2026-11-28T22:00:00Z', false], // Sat night
    ['2026-11-29T02:00:00Z', false], // Sun 02:00
    ['2026-11-29T23:00:00Z', false], // Sun night
    ['2026-11-30T00:00:00Z', false], // Mon 00:00 (Sun off)
    ['2026-11-30T05:59:00Z', false],
    ['2026-11-30T22:00:00Z', true], // Mon night
    ['2026-12-01T00:00:00Z', true], // Tue 00:00, Mon's shift
    ['2026-12-01T03:00:00Z', true],
  ];
  for (const [t, want] of cases) assert.equal(isWorking(D(t), p, UTC), want, t);
});

test('F10 night shift in São Paulo (local weekday, not UTC weekday)', () => {
  const p = prof({ workFrom: '22:00', workTo: '06:00' });
  assert.equal(isWorking(D('2026-11-30T01:30:00Z'), p, SP), false, 'Sun 22:30 local (Mon in UTC)');
  assert.equal(isWorking(D('2026-11-30T03:30:00Z'), p, SP), false, 'Mon 00:30 local');
  assert.equal(isWorking(D('2026-11-28T03:30:00Z'), p, SP), true, 'Sat 00:30 local, Fri shift');
  assert.equal(isWorking(D('2026-11-29T03:30:00Z'), p, SP), false, 'Sun 00:30 local');
  assert.equal(isWorking(D('2026-12-01T01:00:00Z'), p, SP), true, 'Mon 22:00 local');
  // a shift ending at midnight (18:00–00:00)
  const q = prof({ workFrom: '18:00', workTo: '00:00' });
  assert.equal(isWorking(D('2026-11-27T23:59:00Z'), q, UTC), true);
  assert.equal(isWorking(D('2026-11-28T00:00:00Z'), q, UTC), false);
  assert.equal(isWorking(D('2026-11-28T19:00:00Z'), q, UTC), false, 'Saturday');
  // a day shift is unchanged
  const d = prof({ workFrom: '09:00', workTo: '17:00' });
  assert.equal(isWorking(D('2026-11-27T12:00:00Z'), d, UTC), true);
  assert.equal(isWorking(D('2026-11-28T12:00:00Z'), d, UTC), false);
});

test('F10 engine: Mental loses base 3.5/h on Monday 01:00–02:00 (no shift), ×1.4 on Tuesday', () => {
  const p = prof({ workFrom: '22:00', workTo: '06:00', sleepFrom: '08:00', sleepTo: '16:00' });
  const mon = simulate({ values: { mental: 80 }, state: eng(), from: D('2026-11-30T01:00:00Z'), to: D('2026-11-30T02:00:00Z'), profile: p, tz: UTC, health: null });
  const tue = simulate({ values: { mental: 80 }, state: eng(), from: D('2026-12-01T01:00:00Z'), to: D('2026-12-01T02:00:00Z'), profile: p, tz: UTC, health: null });
  approx(assert, 80 - mon.values.mental, 3.5, 1e-6);
  approx(assert, 80 - tue.values.mental, 4.9, 1e-6);
});

// ================================================================ Fix 11: hydration

const thirst = (p, extra) => -rateOf('thirst', mom(p, extra)).perHour;

test('F11 hydration multiplier by hand, with alcohol ×1.3, sleep ×0.33, ceiling 14', () => {
  assert.deepEqual(HYDRATION_MULT, { hydrated: 0.85, normal: 1.0, 'forgets-to-drink': 1.2 });
  approx(assert, thirst({ hydration: 'hydrated' }), 5.95, 1e-9);
  approx(assert, thirst({ hydration: 'normal' }), 7, 1e-9);
  approx(assert, thirst({ hydration: 'forgets-to-drink' }), 8.4, 1e-9);
  approx(assert, thirst({ hydration: 'nonsense' }), 7, 1e-9, 'unknown → normal');
  const alc = { state: eng({ alcoholDehydrateUntil: '2026-11-29T16:00:00Z' }) };
  approx(assert, thirst({ hydration: 'forgets-to-drink' }, alc), 10.92, 1e-9);
  approx(assert, thirst({ hydration: 'hydrated' }, alc), 7.735, 1e-9);
  approx(assert, thirst({ hydration: 'hydrated' }, { asleep: true }), 5.95 * 0.33, 1e-9);
  const stom = { health: { condition: 'stomach', stage: 'peak' } };
  approx(assert, thirst({ hydration: 'forgets-to-drink' }, { ...alc, ...stom }), 14, 1e-9, '16.38 → ceiling 14');
  approx(assert, thirst({ hydration: 'forgets-to-drink' }, { ...alc, ...stom, asleep: true }), 14 * 0.33, 1e-9, 'ceiling before ×0.33');
  const f = rateOf('thirst', mom({ hydration: 'hydrated' })).factors.map((x) => x.label);
  assert.ok(f.includes('Drinks water often'));
});

test('F11 simulate: 3 h awake hydrated vs forgets; a night ×0.33', () => {
  const s = (h) => simulate({ values: { thirst: 80 }, state: eng(), from: D('2026-11-29T12:00:00Z'), to: D('2026-11-29T15:00:00Z'), profile: prof({ hydration: h }), tz: UTC, health: null }).values.thirst;
  approx(assert, s('hydrated'), 80 - 3 * 5.95, 1e-6);
  approx(assert, s('forgets-to-drink'), 80 - 3 * 8.4, 1e-6);
  const n = simulate({ values: { thirst: 80 }, state: eng(), from: D('2026-11-29T23:00:00Z'), to: D('2026-11-30T07:00:00Z'), profile: prof({ hydration: 'forgets-to-drink' }), tz: UTC, health: null });
  approx(assert, n.values.thirst, 80 - 8 * 8.4 * 0.33, 1e-6);
});

test('F11 the first activation estimate of Thirst also follows the drinking habit (as Hunger follows appetite)', () => {
  const at = D('2026-11-29T15:00:00Z');
  const facts = readAnswer(JSON.stringify({ drink: { name: 'water', h: 4, amount: 'glass', type: 'regular', alcohol: 'none' } }));
  const n = startingValues(facts, at, prof({ hydration: 'normal' })).answers.thirst.start;
  const f = startingValues(facts, at, prof({ hydration: 'forgets-to-drink' })).answers.thirst.start;
  assert.ok(f < n, `forgets-to-drink ${f} vs normal ${n}: the 4 h since the glass should cost more`);
});

// ================================================================ cross-cutting: a long realistic run stays sane

test('cross: 3 days of 15-minute runs after a 23:05 "awake" activation with sweat + nap state — no NaN, no stuck state', () => {
  const at = D('2026-11-29T02:05:00Z');
  const p = prof({ hydration: 'forgets-to-drink', workFrom: '22:00', workTo: '06:00', sleepFrom: '08:00', sleepTo: '16:00' });
  let e = activate({ ...AWAKE, hygiene: { shower_h: 1, since: 'sweaty' }, drink: { name: 'coffee', h: 0.5, amount: 'glass', type: 'caffeinated', alcohol: 'none' } }, at, p, SP);
  const r = runQuarters(e, { profile: p, tz: SP, from: at.getTime(), to: at.getTime() + 72 * H });
  e = r.e;
  for (const [k, n] of Object.entries(e.needs)) assert.ok(Number.isFinite(n.value) && n.value >= 0 && n.value <= 100, `${k} ${n.value}`);
  assert.equal(e.engine.soilState, 'clean');
  assert.equal(e.engine.awakeOverride, false);
  assert.equal(e.engine.sceneWakeAt, null);
  // sleeps and wakes alternate, each wake after its sleep, and the 08:00–16:00 local sleep ends each day at 16:00
  r.log.forEach((x, i) => assert.equal(x.asleep, i % 2 === 0, JSON.stringify(r.log)));
  for (let i = 1; i < r.log.length; i++) assert.ok(Date.parse(r.log[i].at) > Date.parse(r.log[i - 1].at), JSON.stringify(r.log));
  for (const d of ['2026-11-29', '2026-11-30', '2026-12-01']) assert.ok(r.log.some((x) => !x.asleep && x.at === `${d}T19:00:00.000Z`), d);
});
