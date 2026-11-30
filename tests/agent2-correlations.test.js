// The multi-need correlation scenarios: band hysteresis in the notes, one turn's events applied together, the Mental
// hub and its gates, Social during a conversation, the Desire brakes and the nap ceiling.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rateOf, simulate, mentalBodyFactor, applyMeal, applyDrink, applyFunActivity, applySocialActivity, applyIntimacy,
  applySceneEvents, NAP_CEILING_MIN,
} from '../src/core/engine.js';
import { bandWithHysteresis } from '../src/core/needs.js';
import { bodyNote, FINE } from '../src/core/notes.js';
import { normalizeEntry } from '../src/core/state.js';
import { bootstrapRecord } from '../src/core/tracker.js';
import { readAnswer } from '../src/core/bootstrap.js';
import { UTC, prof, eng, D, H, mom, approx, needState } from './needs/_helpers.js';

const AT = '2026-11-29T15:00:00Z';
const M = 60000;
const iso = (ms) => new Date(ms).toISOString();

// ------------------------------------------------------------ hysteresis (C-2)

test('bandWithHysteresis: falls at once, rises only 3 points past the edge', () => {
  assert.equal(bandWithHysteresis(49, 'ok'), 'mild');
  assert.equal(bandWithHysteresis(52, 'mild'), 'mild');
  assert.equal(bandWithHysteresis(53, 'mild'), 'ok');
  assert.equal(bandWithHysteresis(29, 'mild'), 'moderate');
  assert.equal(bandWithHysteresis(32, 'moderate'), 'moderate');
  assert.equal(bandWithHysteresis(33, 'moderate'), 'mild');
  assert.equal(bandWithHysteresis(14, 'moderate'), 'strong');
  assert.equal(bandWithHysteresis(17, 'strong'), 'strong');
  assert.equal(bandWithHysteresis(18, 'strong'), 'moderate');
  assert.equal(bandWithHysteresis(60, 'strong'), 'ok', 'a refill rises through every band at once');
  assert.equal(bandWithHysteresis(48), 'mild', 'no band kept: the value’s own');
  assert.equal(bandWithHysteresis(49.6, 'mild'), 'mild', 'shown value 50 is still inside the deadband');
});

/** Runs the notes over a timeline the way the run does: band kept every check, told/updates kept when sent. */
function runNotes(timeline, needId = 'mental', cap = 4) {
  let st = needState(70, { updatesMax: cap, band: 'ok' });
  let note = null;
  const out = [];
  for (const [min, value] of timeline) {
    const now = new Date(D(AT).getTime() + min * M);
    st = { ...st, value, band: bandWithHysteresis(value, st.band) };
    const body = bodyNote({ needs: { [needId]: st }, note, bladderToldAt: null, engine: eng(), now, tz: UTC });
    if (body) {
      note = { text: body.text, at: now.toISOString() };
      if (body.changed.includes(needId)) {
        st = {
          ...st,
          told: { text: body.toldFacts[needId], at: now.toISOString() },
          updatesToday: st.updatesToday + (body.causes.includes(needId) ? 1 : 0),
          lastChargedRank: body.nextRanks[needId],
        };
      }
    }
    out.push({ min, sent: body ? body.text : null, updatesToday: st.updatesToday, band: st.band });
  }
  return out;
}

test('C-2 flapping 51/49/51/49/51/48 costs one update; the moderate and the strong still go out (1, 2, 3)', () => {
  const log = runNotes([[0, 51], [15, 49], [30, 51], [45, 49], [60, 51], [75, 48], [180, 22], [270, 8]]);
  const at = (min) => log.find((l) => l.min === min);
  assert.equal(at(0).sent, null);
  assert.match(at(15).sent, /Mental: head feels a bit tired/);
  for (const min of [30, 45, 60, 75]) assert.equal(at(min).sent, null, `no note at min ${min}`);
  assert.equal(at(60).updatesToday, 1);
  assert.equal(at(180).updatesToday, 2);
  assert.match(at(180).sent, /Mental: mentally drained/);
  assert.equal(at(270).updatesToday, 3);
  assert.match(at(270).sent, /Mental: mentally fried/);
});

