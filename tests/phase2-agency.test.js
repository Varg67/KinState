// Phase 2 tests: closing the agency loop in active chat (Perceived State Only notes, initiative cues,
// --ttl 0 revocation, status intents & pending auto-confirm, activeMeal coalescing, snack-then-lunch,
// lastReadDiag, run/kin.js CLI edge cases) and offscreen autonomy (away.js + --key away on return).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createKin } from '../run/kin.js';
import { runProgram } from '../run/program.js';
import { fakeKindroid, BOOTSTRAP_JSON } from './support/fake-kindroid.js';
import { bodyNote, awayNote, FINE, INITIATIVE_CUE, NOTE_MAX_CHARS, AWAY_KEY, AWAY_TTL_HOURS } from '../src/core/notes.js';
import { SCENE_QUESTION, buildSceneQuestion } from '../src/core/sceneQuestion.js';
import { readScene } from '../src/core/mood.js';
import { readEvent, pendingSummary, flushPendingIntents, applySceneRead } from '../src/core/events.js';
import { runAwayAutonomy } from '../src/core/away.js';
import { normalizeEntry, normalizeProfile } from '../src/core/state.js';

const H = 3600e3;
const MIN = 60000;
const fakeKinCli = fileURLToPath(new URL('./support/fake-kin-cli.mjs', import.meta.url));
const START = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } };
const TRACK = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } };
const READ = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } };
const TICK = { trigger: 'schedule' };

const TZ = 'America/Sao_Paulo';
const iso = (ms) => new Date(ms).toISOString();

let tailIdx = 0;
function sceneAnswer({ events = [], sleep = null, same = null, from = 0 } = {}) {
  tailIdx += 1;
  return JSON.stringify({
    mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea',
    last_from_person: from, last_msg: { by: 'person', tail: same || `agency turn ${tailIdx}` },
    ...(sleep ? { sleep_state: sleep } : {}),
    events,
  });
}

async function trackedKin({ now = '2026-11-29T15:00:00Z', profile = {}, bootstrap = BOOTSTRAP_JSON } = {}) {
  const fake = fakeKindroid({ now, profile });
  fake.answers.bootstrap = [bootstrap];
  const ctx = { next: sceneAnswer({ same: 'opening hello message' }), prompts: [], lines: [] };
  fake.answers.mood = [(p) => { ctx.prompts.push(p); return typeof ctx.next === 'function' ? ctx.next(p) : ctx.next; }];
  const run = (ev) => runProgram({ event: ev, kin: fake.kin, clock: fake.clock, retryAfterMs: 1, log: (l) => ctx.lines.push(l) });
  await run(START);
  await run(TRACK);
  fake.calls.length = 0;
  return { fake, run, ctx, engine: () => fake.entry().engine, values: () => fake.entry().engine.values };
}

// ------------------------------------------------------------ 1. run/kin.js & fake-kin-cli

