// Social: base 4/h awake, floor 1.5, ceiling 7, paused asleep and while interacting ('active' phase).
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applySocialActivity, mentalBodyFactor } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { SP, UTC, prof, eng, D, H, mom, approx, sim, chunked, allNeeds, inRange, mBody } from './_helpers.js';

const r = (p, extra) => -rateOf('social', mom(p, extra)).perHour || 0;
const AT = '2026-11-29T15:00:00Z';
const chat = (minAgo, mode = 'text') => eng({ lastChatActivityAt: new Date(D(AT).getTime() - minAgo * 60000).toISOString(), socialMode: mode, socialTone: 'casual' });

test('social rateOf by hand: personality, sickness, low energy, floor', () => {
  assert.equal(r(), 4);
  approx(assert, r({ personality: 'introvert' }), 2.4, 1e-9);
  approx(assert, r({ personality: 'extrovert' }), 5.2, 1e-9);
  approx(assert, r({}, { health: { condition: 'cold', stage: 'peak' } }), 2, 1e-9);
  approx(assert, r({}, { health: { condition: 'flu', stage: 'start' } }), 3, 1e-9);
  approx(assert, r({}, { health: { condition: 'headache', stage: 'peak' } }), 4, 1e-9, 'headache does not slow Social');
  approx(assert, r({}, { values: { energy: 19 } }), 2, 1e-9);
  approx(assert, r({}, { values: { energy: 19.5 } }), 4, 1e-9, 'uiVal 20');
  approx(assert, r({ personality: 'introvert' }, { health: { condition: 'flu', stage: 'peak' } }), 1.5, 1e-9, '1.2 → floor 1.5');
  assert.equal(r({ personality: 'extrovert' }, { asleep: true }), 0);
});

test('social rateOf: refills while interacting (text ≤ 15 min, call ≤ 30 min), decays in holdover and alone', () => {
  approx(assert, r({}, { state: chat(15, 'text') }), -9.8, 1e-9, '+20 × text 0.7 × casual 0.7');
  assert.equal(r({}, { state: chat(16, 'text') }), 4);
  approx(assert, r({}, { state: chat(30, 'call') }), -14, 1e-9, '+20 × call 1 × casual 0.7');
  assert.equal(r({}, { state: chat(31, 'call') }), 4);
  assert.equal(r({}, { state: chat(5, 'none') }), 4, 'mode none: alone');
  assert.equal(r({}, { state: chat(-5, 'text') }), 4, 'chat time in the future: alone');
});

test('social simulate: 1 h after a text (15 min refilling, capped at 100), night paused, 12 h, chunking', () => {
  approx(assert, sim({ values: { social: 100 }, state: chat(0), from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.social, 97, 1e-6);
  assert.equal(sim({ values: { social: 70 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.social, 70);
  approx(assert, sim({ values: { social: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.social, 84, 1e-6);
  const base = { values: { social: 100 }, state: eng(), profile: prof({ personality: 'extrovert' }), tz: SP };
  const from = D('2026-11-29T18:02:00Z'); const to = D('2026-11-30T06:02:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, one.values.social, 100 - 5.2 * (7 + 58 / 60), 0.25, '7 h 58 min awake then asleep (step-mid quantization ≤ 2.5 min)');
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.social, 100 - 5.2 * (7 + 58 / 60), 0.25, '7-min chunks');
  inRange(assert, one.values);
});

test('applySocialActivity: mode × tone, delta credit, hygiene penalty, warm → Mental', () => {
  const at = D(AT);
  const v = { social: 10, mental: 50 }; const s = eng();
  assert.equal(applySocialActivity({ values: v, state: s, mode: 'text', tone: 'warm', duration: 'medium', at }), 16.8);
  approx(assert, v.mental, 55, 1e-9);
  assert.equal(s.lastChatActivityAt, at.toISOString());
  assert.equal(s.socialMode, 'text');
  assert.equal(applySocialActivity({ values: v, state: s, mode: 'text', tone: 'warm', duration: 'long', at: new Date(at.getTime() + 15 * 60000) }), 16.8);
  assert.equal(applySocialActivity({ values: { social: 0 }, state: eng(), mode: 'group', tone: 'tense', duration: 'long', at }), 8);
  assert.equal(applySocialActivity({ values: { social: 0, hygiene: 24 }, state: eng(), mode: 'call', tone: 'casual', duration: 'short', at }), 7, 'call: no hygiene penalty');
  const w = { social: 95 }; applySocialActivity({ values: w, state: eng(), mode: 'in_person', tone: 'warm', duration: 'long', at });
  assert.equal(w.social, 100);
});

test('social cross-links: < 15 strains Mental +0.15', () => {
  approx(assert, mentalBodyFactor({ values: { social: 14 }, state: eng() }, 0), mBody(0.15), 1e-9);
});

test('social bands, nextChanges, bodyNote', () => {
  assert.equal(factOf('social', 49.49), 'Wants company');
  assert.equal(factOf('social', 29.49), 'Craving warm, genuine company');
  assert.equal(factOf('social', 14.49), 'Feeling isolated');
  const n = nextChanges({ values: { social: 59.9 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.social, { text: 'Wants company', at: '2026-11-29T17:40:00.000Z' });
  // with a chat just now: 15 min refilling first (+9.8 / h to 62.35), then 4 / h down to 49.5
  const n2 = nextChanges({ values: { social: 59.9 }, state: chat(0), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n2.social, { text: 'Wants company', at: '2026-11-29T18:30:00.000Z' });
  assert.equal(bodyNote({ needs: allNeeds({ social: 40 }), note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC }).text, '[body, 3:00 PM] Social: wants company (40)');
});

test('social edge cases: 0, zero-length, backwards', () => {
  assert.equal(sim({ values: { social: 0 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.social, 0);
  assert.equal(sim({ values: { social: 33 }, from: D(AT), to: D(AT) }).values.social, 33);
  assert.equal(sim({ values: { social: 33 }, from: D(AT), to: D('2026-11-29T03:00:00Z') }).values.social, 33);
});