test('C-2 the first strong entry of the day passes the cap once; returning to Fine stays free', () => {
  const st = needState(8, { updatesMax: 4, updatesToday: 4, lastChargedRank: 2, told: { text: 'Mentally drained, hard to concentrate', at: AT }, band: 'strong' });
  const now = new Date(D(AT).getTime() + H);
  const b1 = bodyNote({ needs: { mental: st }, note: null, bladderToldAt: null, engine: eng(), now, tz: UTC });
  assert.ok(b1.causes.includes('mental'), 'strong past the cap is charged and sent');
  assert.match(b1.text, /mentally fried/);
  // back to Fine (free), then strong again the same day: the bypass is used up (updatesToday 5 > 4)
  const fine = bodyNote({ needs: { mental: { ...st, value: 80, band: 'ok', updatesToday: 5, lastChargedRank: 3, told: { text: b1.toldFacts.mental, at: AT } } }, note: null, bladderToldAt: null, engine: eng(), now, tz: UTC });
  assert.equal(fine.toldFacts.mental, FINE);
  assert.deepEqual(fine.causes, []);
  const again = bodyNote({ needs: { mental: { ...st, value: 8, band: 'strong', updatesToday: 5, lastChargedRank: 0, told: { text: FINE, at: AT } } }, note: null, bladderToldAt: null, engine: eng(), now, tz: UTC });
  assert.equal(again, null, 'second strong entry past the cap stays silent');
});

test('C-2 the band is kept in status.json; an old file without it falls back to the value’s own band', () => {
  const e = normalizeEntry({ name: 'K', needs: { mental: { value: 51, band: 'mild' }, fun: { value: 40 }, hunger: { value: 40, band: 'nonsense' } } });
  assert.equal(e.needs.mental.band, 'mild');
  assert.equal(e.needs.fun.band, 'ok');
  assert.equal(e.needs.hunger.band, 'ok');
  const n = bodyNote({ needs: { mental: e.needs.mental }, note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC });
  assert.match(n.text, /Mental: head feels a bit tired, could use a short break \(51\)/, 'still mild at 51 inside the deadband');
});

// ------------------------------------------------------------ one turn's events (H-1)

test('H-1 dinner + wine at Hunger 25: the meal first gives 4.0 u, not the empty-stomach 5.2 u', () => {
  const at = D(AT);
  const wine = { kind: 'drink', amount: 'bottle', type: 'alcoholic', alcohol: 'medium' };
  const meal = { kind: 'meal', portion: 'normal' };
  const s = eng();
  applySceneEvents({ values: { hunger: 25, thirst: 55, bladder: 80 }, state: s, profile: prof(), events: [wine, meal], at });
  approx(assert, s.alcoholUnits, 4.0, 1e-9);
  // the wrong order, by hand
  const s2 = eng(); const v2 = { hunger: 25, thirst: 55, bladder: 80 };
  applyDrink({ values: v2, state: s2, profile: prof(), amount: 'bottle', type: 'alcoholic', alcohol: 'medium', at });
  applyMeal({ values: v2, state: s2, portion: 'normal', withDrink: true, at });
  approx(assert, s2.alcoholUnits, 5.2, 1e-9);
});

test('H-1 intimacy reads the pre-turn snapshot: Fun 55 (ok), Mental 31, and the other activities are excluded', () => {
  const at = D(AT);
  const v = { energy: 28, hygiene: 55, thirst: 45, mental: 16, fun: 40, desire: 12 };
  const s = eng();
  const r = applySceneEvents({
    values: v, state: s, profile: prof(), at,
    events: [{ kind: 'fun', engagement: 'loved', duration: 'medium' }, { kind: 'social', mode: 'in_person', tone: 'warm', duration: 'medium' },
      { kind: 'exercise', intensity: 'moderate' }, { kind: 'intimacy' }],
  });
  assert.deepEqual(r.applied, ['intimacy']);
  assert.equal(v.fun, 55);
  assert.equal(v.mental, 31, 'Energy 28 before the turn: the full +15');
  assert.equal(v.energy, 16);
  assert.equal(s.funSession, null);
  assert.equal(s.socialSession, null);
  // gated on the values after its own cost (Energy 16 < 25) it would only give +7.5
  const late = { ...v, mental: 16 };
  applyIntimacy({ values: late, state: eng(), profile: prof(), at, snapshot: { energy: 16 } });
  assert.equal(late.mental, 23.5);
});

