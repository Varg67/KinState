// Fun: base 4/h awake, floor 2, ceiling 8, paused asleep; boredom trait, boring activity ×1.4, flu ×1.3.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applyFunActivity, applyIntimacy, mentalBodyFactor } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { SP, UTC, prof, eng, D, H, mom, approx, sim, chunked, allNeeds, inRange, mBody } from './_helpers.js';

const r = (p, extra) => -rateOf('fun', mom(p, extra)).perHour;
const AT = '2026-11-29T15:00:00Z';
const BORING = eng({ boringUntil: '2026-11-29T16:00:00Z' });

test('fun rateOf by hand, ceiling, asleep paused', () => {
  assert.equal(r(), 4);
  approx(assert, r({ boredom: 'easygoing' }), 3.2, 1e-9);
  approx(assert, r({ boredom: 'restless' }), 5, 1e-9);
  approx(assert, r({}, { state: BORING }), 5.6, 1e-9);
  approx(assert, r({}, { health: { condition: 'flu', stage: 'peak' } }), 5.2, 1e-9);
  approx(assert, r({ boredom: 'easygoing' }, { health: { condition: 'flu', stage: 'start' } }), 3.68, 1e-9);
  approx(assert, r({ boredom: 'restless' }, { state: BORING, health: { condition: 'flu', stage: 'peak' } }), 8, 1e-9, '9.1 → 8');
  assert.equal(r({ boredom: 'restless' }, { asleep: true }), 0);
});

test('fun simulate: 1 h, the night is paused, 12 h (São Paulo), the boring hour, chunking', () => {
  approx(assert, sim({ values: { fun: 100 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.fun, 96, 1e-6);
  assert.equal(sim({ values: { fun: 70 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.fun, 70);
  approx(assert, sim({ values: { fun: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.fun, 84, 1e-6);
  approx(assert, sim({ values: { fun: 100 }, state: BORING, from: D(AT), to: D('2026-11-29T17:00:00Z') }).values.fun, 100 - 5.6 - 4, 1e-6);
  const base = { values: { fun: 100 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T21:04:00Z'); const to = D('2026-11-30T21:04:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, one.values.fun, 100 - 16 * 4, 1e-6);
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.fun, one.values.fun, 0.3);
  inRange(assert, one.values);
});

test('applyFunActivity: delta credit within a session, engagement, tiredness, social overload, Mental', () => {
  const at = D(AT);
  const v = { fun: 20, mental: 50 }; const s = eng();
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'short', at }), 10);
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'medium', at: new Date(at.getTime() + 15 * 60000) }), 10);
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'long', at: new Date(at.getTime() + 30 * 60000) }), 20);
  assert.equal(v.fun, 60);
  approx(assert, v.mental, 50 + 4 + 4 + 8, 1e-9);
  assert.equal(applyFunActivity({ values: v, state: s, engagement: 'mild', duration: 'short', at: new Date(at.getTime() + 2 * H) }), 10, 'gap > 45 min: new session');
  const w = { fun: 90 }; assert.equal(applyFunActivity({ values: w, state: eng(), engagement: 'loved', duration: 'medium', at }), 30);
  assert.equal(w.fun, 100, 'capped');
  assert.equal(applyFunActivity({ values: { fun: 0, energy: 10 }, state: eng(), engagement: 'loved', duration: 'short', at }), 9);
  assert.equal(applyFunActivity({ values: { fun: 0, solitude: 10 }, state: eng(), engagement: 'mild', duration: 'short', inSocialEvent: true, at }), 5);
  const sb = eng(); assert.equal(applyFunActivity({ values: { fun: 50 }, state: sb, engagement: 'boring', duration: 'long', at }), 0);
  assert.equal(sb.boringUntil, '2026-11-29T16:00:00.000Z');
});

test('applyFunActivity: an engagement that gives nothing should not use up the session credit', () => {
  const at = D(AT); const s = eng(); const v = { fun: 20 };
  applyFunActivity({ values: v, state: s, engagement: 'okay', duration: 'short', at });
  const g = applyFunActivity({ values: v, state: s, engagement: 'loved', duration: 'short', at: new Date(at.getTime() + 15 * 60000) });
  assert.equal(g, 15, `credit already taken by a zero-gain call: got ${g}`);
});

test('fun side effects and cross-links: intimacy +15; < 15 strains Mental +0.15', () => {
  const v = { fun: 90, desire: 0 }; applyIntimacy({ values: v, state: eng(), profile: prof(), at: D(AT) });
  assert.equal(v.fun, 100);
  approx(assert, mentalBodyFactor({ values: { fun: 14 }, state: eng() }, 0), mBody(0.15), 1e-9);
});

test('fun bands, nextChanges, bodyNote and Maslow', () => {
  assert.equal(factOf('fun', 49.49), 'Needs a distraction');
  assert.equal(factOf('fun', 29.49), "Restless, hasn't done anything fun in a while");
  assert.equal(factOf('fun', 14.49), 'Seriously bored, craving something engaging');
  const n = nextChanges({ values: { fun: 59.9 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.fun, { text: 'Needs a distraction', at: '2026-11-29T17:40:00.000Z' }); // 10.4/4 = 156 min → 160
  const now = D(AT);
  assert.equal(bodyNote({ needs: allNeeds({ fun: 40 }), note: null, bladderToldAt: null, engine: eng(), now, tz: UTC }).text, '[body, 3:00 PM] Fun: needs a distraction');
  assert.equal(bodyNote({ needs: allNeeds({ fun: 40, thirst: 10 }), note: null, bladderToldAt: null, engine: eng(), now, tz: UTC }).text, '[body, 3:00 PM] Thirst: dizzy with thirst · You can act on this naturally in the scene or mention it if it fits.');
});

test('fun edge cases: 0, zero-length, backwards, state lowFunSince', () => {
  assert.equal(sim({ values: { fun: 0 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.fun, 0);
  assert.equal(sim({ values: { fun: 15 }, from: D(AT), to: D('2026-11-29T15:10:00Z') }).state.lowFunSince, '2026-11-29T15:10:00.000Z'); // 15 → 14.33 at 15:10
  assert.equal(sim({ values: { fun: 50 }, from: D(AT), to: D(AT) }).values.fun, 50);
  assert.equal(sim({ values: { fun: 50 }, from: D(AT), to: D('2026-11-29T05:00:00Z') }).values.fun, 50);
});
