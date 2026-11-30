// Review of the correlation changes: band edges, the cap bypass, the bedtime delay on other schedules, what survives
// status.json, the first activation's nap and the Social ledger.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, applySocialActivity, applySceneEvents } from '../src/core/engine.js';
import { bandWithHysteresis } from '../src/core/needs.js';
import { bodyNote, factRank, toldFact, FINE } from '../src/core/notes.js';
import { normalizeEntry } from '../src/core/state.js';
import { bootstrapRecord, startTracking } from '../src/core/tracker.js';
import { readAnswer } from '../src/core/bootstrap.js';
import { UTC, prof, eng, D, H, approx, needState, chunked, inRange, mom } from './needs/_helpers.js';

const AT = '2026-11-29T15:00:00Z';
const iso = (ms) => new Date(ms).toISOString();
const napState = (napH, wakeInH, at) => eng({
  asleep: true, sleepSource: 'scene', sleepSince: iso(at - napH * H), sceneWakeAt: iso(at + wakeInH * H), sleepQuality: 1,
});

test('band edges are read on the shown value: 52.4 stays mild, 52.5 (53) is fine; 17.4 strong, 17.5 moderate', () => {
  assert.equal(bandWithHysteresis(52.4, 'mild'), 'mild');
  assert.equal(bandWithHysteresis(52.5, 'mild'), 'ok');
  assert.equal(bandWithHysteresis(17.4, 'strong'), 'strong');
  assert.equal(bandWithHysteresis(17.5, 'strong'), 'moderate');
  assert.equal(bandWithHysteresis(49.5, 'ok'), 'ok', 'shown 50: not fallen yet');
  assert.equal(bandWithHysteresis(29.5, 'mild'), 'mild');
  assert.equal(bandWithHysteresis(14.5, 'moderate'), 'moderate');
  assert.equal(bandWithHysteresis(NaN, 'mild'), 'strong', 'a broken value never throws');
});

test('Hygiene "dirty and sweaty" inside the moderate deadband keeps rank 2', () => {
  const fact = toldFact('hygiene', 31, { soilState: 'sweaty' }, null, 'moderate');
  assert.equal(fact, 'Feeling dirty and sweaty');
  assert.equal(factRank('hygiene', fact, 31), 2);
});

test('the cap bypass: no cap never blocks; a new day gives the bypass back', () => {
  const told = { text: 'Mentally drained, hard to concentrate', at: AT };
  const noCap = bodyNote({ needs: { mental: needState(8, { updatesMax: null, updatesToday: 40, lastChargedRank: 2, told, band: 'strong' }) }, note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC });
  assert.deepEqual(noCap.causes, ['mental']);
  const used = needState(8, { updatesMax: 4, updatesToday: 5, lastChargedRank: 0, told: { text: FINE, at: AT }, band: 'strong' });
  assert.equal(bodyNote({ needs: { mental: used }, note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC }), null);
  const nextDay = bodyNote({ needs: { mental: { ...used, updatesToday: 0 } }, note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC });
  assert.deepEqual(nextDay.causes, ['mental']);
});

test('the cap bypass while asleep: Bladder below 15 at the cap goes out once, then stays quiet', () => {
  const engine = eng({ asleep: true, sleepSince: '2026-11-29T03:00:00Z' });
  const atCap = needState(10, { updatesMax: 6, updatesToday: 6, lastChargedRank: 0, told: { text: FINE, at: AT } });
  const first = bodyNote({ needs: { bladder: atCap }, note: null, bladderToldAt: null, engine, now: D(AT), tz: UTC });
  assert.deepEqual(first.causes, ['bladder']);
  const after = bodyNote({ needs: { bladder: { ...atCap, updatesToday: 7 } }, note: { text: '[body] Currently asleep', at: AT }, bladderToldAt: null, engine, now: D(AT), tz: UTC });
  assert.equal(after, null);
});