test('H-1 exercise wins over fun and social (fun not counted); fun + social share one Mental gain', () => {
  const at = D(AT);
  const v = { fun: 40, social: 40, mental: 40, energy: 80, solitude: 80 };
  const r = applySceneEvents({ values: v, state: eng(), profile: prof(), at, events: [{ kind: 'exercise', intensity: 'light' }, { kind: 'fun', engagement: 'loved', duration: 'short' }] });
  assert.deepEqual(r.applied, ['exercise']);
  assert.equal(v.fun, 40);
  assert.equal(v.mental, 50, 'the workout’s +10, not the fun');
  const u = { fun: 40, mental: 40 };
  assert.deepEqual(applySceneEvents({ values: u, state: eng(), profile: prof(), at, events: [{ kind: 'exercise' }, { kind: 'fun', engagement: 'loved', duration: 'short' }] }).applied, ['fun'],
    'no intensity: the workout is ignored and the fun applies');
  assert.ok(u.fun > 40);
  const p = { fun: 40, social: 40, mental: 40, energy: 80, solitude: 80 };
  const r2 = applySceneEvents({ values: p, state: eng(), profile: prof(), at, events: [{ kind: 'social', mode: 'group', tone: 'warm', duration: 'medium' }, { kind: 'fun', engagement: 'loved', duration: 'medium' }] });
  assert.deepEqual(r2.applied, ['social', 'fun']);
  assert.equal(p.fun, 70);
  approx(assert, p.social, 64, 1e-9);
  assert.equal(p.mental, 52.5, 'max(fun +12.5, social +5), not the sum');
});

test('H-1 stuffed only from a real meal: light salad at 92 no, heavy at 92 yes, normal from Hunger 80', () => {
  const at = D(AT);
  const s1 = eng(); applyMeal({ values: { hunger: 92 }, state: s1, portion: 'light', at });
  assert.equal(s1.stuffedUntil, null);
  const s2 = eng(); applyMeal({ values: { hunger: 92 }, state: s2, portion: 'heavy', at });
  assert.equal(s2.stuffedUntil, iso(D(AT).getTime() + 2 * H));
  const s3 = eng(); applyMeal({ values: { hunger: 80 }, state: s3, portion: 'normal', at });
  assert.equal(s3.stuffedUntil, iso(D(AT).getTime() + 2 * H));
  const s4 = eng(); applyMeal({ values: { hunger: 79 }, state: s4, portion: 'normal', at });
  assert.equal(s4.stuffedUntil, null);
});

// ------------------------------------------------------------ Mental (H-2)

test('H-2 m_corpo is a smooth curve: Δ 0.4 → 1.32, 0.8 → 1.53, 1.5 → 1.73', () => {
  const f = (values) => mentalBodyFactor({ values, state: eng() }, D(AT).getTime());
  approx(assert, f({ bladder: 10 }), 1.32, 0.005);
  approx(assert, f({ energy: 20, hunger: 10, thirst: 10 }), 1.53, 0.005);
  approx(assert, f({ bladder: 10, energy: 20, hunger: 10, thirst: 10, fun: 10, social: 10 }), 1.73, 0.005);
  assert.ok(f({ bladder: 10, energy: 20, hunger: 10, thirst: 10, fun: 10, social: 10, solitude: 10, desire: 10 }) > f({ bladder: 10, energy: 20, hunger: 10, thirst: 10, fun: 10, social: 10 }), 'one more discomfort still weighs');
});

