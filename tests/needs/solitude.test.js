// Solitude: drains only while interacting (8/h × mode × personality × tone × comfort, clamp [2, 20]),
// paused in the 'holdover', +12/h alone awake, +10/h asleep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, mentalBodyFactor, applyFunActivity } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote } from '../../src/core/notes.js';
import { startingValues } from '../../src/core/bootstrap.js';
import { SP, UTC, prof, eng, D, mom, approx, sim, chunked, allNeeds, inRange, mBody } from './_helpers.js';

const AT = '2026-11-29T15:00:00Z';
const chat = (minAgo, mode = 'text', tone = 'casual', extra = {}) => eng({ lastChatActivityAt: new Date(D(AT).getTime() - minAgo * 60000).toISOString(), socialMode: mode, socialTone: tone, ...extra });
const r = (p, extra) => rateOf('solitude', mom(p, extra)).perHour; // signed: + recovers, − drains

test('solitude rateOf by hand: alone, asleep, holdover, active modes × personality × tone × comfort, clamp', () => {
  assert.equal(r(), 12);
  assert.equal(r({}, { asleep: true }), 10);
  assert.equal(r({}, { state: chat(20, 'text') }), 0, 'text holdover 15–45');
  assert.equal(r({}, { state: chat(46, 'text') }), 12);
  approx(assert, r({}, { state: chat(0, 'text') }), -3.2, 1e-9);
  approx(assert, r({}, { state: chat(0, 'call') }), -8, 1e-9);
  approx(assert, r({}, { state: chat(0, 'group') }), -12.8, 1e-9);
  approx(assert, r({ personality: 'introvert' }, { state: chat(0, 'in_person') }), -12, 1e-9);
  approx(assert, r({ personality: 'extrovert' }, { state: chat(0, 'text') }), -2, 1e-9, '1.6 → floor 2');
  approx(assert, r({ personality: 'introvert' }, { state: chat(0, 'group', 'tense') }), -20, 1e-9, '28.8 → ceiling 20');
  approx(assert, r({}, { state: chat(0, 'in_person', 'warm', { intimateComfort: true }) }), -4.8, 1e-9);
  approx(assert, r({}, { state: chat(0, 'in_person', 'tense', { intimateComfort: true }) }), -12, 1e-9, 'no comfort when tense');
  assert.equal(r({}, { state: chat(0, 'text'), asleep: true }), 10, 'asleep wins');
});

test('solitude simulate: 1 h after a text / a call, the night, 12 h, chunking, cap at 100', () => {
  // text: 15 min at −3.2, 30 min paused, 15 min at +12 → 50 − 0.8 + 3 = 52.2
  approx(assert, sim({ values: { solitude: 50 }, state: chat(0, 'text'), from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.solitude, 52.2, 1e-6);
  // call: 30 min at −8, 15 min paused, 15 min at +12 → 50 − 4 + 3 = 49
  approx(assert, sim({ values: { solitude: 50 }, state: chat(0, 'call'), from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.solitude, 49, 1e-6);
  approx(assert, sim({ values: { solitude: 10 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.solitude, 90, 1e-6);
  assert.equal(sim({ values: { solitude: 10 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.solitude, 100);
  const base = { values: { solitude: 0 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T15:01:00Z'); const to = D('2026-11-29T20:01:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, one.values.solitude, 60, 1e-6);
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.solitude, 60, 1e-4);
  inRange(assert, one.values);
});

test('solitude at the first activation: interacting drains from 85, alone rises from 60', () => {
  const at = D(AT);
  const a = startingValues({ social: { state: 'interacting', h: 2, mode: 'group', tone: 'tense' } }, at, { personality: 'introvert' });
  assert.equal(a.answers.solitude.start, 85 - 20 * 2);
  const b = startingValues({ social: { state: 'alone', h: 3, mode: 'none', tone: 'none' } }, at, {});
  assert.equal(b.answers.solitude.start, 96);
});

test('solitude cross-links: < 15 strains Mental +0.25 and halves fun in a social event', () => {
  approx(assert, mentalBodyFactor({ values: { solitude: 14 }, state: eng() }, 0), mBody(0.25), 1e-9);
  assert.equal(applyFunActivity({ values: { fun: 0, solitude: 14 }, state: eng(), engagement: 'mild', duration: 'short', inSocialEvent: true, at: D(AT) }), 5);
});

test('solitude bands, nextChanges, bodyNote', () => {
  assert.equal(factOf('solitude', 49.49), 'Could use some quiet space');
  assert.equal(factOf('solitude', 29.49), 'Socially drained, needs alone time');
  assert.equal(factOf('solitude', 14.49), 'Overstimulated, really needs to be alone');
  const n = nextChanges({ values: { solitude: 55 }, state: chat(0, 'group', 'tense'), now: D(AT), profile: prof({ personality: 'introvert' }), tz: UTC, health: null });
  assert.deepEqual(n.solitude, { text: 'Could use some quiet space', at: '2026-11-29T15:20:00.000Z' }); // 5.5/20 h = 16.5 min
  const alone = nextChanges({ values: { solitude: 55 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.equal(alone.solitude, null, 'alone it only rises');
  assert.equal(bodyNote({ needs: allNeeds({ solitude: 40 }), note: null, bladderToldAt: null, engine: eng(), now: D(AT), tz: UTC }).text, '[body, 3:00 PM] Solitude: could use some quiet space (40)');
});

test('solitude edge cases: 100 stays 100, zero-length, backwards', () => {
  assert.equal(sim({ values: { solitude: 100 }, from: D(AT), to: D('2026-11-29T18:00:00Z') }).values.solitude, 100);
  assert.equal(sim({ values: { solitude: 20 }, from: D(AT), to: D(AT) }).values.solitude, 20);
  assert.equal(sim({ values: { solitude: 20 }, from: D(AT), to: D('2026-11-29T11:00:00Z') }).values.solitude, 20);
});