test('bedtime delay on a day-shift schedule (sleep 08:00–16:00): a 2.5 h nap ending at 21:00 moves bed to 09:00', () => {
  const p = prof({ sleepFrom: '08:00', sleepTo: '16:00' });
  const at = D('2026-11-29T20:00:00Z').getTime();
  const woke = simulate({ values: { energy: 100 }, state: napState(2.5, 0.25, at), from: new Date(at), to: new Date(at + H), profile: p, tz: UTC, health: null });
  assert.equal(woke.state.bedtimeDelayMin, 60, 'woke at Energy 95 on the first step: 150 min slept');
  const night = simulate({ values: woke.values, state: woke.state, from: new Date(at + H), to: D('2026-11-30T10:00:00Z'), profile: p, tz: UTC, health: null });
  assert.equal(night.state.sleepSince, '2026-11-30T09:00:00.000Z');
  assert.equal(night.state.bedtimeDelayMin, 0);
});

test('bedtime delay with a bedtime after midnight (01:00): the 1 h delay holds bed to 02:00 the next night', () => {
  const p = prof({ sleepFrom: '01:00', sleepTo: '09:00' });
  const at = D(AT).getTime();
  const woke = simulate({ values: { energy: 100 }, state: napState(2.5, 0.25, at), from: new Date(at), to: new Date(at + H), profile: p, tz: UTC, health: null });
  const night = chunked({ values: woke.values, state: woke.state, from: new Date(at + H), to: D('2026-11-30T05:00:00Z'), profile: p, tz: UTC });
  assert.equal(night.state.sleepSince, '2026-11-30T02:00:00.000Z');
  inRange(assert, night.values);
});

test('the new engine fields survive status.json; an old file without them gets the defaults', () => {
  const e = normalizeEntry(JSON.parse(JSON.stringify({ name: 'K', phase: 'tracking', engine: { bedtimeDelayMin: 75, lastSleepQuality: 0.7, socialSession: { credited: 12.5, updatedAt: AT } } })));
  assert.equal(e.engine.bedtimeDelayMin, 75);
  assert.equal(e.engine.lastSleepQuality, 0.7);
  assert.equal(e.engine.socialSession.credited, 12.5);
  const old = normalizeEntry({ name: 'K', phase: 'tracking', engine: { asleep: false } });
  assert.equal(old.engine.bedtimeDelayMin, 0);
  assert.equal(old.engine.lastSleepQuality, null);
  const bad = normalizeEntry({ name: 'K', phase: 'tracking', engine: { bedtimeDelayMin: 'x', lastSleepQuality: 'NaN' } });
  assert.equal(bad.engine.bedtimeDelayMin, 0);
  assert.equal(bad.engine.lastSleepQuality, null);
});

const napRecord = (napsH) => bootstrapRecord({
  facts: readAnswer(JSON.stringify({ sleep: { state: 'napping', slept_h: 7, ended_h: 8, quality: 'poor', naps_h: napsH } })),
  at: D(AT), profile: prof(),
});

test('first activation mid-nap: the nap comes off the awake clock once, not twice', () => {
  // main sleep ended 07:00; a 1 h nap so far, woken 15:30 (1.5 h): 9 h up minus twice 1.5 h = 6 h at 16:00
  const rec = napRecord(1);
  const at = D(AT).getTime();
  const r = simulate({ values: { energy: 60 }, state: eng(rec.body), from: new Date(at), to: new Date(at + H), profile: prof(), tz: UTC, health: null });
  assert.equal(r.state.asleep, false);
  approx(assert, (at + H - Date.parse(r.state.awakeSince)) / H, 6, 1e-9);
});

test('a 3 h nap counts as sleep but does not become "slept 3 h last night", nor last night’s quality', () => {
  const rec = napRecord(3);
  const at = D(AT).getTime();
  const r = simulate({ values: { energy: 60 }, state: eng(rec.body), from: new Date(at), to: new Date(at + H), profile: prof(), tz: UTC, health: null });
  assert.equal(r.state.asleep, false);
  assert.equal(r.state.awakeSince, iso(at + 0.25 * H));
  assert.equal(r.state.bedtimeDelayMin, 105);
  assert.equal(r.state.lastSleepHours, 7);
  assert.equal(r.state.lastSleepQuality, 0.7);
});