test('H-2 party gating: no +Mental while Tipsy or drained in company, half when tired', () => {
  const at = D(AT);
  const fun = (values, state, inSocialEvent = false) => {
    applyFunActivity({ values, state, engagement: 'loved', duration: 'medium', inSocialEvent, at });
    return values.mental;
  };
  assert.equal(fun({ fun: 30, mental: 50, energy: 80 }, eng()), 62.5);
  assert.equal(fun({ fun: 30, mental: 50, energy: 80 }, eng({ alcoholUnits: 2.7 })), 50, 'Tipsy');
  assert.equal(fun({ fun: 30, mental: 50, energy: 80, solitude: 15 }, eng(), true), 50, 'Solitude < 20 at a party');
  assert.equal(fun({ fun: 30, mental: 50, energy: 80, solitude: 15 }, eng(), false), 62.5, 'alone: Solitude does not gate');
  assert.equal(fun({ fun: 30, mental: 50, energy: 24 }, eng()), 56.25, 'Energy < 25: half');
  const v = { social: 20, mental: 50, energy: 80, solitude: 10 };
  applySocialActivity({ values: v, state: eng(), mode: 'group', tone: 'warm', duration: 'medium', at });
  assert.equal(v.mental, 50, 'warm company while socially drained');
  const i = { mental: 30, energy: 80, desire: 10 };
  applyIntimacy({ values: i, state: eng({ alcoholUnits: 3 }), profile: prof(), at });
  assert.equal(i.mental, 30);
});

test('H-2 waking Hungover caps Mental at 45', () => {
  const from = D('2026-11-29T06:30:00Z'); const to = D('2026-11-29T07:30:00Z');
  const state = eng({ asleep: true, sleepSource: 'schedule', sleepSince: '2026-11-28T23:30:00Z', sleepQuality: 0.75, alcoholUnits: 0.5, alcoholPeakUnits: 4.05 });
  const r = simulate({ values: { mental: 90, thirst: 60 }, state, from, to, profile: prof(), tz: UTC, health: null });
  assert.ok(r.state.hungoverUntil);
  assert.ok(r.values.mental <= 45, `Mental ${r.values.mental}`);
  assert.ok(r.values.mental > 40);
  assert.equal(r.state.lastSleepQuality, 0.75);
  // no hangover: Mental keeps what sleep gave
  const sober = simulate({ values: { mental: 90, thirst: 60 }, state: { ...state, alcoholPeakUnits: 1 }, from, to, profile: prof(), tz: UTC, health: null });
  assert.ok(sober.values.mental > 85);
});

test('H-2 alcohol dehydration lasts while ≥ 0.8 u or before alcoholDehydrateUntil', () => {
  const thirst = (state) => -rateOf('thirst', mom({}, { state })).perHour;
  approx(assert, thirst(eng()), 7, 1e-9);
  approx(assert, thirst(eng({ alcoholUnits: 1.0 })), 9.1, 1e-9);
  approx(assert, thirst(eng({ alcoholUnits: 0.5 })), 7, 1e-9);
  approx(assert, thirst(eng({ alcoholUnits: 0.5, alcoholDehydrateUntil: '2026-11-29T16:00:00Z' })), 9.1, 1e-9);
});

test('H-2 quiet rest: none when Tipsy or Bladder < 15, never above what sleep gives', () => {
  const rest = (state, values = {}) => rateOf('mental', mom({}, { state: eng({ cognitiveMode: 'quiet_rest', ...state }), values })).perHour;
  assert.equal(rest({}), 8);
  assert.equal(rest({ alcoholUnits: 2.0 }), 0);
  assert.equal(rest({}, { bladder: 14 }), 0);
  assert.equal(rest({ lastSleepQuality: 0.6 }), 6, 'a poor night: 10 × 0.6');
  assert.equal(rest({ lastSleepQuality: 1.1 }), 8);
});

