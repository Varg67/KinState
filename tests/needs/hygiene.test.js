// Hygiene: base 3/h awake, floor 1.5, ceiling 6, ×0.5 asleep; neatness, flu, period; soilState clean/sweaty/dirty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, simulate, nextChanges, applyHygiene, applyIntimacy, applySocialActivity } from '../../src/core/engine.js';
import { factOf } from '../../src/core/needs.js';
import { bodyNote, hygieneFact } from '../../src/core/notes.js';
import { startingValues } from '../../src/core/bootstrap.js';
import { SP, UTC, prof, eng, D, H, mom, approx, sim, chunked, allNeeds, inRange } from './_helpers.js';

const r = (p, extra) => -rateOf('hygiene', mom(p, extra)).perHour;
const AT = '2026-11-29T15:00:00Z';

test('hygiene rateOf by hand', () => {
  assert.equal(r(), 3);
  approx(assert, r({ neatness: 'relaxed' }), 2.4, 1e-9);
  approx(assert, r({ neatness: 'neat' }), 3.6, 1e-9);
  approx(assert, r({}, { health: { condition: 'flu', stage: 'peak' } }), 3.75, 1e-9);
  approx(assert, r({}, { phase: 'period' }), 4.05, 1e-9);
  approx(assert, r({}, { phase: 'period_light' }), 3.45, 1e-9);
  approx(assert, r({ neatness: 'neat' }, { health: { condition: 'flu', stage: 'peak' }, phase: 'period' }), 6, 1e-9, '6.075 → ceiling 6');
  approx(assert, r({ neatness: 'relaxed' }, { asleep: true }), 1.2, 1e-9);
  approx(assert, r({}, { asleep: true }), 1.5, 1e-9);
});