test('first activation awake after a poor night: quiet rest is held to 10 × 0.7', () => {
  const rec = bootstrapRecord({
    facts: readAnswer(JSON.stringify({ sleep: { state: 'awake', slept_h: 7, ended_h: 2, quality: 'poor', naps_h: 0 } })),
    at: D(AT), profile: prof(),
  });
  assert.equal(rec.body.lastSleepQuality, 0.7);
  const entry = normalizeEntry({ name: 'K', phase: 'bootstrap', bootstrap: rec });
  const started = startTracking(entry, { profile: prof(), tz: UTC, now: D(AT) });
  assert.equal(started.engine.lastSleepQuality, 0.7);
  const rest = rateOf('mental', mom({}, { state: { ...started.engine, cognitiveMode: 'quiet_rest' } }));
  assert.equal(rest.perHour, 7);
});

test('the Social ledger: 30 min live, then a medium session adds only the 10 points left; chunked = one run', () => {
  const at = D(AT).getTime();
  const start = eng({ lastChatActivityAt: AT, socialMode: 'call', socialTone: 'warm' });
  const one = simulate({ values: { social: 20 }, state: start, from: new Date(at), to: new Date(at + 0.5 * H), profile: prof(), tz: UTC, health: null });
  const parts = chunked({ values: { social: 20 }, state: start, from: new Date(at), to: new Date(at + 0.5 * H), profile: prof(), tz: UTC, chunkMin: 5 });
  approx(assert, one.values.social, 20 + 20 * 1.2 * 0.5, 1e-6);
  approx(assert, parts.values.social, one.values.social, 1e-6);
  approx(assert, one.state.socialSession.credited, 10, 1e-9);
  const v = { ...one.values };
  const gain = applySocialActivity({ values: v, state: { ...one.state }, mode: 'call', tone: 'warm', duration: 'medium', at: new Date(at + 0.5 * H) });
  approx(assert, gain, 10 * 1.2, 1e-9);
});

test('one turn with everything at the extremes stays inside 0–100', () => {
  const values = { hunger: 100, thirst: 0, energy: 0, bladder: 0, hygiene: 0, fun: 100, social: 100, solitude: 0, mental: 100, desire: 0 };
  const state = eng({ alcoholUnits: 9 });
  applySceneEvents({
    values, state, profile: prof(), at: D(AT), events: [
      { kind: 'meal', portion: 'heavy' }, { kind: 'drink', amount: 'bottle', type: 'alcohol', alcohol: 'spirits' },
      { kind: 'fun', engagement: 'loved', duration: 'long' }, { kind: 'social', mode: 'group', tone: 'warm', duration: 'long' },
    ],
  });
  inRange(assert, values);
  assert.equal(values.mental, 100);
});

test('a shower in the same turn counts before company: no unwashed ×0.7 on the social gain', async () => {
  const { applySceneEvents } = await import('../src/core/engine.js');
  const { emptyEngine } = await import('../src/core/tracker.js');
  const { normalizeProfile } = await import('../src/core/state.js');
  const at = new Date('2026-11-29T15:00:00Z');
  const run = (withShower) => {
    const values = { hygiene: 10, social: 20, mental: 50, energy: 80, solitude: 60 };
    const state = { ...emptyEngine() };
    const events = [...(withShower ? [{ kind: 'hygiene', action: 'shower' }] : []), { kind: 'social', mode: 'in_person', tone: 'casual', duration: 'short' }];
    applySceneEvents({ values, state, profile: normalizeProfile({}), health: null, events, at });
    return values.social;
  };
  assert.ok(run(true) > run(false), `washed ${run(true)} vs unwashed ${run(false)}`);
});