// ------------------------------------------------------------ Social ↔ Solitude (M-1)

const chatting = (mode, tone, extra = {}) => eng({ lastChatActivityAt: AT, socialMode: mode, socialTone: tone, ...extra });

test('M-1 Social refills during a conversation: +20 / h × mode × tone × unwashed', () => {
  const gain = (state, values = {}) => rateOf('social', mom({}, { state, values })).perHour;
  approx(assert, gain(chatting('in_person', 'warm')), 24, 1e-9);
  approx(assert, gain(chatting('text', 'casual')), 9.8, 1e-9);
  approx(assert, gain(chatting('group', 'tense')), 4, 1e-9);
  approx(assert, gain(chatting('in_person', 'tense', { soilState: 'sweaty' })), 2.8, 1e-9);
  approx(assert, gain(chatting('in_person', 'warm'), { hygiene: 24 }), 16.8, 1e-9);
  approx(assert, gain(chatting('call', 'warm'), { hygiene: 10 }), 24, 1e-9, 'a call: hygiene does not matter');
  // 2 h of tense group talk while sweaty no longer leaves Social and Solitude both in the red
  let state = chatting('group', 'tense', { soilState: 'sweaty', soilSince: AT });
  let values = { social: 20, solitude: 56 };
  for (let m = 0; m < 120; m += 15) {
    state = { ...state, lastChatActivityAt: iso(D(AT).getTime() + m * M) };
    ({ values, state } = simulate({ values, state, from: new Date(D(AT).getTime() + m * M), to: new Date(D(AT).getTime() + (m + 15) * M), profile: prof({ personality: 'introvert' }), tz: UTC, health: null }));
  }
  approx(assert, values.social, 25.6, 1e-6);
});

test('M-1 the live gain and a reported session share one ledger: no double count', () => {
  const at = D(AT);
  const s0 = eng();
  const v0 = { social: 20, mental: 50 };
  assert.equal(applySocialActivity({ values: v0, state: s0, mode: 'text', tone: 'casual', duration: 'short', at }), 4.9);
  const r = simulate({ values: v0, state: s0, from: at, to: new Date(at.getTime() + 15 * M), profile: prof(), tz: UTC, health: null });
  approx(assert, r.values.social, 20 + 4.9 + 9.8 * 0.25, 1e-6);
  approx(assert, r.state.socialSession.credited, 15, 1e-9, '10 reported + 5 live');
  const later = new Date(at.getTime() + 15 * M);
  assert.equal(applySocialActivity({ values: r.values, state: r.state, mode: 'text', tone: 'casual', duration: 'medium', at: later }), 2.45, 'only the 5 left of medium');
});

test('M-1 "Craving warm, genuine company"; the mild Social note is held back mid-conversation', () => {
  const now = D(AT);
  const mild = bodyNote({ needs: { social: needState(40) }, note: null, bladderToldAt: null, engine: chatting('in_person', 'warm'), now, tz: UTC });
  assert.equal(mild, null);
  const alone = bodyNote({ needs: { social: needState(40) }, note: null, bladderToldAt: null, engine: eng(), now, tz: UTC });
  assert.match(alone.text, /Social: wants company \(40\)/);
  const moderate = bodyNote({ needs: { social: needState(25) }, note: null, bladderToldAt: null, engine: chatting('in_person', 'warm'), now, tz: UTC });
  assert.match(moderate.text, /Social: craving warm, genuine company \(25\)/);
});

// ------------------------------------------------------------ Desire