test('hygiene simulate: 1 h, night, 12 h; chunking; 3 days in range', () => {
  approx(assert, sim({ values: { hygiene: 100 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.hygiene, 97, 1e-6);
  approx(assert, sim({ values: { hygiene: 100 }, from: D('2026-11-29T02:00:00Z'), to: D('2026-11-29T10:00:00Z'), tz: SP }).values.hygiene, 88, 1e-6);
  approx(assert, sim({ values: { hygiene: 100 }, from: D('2026-11-29T00:00:00Z'), to: D('2026-11-29T12:00:00Z'), tz: SP }).values.hygiene, 76, 1e-6);
  const base = { values: { hygiene: 100 }, state: eng(), profile: prof(), tz: SP };
  const from = D('2026-11-29T20:01:00Z'); const to = D('2026-11-30T20:01:00Z');
  const one = simulate({ ...base, from, to, health: null });
  approx(assert, one.values.hygiene, 100 - 16 * 3 - 8 * 1.5, 1e-6, '24 h: 16 h awake + 8 h asleep');
  approx(assert, chunked({ ...base, from, to, chunkMin: 7 }).values.hygiene, one.values.hygiene, 0.2);
  inRange(assert, sim({ values: { hygiene: 100 }, from: D(AT), to: new Date(D(AT).getTime() + 72 * H) }).values);
});

test('applyHygiene: shower, freshen_up, wash_hands, sweaty, dirty', () => {
  const at = D(AT);
  const s1 = eng({ soilState: 'dirty' }); const v1 = { hygiene: 10, mental: 50 };
  applyHygiene({ values: v1, state: s1, action: 'shower', at });
  assert.deepEqual([v1.hygiene, v1.mental, s1.soilState, s1.lastShowerAt], [100, 58, 'clean', at.toISOString()]);
  const v2 = { hygiene: 95 }; applyHygiene({ values: v2, state: eng(), action: 'freshen_up', at });
  assert.equal(v2.hygiene, 100, 'capped');
  const v3 = { hygiene: 50 }; applyHygiene({ values: v3, state: eng(), action: 'wash_hands', at });
  assert.equal(v3.hygiene, 55);
  const s4 = eng(); const v4 = { hygiene: 10 }; applyHygiene({ values: v4, state: s4, action: 'dirty', at });
  assert.deepEqual([v4.hygiene, s4.soilState], [0, 'dirty']);
  const s5 = eng({ soilState: 'dirty' }); applyHygiene({ values: { hygiene: 80 }, state: s5, action: 'sweaty', at });
  assert.equal(s5.soilState, 'dirty', 'sweaty does not downgrade dirty');
});

test('applyHygiene sweaty: −20 as in the design and in the first activation (bootstrap uses 20)', () => {
  const v = { hygiene: 80 }; applyHygiene({ values: v, state: eng(), action: 'sweaty', at: D(AT) });
  const boot = startingValues({ hygiene: { shower_h: 0, since: 'sweaty' } }, D(AT), {});
  assert.equal(boot.answers.hygiene.start, 80, 'bootstrap: 100 − 20');
  assert.equal(v.hygiene, 60, `applyHygiene sweaty gave ${v.hygiene} (−${80 - v.hygiene})`);
});

test('applyHygiene freshen_up clears "sweaty" if it clears the worse "dirty"', () => {
  const s = eng({ soilState: 'sweaty' }); applyHygiene({ values: { hygiene: 60 }, state: s, action: 'freshen_up', at: D(AT) });
  assert.equal(s.soilState, 'clean', `soilState stays ${s.soilState}`);
});

test('hygiene side effects: intimacy −15 and sweaty, accident ≤ 20, social in person × 0.7 when < 25', () => {
  const v = { hygiene: 50, desire: 0 }; const s = eng(); applyIntimacy({ values: v, state: s, profile: prof(), at: D(AT) });
  assert.deepEqual([v.hygiene, s.soilState], [35, 'sweaty']);
  const w = { hygiene: 20, social: 50 };
  assert.equal(applySocialActivity({ values: w, state: eng(), mode: 'in_person', tone: 'warm', duration: 'medium', at: D(AT) }), 16.8); // 20 × 1.2 × 0.7
});

test('hygiene bands, hygieneFact, nextChanges and bodyNote', () => {
  assert.equal(factOf('hygiene', 49.49), 'Needs a shower');
  assert.equal(hygieneFact(49.5), 'Fine');
  assert.equal(hygieneFact(29.49), 'Feeling dirty');
  assert.equal(hygieneFact(29.49, 'sweaty'), 'Feeling dirty and sweaty');
  assert.equal(hygieneFact(14.49, 'sweaty'), 'Smelly');
  assert.equal(hygieneFact(80, 'dirty'), 'Got dirty, needs to wash up');
  const n = nextChanges({ values: { hygiene: 59.9 }, state: eng(), now: D(AT), profile: prof(), tz: UTC, health: null });
  assert.deepEqual(n.hygiene, { text: 'Needs a shower', at: '2026-11-29T18:30:00.000Z' }); // 10.4 / 3 = 208 min → step 210
  const now = D(AT);
  assert.equal(bodyNote({ needs: allNeeds({ hygiene: 40 }), note: null, bladderToldAt: null, engine: eng({ lastShowerAt: '2026-11-28T13:00:00Z' }), now, tz: UTC }).text,
    '[body, 3:00 PM] Hygiene: needs a shower (40, last showered 26 h ago)');
  assert.equal(bodyNote({ needs: allNeeds({ hygiene: 74 }), note: null, bladderToldAt: null, engine: eng({ soilState: 'sweaty' }), now, tz: UTC }).text,
    '[body, 3:00 PM] Hygiene: sweaty from exertion (74)');
});

test('a "got sweaty" first activation should not leave the Kin sweaty (and Desire braked) for days with nothing to clear it', () => {
  // Nothing in run/program.js calls applyHygiene, so soilState 'sweaty' from the bootstrap can never be cleared.
  const x = sim({ values: { hygiene: 80, desire: 100 }, state: eng({ soilState: 'sweaty' }), from: D(AT), to: new Date(D(AT).getTime() + 48 * H) });
  const desireRate = -rateOf('desire', mom({ libido: 'medium', age: 35 }, { state: x.state, values: { hygiene: 80 } })).perHour;
  assert.notEqual(x.state.soilState, 'sweaty', `after 48 h soilState = ${x.state.soilState}, Desire rate ${desireRate} (×0.6)`);
});

test('hygiene edge cases: 0 stays 0, absent, zero-length, backwards', () => {
  assert.equal(sim({ values: { hygiene: 0 }, from: D(AT), to: D('2026-11-29T16:00:00Z') }).values.hygiene, 0);
  const v = { fun: 50 }; applyHygiene({ values: v, state: eng(), action: 'shower', at: D(AT) });
  assert.equal('hygiene' in v, false);
  assert.equal(sim({ values: { hygiene: 61 }, from: D(AT), to: D(AT) }).values.hygiene, 61);
  assert.equal(sim({ values: { hygiene: 61 }, from: D(AT), to: D('2026-11-28T15:00:00Z') }).values.hygiene, 61);
});
