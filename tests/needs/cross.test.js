// Cross-need checks: what the run actually does every 15 minutes, interaction phase, refills wiring, long gaps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulate, rateOf } from '../../src/core/engine.js';
import { readAnswer } from '../../src/core/bootstrap.js';
import { normalizeEntry } from '../../src/core/state.js';
import { bootstrapRecord, startTracking, advance } from '../../src/core/tracker.js';
import { SP, prof, eng, D, H, approx, inRange } from './_helpers.js';

const BOOT = JSON.stringify({
  full_meal: { h: 2, portion: 'normal' },
  drink: { name: 'water', h: 1, amount: 'glass', type: 'regular', alcohol: 'none' },
  sleep: { state: 'awake', slept_h: 8, ended_h: 6, quality: 'okay', naps_h: 0 },
  bathroom_h: 1, hygiene: { shower_h: 5, since: 'ordinary' },
  social: { state: 'interacting', h: 0.2, mode: 'text', tone: 'warm' },
  fun: 'okay', mental: 'okay', desire: 'low', health: 'healthy',
});
const AT = D('2026-11-29T16:00:00Z'); // 13:00 São Paulo, Sunday

function track(hours) {
  const p = prof();
  let e = startTracking(normalizeEntry({ name: 'K', phase: 'bootstrap', bootstrap: bootstrapRecord({ facts: readAnswer(BOOT), at: AT, profile: p }) }), { profile: p, tz: SP, now: AT });
  const runs = [e];
  for (let t = AT.getTime() + 15 * 60000; t <= AT.getTime() + hours * H; t += 15 * 60000) {
    e = normalizeEntry(advance(e, { profile: p, tz: SP, now: new Date(t) }));
    runs.push(e);
  }
  return { p, runs };
}

test('CONFIRM: nothing in the run calls the refill functions (apply*)', () => {
  const files = ['run/program.js', 'src/core/tracker.js', 'src/core/notes.js', 'main.js', 'run/kin.js'];
  for (const f of files) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.equal(/\bapply(Meal|Drink|SessionCredit|FunActivity|SocialActivity|Hygiene|Intimacy)\b/.test(src), false, f);
  }
});

test('CONFIRM: lastChatActivityAt is set only by the first activation; 45 min later Solitude only rises and Social never pauses', () => {
  const { runs } = track(24);
  const at45 = AT.getTime() + 45 * 60000;
  for (const e of runs) {
    assert.equal(e.engine.lastChatActivityAt, AT.toISOString(), 'never updated');
    const now = Date.parse(e.engine.at);
    if (now <= at45 || e.engine.asleep) continue;
    const m = { asleep: false, sleepQuality: 1, values: e.engine.values, health: null, phase: null, profile: prof(), state: e.engine, at: new Date(now) };
    assert.equal(rateOf('solitude', m).perHour, 12);
    assert.equal(rateOf('social', m).perHour < 0, true);
  }
  const last = runs[runs.length - 1];
  assert.equal(last.needs.solitude.value, 100);
});

test('CONFIRM: with no refills, over 24 h of 15-min runs only Energy, Solitude, Mental and (in the opening chat) Social go up', () => {
  const { runs } = track(24);
  const ups = {};
  for (let i = 1; i < runs.length; i += 1) {
    for (const [id, v] of Object.entries(runs[i].engine.values)) if (v > runs[i - 1].engine.values[id] + 1e-9) ups[id] = true;
  }
  assert.deepEqual(Object.keys(ups).sort(), ['energy', 'mental', 'social', 'solitude']);
  const last = runs[runs.length - 1];
  inRange(assert, last.engine.values);
  // what 24 h without refills leaves (whole values, as the screen shows them)
  const shown = Object.fromEntries(Object.entries(last.needs).map(([k, n]) => [k, n.value]));
  assert.deepEqual({ hunger: shown.hunger, thirst: shown.thirst, bladder: shown.bladder }, { hunger: 0, thirst: 0, bladder: 0 });
});

test('15-min runs through advance (normalize + round each run) agree with one 24 h simulate', () => {
  const { p, runs } = track(24);
  const first = runs[0];
  const one = simulate({ values: first.engine.values, state: first.engine, from: AT, to: new Date(AT.getTime() + 24 * H), profile: p, tz: SP, health: null });
  const last = runs[runs.length - 1].engine.values;
  for (const id of Object.keys(last)) approx(assert, last[id], one.values[id], 0.3, id);
});

test('time going backwards and huge gaps through advance', () => {
  const { p, runs } = track(1);
  const e = runs[runs.length - 1];
  const back = advance(e, { profile: p, tz: SP, now: new Date(Date.parse(e.engine.at) - 2 * H) });
  assert.deepEqual(back.engine.values, e.engine.values, 'no time passes');
  const far = advance(e, { profile: p, tz: SP, now: new Date(Date.parse(e.engine.at) + 30 * 24 * H) });
  inRange(assert, far.engine.values);
  for (const n of Object.values(far.needs)) assert.ok(Number.isFinite(n.value));
});