test('Desire: Drunk ×0.6 between Tipsy ×1.2 and Very drunk ×0.3; sweat alone no longer brakes', () => {
  const M35 = { libido: 'medium', age: 35 };
  const r = (extra) => -rateOf('desire', mom(M35, extra)).perHour;
  approx(assert, r({ state: eng({ alcoholUnits: 2.5 }) }), 3.6, 1e-9);
  approx(assert, r({ state: eng({ alcoholUnits: 4 }) }), 1.8, 1e-9);
  approx(assert, r({ state: eng({ alcoholUnits: 6 }) }), 0.9, 1e-9);
  approx(assert, r({ state: eng({ soilState: 'sweaty' }) }), 3, 1e-9);
  approx(assert, r({ state: eng({ soilState: 'dirty' }) }), 1.8, 1e-9);
  approx(assert, r({ values: { hygiene: 19 } }), 1.8, 1e-9);
  approx(assert, r({ values: { hygiene: 19 }, state: eng({ soilState: 'dirty' }) }), 1.8, 1e-9, 'one brake, not two');
});

// ------------------------------------------------------------ nap ceiling

const napState = (napH, wakeInH, at) => eng({
  asleep: true, sleepSource: 'scene', sleepSince: iso(at - napH * H), sceneWakeAt: iso(at + wakeInH * H), sleepQuality: 1,
});

test('Nap ceiling: 2.5 h so far + 15 min = 75 min past 1.5 h, and bedtime moves from 23:00 to 00:15', () => {
  const at = D('2026-11-29T15:00:00Z').getTime();
  const p = prof();
  const woke = simulate({ values: { energy: 50 }, state: napState(2.5, 0.25, at), from: new Date(at), to: new Date(at + H), profile: p, tz: UTC, health: null });
  assert.equal(woke.state.asleep, false);
  assert.equal(woke.state.bedtimeDelayMin, 2.75 * 60 - NAP_CEILING_MIN);
  const before = simulate({ values: woke.values, state: woke.state, from: new Date(at + H), to: D('2026-11-30T00:10:00Z'), profile: p, tz: UTC, health: null });
  assert.equal(before.state.asleep, false, 'still up at 00:10');
  const after = simulate({ values: before.values, state: before.state, from: D('2026-11-30T00:10:00Z'), to: D('2026-11-30T00:30:00Z'), profile: p, tz: UTC, health: null });
  assert.equal(after.state.asleep, true);
  assert.equal(after.state.sleepSince, '2026-11-30T00:15:00.000Z');
  assert.equal(after.state.bedtimeDelayMin, 0, 'used up');
});

test('Nap ceiling: the delay caps at 2 h; a nap within the ceiling moves nothing; 3 h+ counts as sleep', () => {
  const at = D('2026-11-29T15:00:00Z').getTime();
  const long = simulate({ values: { energy: 50 }, state: napState(4, 0.25, at), from: new Date(at), to: new Date(at + H), profile: prof(), tz: UTC, health: null });
  assert.equal(long.state.bedtimeDelayMin, 120);
  assert.equal(long.state.awakeSince, iso(at + 0.25 * H), 'over 3 h: the awake clock starts again');
  const short = simulate({ values: { energy: 50 }, state: napState(0.5, 1, at), from: new Date(at), to: new Date(at + 2 * H), profile: prof(), tz: UTC, health: null });
  assert.equal(short.state.asleep, false);
  assert.equal(short.state.bedtimeDelayMin, 0);
});

test('Nap ceiling: the first activation keeps the nap as long as it was, so naps_h 2.5 moves bedtime', () => {
  const at = D('2026-11-29T15:00:00Z');
  const rec = bootstrapRecord({ facts: readAnswer(JSON.stringify({ sleep: { state: 'napping', slept_h: 6, ended_h: 8, quality: 'okay', naps_h: 2.5 } })), at, profile: prof() });
  assert.equal(rec.body.sleepSince, iso(at.getTime() - 2.5 * H));
  assert.equal(rec.body.sceneWakeAt, iso(at.getTime() + 0.25 * H), 'still wakes 15 min later');
  const exhaustion = simulate({ values: { energy: 0 }, state: eng({ asleep: true, sleepSource: 'exhaustion', sleepSince: iso(at.getTime() - 4 * H) }), from: at, to: new Date(at.getTime() + 2 * H), profile: prof(), tz: UTC, health: null });
  assert.equal(exhaustion.state.bedtimeDelayMin || 0, 0, 'the exhaustion lock is not a nap');
});