test('run/kin.js: emits --ttl 0, truncates facts > 1000 chars, guards leading dash, retries once on 429/exit 75', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kinstate-kin-cli-'));
  mkdirSync(join(dir, 'files'));
  writeFileSync(join(dir, 'options.json'), JSON.stringify({ bootstrap: BOOTSTRAP_JSON, mood: '{}', putRateLimitOnce: true }));
  const prevDir = process.env.FAKE_DIR;
  process.env.FAKE_DIR = dir;
  try {
    const kin = createKin({ bin: fakeKinCli, putRetryDelayMs: 5 });
    await kin.tell('', { kin: 'k1', key: 'body', ttl: 0 });
    await kin.tell(`--flag ${'x'.repeat(1500)}`, { kin: 'k1', key: 'body', ttl: 3 });
    await kin.put('status.json', '{"v":1,"kins":{}}');

    const calls = readFileSync(join(dir, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(calls[0], ['tell', '--kin', 'k1', '--key', 'body', '--ttl', '0', '']);
    assert.equal(calls[1][0], 'tell');
    assert.ok(calls[1][7].startsWith(' --flag '), 'leading dash guarded');
    assert.ok(calls[1][7].length <= 1000, `length ${calls[1][7].length}`);

    const putCalls = calls.filter((c) => c[0] === 'files' && c[1] === 'put');
    assert.equal(putCalls.length, 2, 'put retried once after exit 75 rate limit');
    assert.equal(existsSync(join(dir, 'put-rate-limited')), true);
    assert.equal(readFileSync(join(dir, 'files', 'status.json'), 'utf8'), '{"v":1,"kins":{}}');
  } finally {
    if (prevDir === undefined) delete process.env.FAKE_DIR;
    else process.env.FAKE_DIR = prevDir;
  }
});

// ------------------------------------------------------------ 2. notes.js: Perceived State Only, Initiative, Revoke, awayNote

test('notes.js: Perceived State Only removes raw numbers, rank>=2 includes INITIATIVE_CUE, rank 1 omits it, return to Fine revokes', () => {
  const now = new Date('2026-11-29T18:00:00Z');
  const need = (value, extra = {}) => ({ value, rate: 10, factors: [], next: null, recent: [], told: null, updatesToday: 0, updatesMax: 12, lastChargedRank: 0, ...extra });

  const mild = bodyNote({ needs: { hunger: need(35) }, note: null, bladderToldAt: null, engine: { lastMealAt: '2026-11-29T14:00:00Z' }, now, tz: TZ });
  assert.doesNotMatch(mild.text, /\(\d+(?:,|\))/);
  assert.equal(mild.text.includes(INITIATIVE_CUE), false, 'mild omits initiative cue');
  assert.match(mild.text, /Hunger: hungry \(last ate 4 h ago\)/);

  const moderate = bodyNote({ needs: { hunger: need(22) }, note: null, bladderToldAt: null, engine: {}, now, tz: TZ });
  assert.doesNotMatch(moderate.text, /\(\d+(?:,|\))/);
  assert.equal(moderate.text.includes(INITIATIVE_CUE), true, 'moderate includes initiative cue');

  const asleepBladder = bodyNote({ needs: { bladder: need(8) }, note: null, bladderToldAt: null, engine: { asleep: true, sleepSince: '2026-11-29T15:00:00Z' }, now, tz: TZ });
  assert.equal(asleepBladder.text.includes(INITIATIVE_CUE), true, 'asleep urgent bladder includes initiative cue');

  const revoke = bodyNote({
    needs: { hunger: need(85, { told: { text: 'Hungry', at: '2026-11-29T17:00:00Z' }, updatesToday: 12, updatesMax: 12, lastChargedRank: 1 }) },
    note: { text: '[body, 2:00 PM] Hunger: hungry', at: '2026-11-29T17:00:00Z' },
    bladderToldAt: null,
    now, tz: TZ,
  });
  assert.deepEqual({ text: revoke.text, revoke: revoke.revoke, ttl: revoke.ttl, causes: revoke.causes, changed: revoke.changed }, {
    text: '', revoke: true, ttl: 0, causes: [], changed: ['hunger'],
  });

  const a = awayNote({
    away: {
      from: '2026-11-29T12:00:00Z',
      to: '2026-11-29T17:45:00Z',
      toldAt: null,
      items: [
        { at: '2026-11-29T13:00:00Z', until: null, kind: 'bathroom', what: 'Used the bathroom', note: '', event: false },
        { at: '2026-11-29T14:00:00Z', until: null, kind: 'meal', what: 'Had lunch', note: '', event: true },
        { at: '2026-11-29T15:00:00Z', until: null, kind: 'drink', what: 'Drank a glass of water', note: '', event: true },
        { at: '2026-11-29T16:00:00Z', until: null, kind: 'fun', what: 'Read for a bit', note: '', event: true },
      ],
      alsoSent: [],
    },
    now, tz: TZ,
  });
  assert.ok(a);
  assert.match(a.text, /^\[away, 3:00 PM\] While away: had lunch, drank a glass of water, read for a bit\.$/);
  assert.ok(a.text.length <= NOTE_MAX_CHARS);
  assert.equal(awayNote({ away: { from: '2026-11-29T12:00:00Z', to: '2026-11-29T17:45:00Z', toldAt: '2026-11-29T18:00:00Z', items: [{ what: 'Had lunch' }] }, now, tz: TZ }), null);
});

// ------------------------------------------------------------ 3. sceneQuestion.js & mood.js

test('sceneQuestion & mood.js: status field, {{pending}} slot, single parse, turnBy, unknownCount', () => {
  assert.ok(SCENE_QUESTION.includes('"status": "done"|"ongoing"|"going_to"|"started"|"cancelled"'));
  assert.ok(SCENE_QUESTION.includes('Pending from earlier: {{pending}}.'));
  const built = buildSceneQuestion('Bianca', { since: 2, recorded: 'none', pending: 'meal pasta (10m ago)' });
  assert.ok(built.includes('Pending from earlier: meal pasta (10m ago).'));
  assert.doesNotMatch(built, /\{\{/);

  const parsed = readScene(JSON.stringify({
    mood: 'content', intensity: 4, about: 'myself', cause: 'relaxing at home',
    last_from_person: 0, last_msg: { by: 'person', tail: 'what are you eating?' },
    events: [{ kind: 'meal', name: 'pasta', status: 'ongoing' }, { kind: 'nonsense_event' }, { kind: 'flying' }],
  }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.turnBy, 'person');
  assert.equal(parsed.unknownCount, 2);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].status, 'ongoing');
  assert.equal(Object.prototype.hasOwnProperty.call(readEvent({ kind: 'meal', status: 'done' }), 'status'), false, 'done omits status');
});

// ------------------------------------------------------------ 4. events.js: pending intents, activeMeal coalescing, snack-then-lunch, lastReadDiag

test('events.js: going_to defers, repeated going_to keeps confirmAt, cancelled clears, due pending auto-confirms with synced needs', async () => {
  const k = await trackedKin({ now: '2026-11-29T15:00:00Z' });
  const h0 = k.values().hunger;
  const intake0 = k.engine().dailyIntake;
  // Turn 1 (15:15): going_to meal pasta -> deferred, not applied yet
  k.fake.advance(15);
  k.ctx.next = sceneAnswer({ events: [{ kind: 'meal', name: 'pasta', portion: 'normal', status: 'going_to' }] });
  await k.run(READ);
  assert.ok(k.values().hunger < h0, 'going_to does not refill yet');
  assert.equal(k.engine().sceneLog.pending.length, 1);
  const firstConfirmAt = k.engine().sceneLog.pending[0].confirmAt;
  assert.equal(k.engine().sceneLog.lastReadDiag.reason, 'pending');
  assert.match(pendingSummary(k.engine().sceneLog, new Date('2026-11-29T15:25:00Z')), /^meal pasta/);

  // Turn 2 (15:25): repeated going_to preserves confirmAt
  k.fake.at('2026-11-29T15:25:00Z');
  k.ctx.next = sceneAnswer({ events: [{ kind: 'meal', name: 'pasta', portion: 'normal', status: 'going_to' }] });
  await k.run(READ);
  assert.equal(k.engine().sceneLog.pending[0].confirmAt, firstConfirmAt);

  // Turn 3 (15:35, >= 20m): next tick auto-confirms without another read needed
  k.fake.at('2026-11-29T15:36:00Z');
  await k.run(TICK);
  assert.equal(k.engine().sceneLog.pending.length, 0);
  assert.ok(k.values().hunger >= 95 && k.engine().dailyIntake === intake0 + 3, 'pending meal auto-confirmed');
  assert.equal(k.fake.entry().needs.hunger.value, Math.round(k.values().hunger));

  // Cancellation path: queue then cancel before confirmAt
  k.fake.at('2026-11-29T16:00:00Z');
  const t0 = k.values().thirst;
  k.ctx.next = sceneAnswer({ events: [{ kind: 'drink', name: 'tea', amount: 'glass', status: 'started' }] });
  await k.run(READ);
  assert.equal(k.engine().sceneLog.pending.length, 1);
  k.fake.advance(10);
  k.ctx.next = sceneAnswer({ events: [{ kind: 'drink', name: 'tea', status: 'cancelled' }] });
  await k.run(READ);
  assert.equal(k.engine().sceneLog.pending.length, 0);
  k.fake.advance(20);
  await k.run(TICK);
  assert.ok(k.values().thirst < t0, 'cancelled intent never applied');
});

test('events.js: activeMeal coalesces snack -> normal incrementally without double-counting; snack then distinct lunch >=25m both apply; lastReadDiag saved on same_turn', async () => {
  const k = await trackedKin({ now: '2026-11-29T15:00:00Z', bootstrap: BOOTSTRAP_JSON.replace('"h":3,"portion":"normal"', '"h":9,"portion":"light"').replace('"name":"pasta with chicken","h":3', '"name":"toast","h":9') });
  const intake0 = k.engine().dailyIntake;
  // Make room for food cleanly
  const st = k.fake.status();
  st.kins.k1.engine.values.hunger = 25;
  st.kins.k1.needs.hunger.value = 25;
  k.fake.files.set('status.json', JSON.stringify(st));

  // Ongoing meal starting small (snack = +20, +1 pt)
  k.fake.advance(15);
  k.ctx.next = sceneAnswer({ events: [{ kind: 'meal', name: 'pasta', portion: 'snack', status: 'ongoing', h: 0 }] });
  await k.run(READ);
  const afterSnack = k.values().hunger;
  assert.equal(k.engine().dailyIntake, intake0 + 1);
  assert.equal(k.engine().sceneLog.activeMeal.appliedPortion, 'snack');

  // Same ongoing meal 15m later upgraded to normal (+40 delta, +2 delta pts -> total +3 pts, NOT +4)
  k.fake.advance(15);
  k.ctx.next = sceneAnswer({ events: [{ kind: 'meal', name: 'pasta', portion: 'normal', status: 'ongoing', h: 0 }] });
  await k.run(READ);
  assert.ok(k.values().hunger - afterSnack > 34 && k.values().hunger - afterSnack < 42, `expected ~+40 delta, got ${k.values().hunger - afterSnack}`);
  assert.equal(k.engine().dailyIntake, intake0 + 3, 'coalesced to single normal meal (3 pts total)');
  assert.equal(k.engine().sceneLog.lastReadDiag.reason, 'applied');

  // Same_turn read still persists lastReadDiag
  k.fake.advance(15);
  const prevMsg = JSON.parse(k.ctx.next).last_msg.tail;
  k.ctx.next = sceneAnswer({ same: prevMsg, events: [{ kind: 'meal', name: 'pasta', portion: 'normal', h: 0 }] });
  await k.run(READ);
  assert.equal(k.engine().sceneLog.lastReadDiag.reason, 'same_turn');
  assert.equal(k.engine().sceneLog.lastReadDiag.turnChanged, false);

  // Separate test: finished snack then distinct lunch 30m later apply BOTH (1 + 3 = +4 pts)
  const k2 = await trackedKin({ now: '2026-11-29T18:00:00Z' });
  const baseIntake = k2.engine().dailyIntake;
  k2.fake.advance(15);
  k2.ctx.next = sceneAnswer({ events: [{ kind: 'meal', name: 'apple', portion: 'snack', h: 0 }] });
  await k2.run(READ);
  assert.equal(k2.engine().dailyIntake, baseIntake + 1);
  k2.fake.advance(30);
  k2.ctx.next = sceneAnswer({ events: [{ kind: 'meal', name: 'turkey sandwich', portion: 'normal', h: 0 }] });
  await k2.run(READ);
  assert.equal(k2.engine().dailyIntake, baseIntake + 4, 'snack + distinct lunch >= 25m later both count');
});

// ------------------------------------------------------------ 5. away.js & program.js: offscreen autonomy + --key away on return

test('away.js: gate refuses active/asleep/<=60m; over 12h away simulates self-care, prevents starvation, leaves user bond untouched, and sends --key away on return', async () => {
  const base = await trackedKin({
    now: '2026-11-29T12:00:00Z', // 09:00 local (Sunday)
    profile: { relationshipType: 'partner' },
  });
  const startEntry = base.fake.entry();
  // Gate test: < 60m away refuses
  const tooSoon = runAwayAutonomy({
    ...startEntry,
    engine: { ...startEntry.engine, awaySince: '2026-11-29T12:00:00Z', scene: { ...startEntry.engine.scene, mode: 'idle' } },
  }, { profile: normalizeProfile({}), tz: TZ, now: new Date('2026-11-29T13:00:00Z'), kinId: 'k1' });
  assert.equal(tooSoon.acted, false, 'exact 60m does not trigger (> 60m required)');

  // Now simulate 12h away with the person absent
  let chatTicks = 0;
  base.ctx.next = () => {
    chatTicks += 1;
    return sceneAnswer({ from: Math.round(chatTicks * 0.5), same: 'see you tonight' });
  };
  const bondBefore = base.engine().relationships.targets.user.affection;
  for (let m = 15; m <= 12 * 60; m += 15) {
    base.fake.advance(15);
    await base.run(TICK);
  }
  const awayEntry = base.fake.entry();
  assert.ok(awayEntry.away && awayEntry.away.items.length >= 2, `away items populated: ${JSON.stringify(awayEntry.away)}`);
  assert.equal(awayEntry.away.toldAt, null, 'not told yet while away');
  assert.ok(awayEntry.engine.values.hunger > 20, `Kin ate while away (hunger ${awayEntry.engine.values.hunger})`);
  assert.ok(awayEntry.engine.values.thirst > 20, `Kin drank while away (thirst ${awayEntry.engine.values.thirst})`);
  assert.equal(awayEntry.engine.relationships.targets.user.affection, bondBefore, 'user bond never warmed by away social');

  // Person returns to active chat -> --key away --ttl 4 sent ONCE
  base.fake.calls.length = 0;
  base.fake.advance(15);
  base.ctx.next = sceneAnswer({ from: 0, events: [] }); // fresh user message tail
  await base.run(READ);
  const awayTells = base.fake.tells().filter((t) => t[2].key === AWAY_KEY);
  assert.equal(awayTells.length, 1, 'away summary told on return');
  assert.equal(awayTells[0][2].ttl, AWAY_TTL_HOURS);
  assert.match(awayTells[0][1], /^\[away, .*\] While away:/);
  assert.ok(base.fake.entry().away.toldAt, 'away.toldAt marked');

  // Subsequent active turn never resends old [away]
  base.fake.calls.length = 0;
  base.fake.advance(15);
  base.ctx.next = sceneAnswer({ from: 0, events: [] });
  await base.run(TICK);
  assert.equal(base.fake.tells().filter((t) => t[2].key === AWAY_KEY).length, 0);
});
