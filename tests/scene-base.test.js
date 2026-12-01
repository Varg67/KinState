// Phase 4a: the scene read's base. Template 2, the chat's fingerprint, the cadence (15 min while chatting, an idle
// ladder of 30 / 60 / 90 min, a light check every 2 h asleep, none paused), the run's order (advance → ask → apply →
// notes → one save), the post-ask reserve, the review fixes (HIGH-1, MEDIUM-2..5, LOW-6..8), and the 3d contact
// guarantees under the new spacing of the readings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';
import { KIN_ASK_LIMIT, promptKind } from '../src/core/prompts.js';
import { SCENE_QUESTION, buildSceneQuestion } from '../src/core/sceneQuestion.js';
import { readScene, readContact, contactAt } from '../src/core/mood.js';
import { turnHashOf, tailWords, emptyScene, saneScene, planRead, afterRead, LADDER_MIN, SLEEP_CHECK_MIN, LIVE_RUN_MAX, CORRECTIONS_UNTIL } from '../src/core/scene.js';
import { normalizeEntry, normalizeProfile, normalizeRelationships } from '../src/core/state.js';
import { ensureRelationships, absorbContact, stepRelationshipsDay, relationshipEntry, NOISE_UNTRUST } from '../src/core/relationships.js';
import { dayKey } from '../src/core/time.js';

const H = 3600e3;
const MIN = 60000;
const T0 = Date.parse('2026-03-01T00:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const START = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } };
const TRACK = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } };
const READ = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } };
const TICK = { trigger: 'schedule' };
const hashOf = (by, tail) => turnHashOf({ last_msg: { by, tail } });
const answer = (extra = {}) => JSON.stringify({ mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea', ...extra });

/** A Kin tracked from 09:10 in São Paulo (awake), whose answers come from `reply(nowMs)`. */
async function tracked({ reply = () => answer(), now = '2026-11-29T12:10:00Z', settings = {}, profile = {}, log } = {}) {
  const fake = fakeKindroid({ now, settings, profile });
  fake.answers.mood = [() => reply(fake.clock().getTime())];
  const lines = [];
  fake.log = lines;
  const run = (event, extra = {}) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1, log: log || ((l) => lines.push(l)), ...extra });
  await run(START);
  await run(TRACK);
  fake.calls.length = 0;
  return { fake, run, lines };
}

// ------------------------------------------------------------ Template 2

test('Template 2: well under kin ask\'s 8,000 characters with the longest name, the mood question kind, no echoable example', () => {
  const long = buildSceneQuestion('A'.repeat(500));
  assert.ok(long.length < 5000, `${long.length} characters`);
  assert.ok(long.length < KIN_ASK_LIMIT);
  assert.ok(SCENE_QUESTION.includes('"last_msg"') && SCENE_QUESTION.includes('"last_from_person"'));
  assert.equal(promptKind(long), 'mood');
  const example = SCENE_QUESTION.split('Example:')[1];
  assert.doesNotMatch(example, /last_msg|last_from_person|tail/, 'nothing about the chat to echo');
  assert.equal(buildSceneQuestion('Bia $& Co').includes('Bia $& Co'), true);
});

test('Template 2: the spec (section 10.2) holds the same text, word for word', async () => {
  const { readFileSync } = await import('node:fs');
  const spec = readFileSync(new URL('../docs/especificacao-weak.md', import.meta.url), 'utf8');
  assert.equal(spec.split('### 10.2 Template')[1].split('```')[1].trim(), SCENE_QUESTION);
});

// ------------------------------------------------------------ the fingerprint

test('fingerprint: punctuation, case, accents and spacing variants of one message hash the same; another message does not', () => {
  const a = hashOf('person', 'See you after work, OK?!');
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.equal(hashOf('person', '  see   you after  WORK ok '), a);
  assert.equal(hashOf('user', 'see you... after work — ok'), a, '"user" is the person');
  assert.equal(hashOf('person', 'I said see you after work ok'), a, 'the Kin copying more words: the last five match');
  assert.equal(hashOf('Person ', '*smiles* see you after work, ok'), a);
  assert.notEqual(hashOf('kin', 'see you after work ok'), a, 'who wrote it counts');
  assert.notEqual(hashOf('person', 'see you after lunch ok'), a);
  assert.equal(hashOf('person', 'Até amanhã, café às sete'), hashOf('person', 'ate amanha cafe as sete'), 'accents dropped');
  assert.equal(tailWords('Hello, World!! 42'), 'hello world 42');
  for (const bad of [null, 'text', { by: 'person' }, { by: 'someone', tail: 'hi' }, { by: 'kin', tail: '...!' }, { by: 'kin', tail: 3 }, []]) {
    assert.equal(turnHashOf({ last_msg: bad }), null, JSON.stringify(bad));
  }
  assert.equal(turnHashOf({}), null);
  assert.equal(turnHashOf(Object.create({ last_msg: { by: 'kin', tail: 'hi' } })), null, 'own key only');
});

test('readScene: the mood and contact as before, plus the fingerprint; the tail\'s words are not in what it returns', () => {
  const r = readScene(answer({ last_from_person: 1, last_msg: { by: 'person', tail: 'zanzibar quokka lighthouse tonight' } }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.contact, { hours: 1 });
  assert.equal(r.turn, hashOf('person', 'zanzibar quokka lighthouse tonight'));
  assert.doesNotMatch(JSON.stringify(r), /zanzibar|quokka|lighthouse/);
  assert.equal(readScene(answer()).turn, null, 'missing: unknown');
  assert.equal(readScene('*waves*').ok, false);
});

test('privacy: no word of the newest message reaches status.json, the logs or kin end', async () => {
  const { fake, run, lines } = await tracked({ reply: () => answer({ last_from_person: 0, last_msg: { by: 'person', tail: 'zanzibar quokka lighthouse marmalade' } }) });
  fake.advance(15);
  const r = await run(TICK);
  await run(READ);
  const out = JSON.stringify([r, fake.files.get('status.json'), lines]);
  assert.doesNotMatch(out, /zanzibar|quokka|lighthouse|marmalade/i);
  assert.equal(fake.entry().engine.lastTurnHash, hashOf('person', 'zanzibar quokka lighthouse marmalade'));
  for (const t of fake.tells()) assert.doesNotMatch(t[1], /zanzibar|quokka/i);
});

// ------------------------------------------------------------ the cadence

const at = (ms) => new Date(ms);
function step(scene, { t, hash, last, hours = null, manual = false, answered = true, failure = null, asleep = false, paused = false }) {
  const plan = planRead(saneScene(scene, at(t)), { now: at(t), tz: 'UTC', asleep, paused, manual });
  if (!plan.read) return { scene: plan.scene, last, read: false };
  const r = afterRead(plan.scene, { now: at(t), hash, hours, last, manual, answered, failure, asks: 1, asleep });
  return { scene: r.scene, last: r.lastTurnHash, read: true, same: r.same };
}

test('cadence: a changed chat reads every 15 min; an unchanged one steps 30, 60, 90 and stays at 90; a change resets it', () => {
  const A = hashOf('person', 'a'); const B = hashOf('kin', 'b');
  let s = { scene: emptyScene(), last: null };
  const reads = [];
  for (let i = 0; i <= 40; i += 1) {
    const t = T0 + 9 * H + i * 15 * MIN;
    // The person writes at 09:00 and the Kin answers; from 09:30 on the person's last message is hours old.
    s = step(s.scene, { t, hash: i < 2 ? (i === 0 ? A : B) : B, last: s.last, hours: i < 2 ? 0 : 3 });
    if (s.read) reads.push(i * 15);
  }
  // 0 (first: changed), 15 (changed), 30 (same → +30), 60 (+60), 120 (+90), 210, 300, 390, 480, 570.
  assert.deepEqual(reads, [0, 15, 30, 60, 120, 210, 300, 390, 480, 570]);
  assert.equal(s.scene.idleSteps, 3);
  assert.equal(s.scene.mode, 'idle');
  const t = T0 + 9 * H + 660 * MIN;
  s = step(s.scene, { t, hash: hashOf('person', 'back again'), last: s.last, hours: 0 });
  assert.equal(s.read, true);
  assert.equal(s.scene.mode, 'active');
  assert.equal(s.scene.nextReadAt, iso(t + 15 * MIN));
  assert.deepEqual(LADDER_MIN, [15, 30, 60, 90]);
});

test('cadence (LOW-8): asleep, a light check every 2 h; a changed chat at a check reads every 15 min, then back to 2 h', () => {
  const A = hashOf('person', 'a');
  let s = step(emptyScene(), { t: T0, hash: A, last: null, hours: 0 });
  s = step(s.scene, { t: T0 + 15 * MIN, hash: A, last: s.last, hours: 3 });
  assert.equal(s.scene.idleSteps, 1);
  assert.equal(SLEEP_CHECK_MIN, 120);
  // Asleep from 00:30, last read at 00:15: checks at 02:15, 04:15, 06:15 only.
  const reads = [];
  for (let k = 2; k < 30; k += 1) {
    s = step(s.scene, { t: T0 + k * 15 * MIN, hash: A, last: s.last, hours: 3, asleep: true });
    assert.equal(s.scene.mode, 'asleep');
    if (s.read) reads.push(k * 15);
  }
  assert.deepEqual(reads, [135, 255, 375], 'every 2 h from the last read');
  const manual = step(s.scene, { t: T0 + 30 * 15 * MIN, hash: A, last: s.last, hours: 3, asleep: true, manual: true });
  assert.equal(manual.read, true, 'Update status always reads');
  assert.equal(manual.scene.nextReadAt, s.scene.nextReadAt, 'and leaves the planned check');
  s = step(s.scene, { t: T0 + 31 * 15 * MIN, hash: A, last: s.last, hours: 3 });
  assert.equal(s.read, true, 'the first start awake reads');
  assert.equal(s.scene.idleSteps, 2, 'and the ladder goes on from where it was');
  // A night chat: noticed at the next check, then read every 15 min while it changes, then the 2 h check again.
  let n = { scene: { ...emptyScene(), mode: 'idle', idleSteps: 3 }, last: A };
  n = step(n.scene, { t: T0 + 23 * H, hash: A, last: A, hours: 20, asleep: true }); // falls asleep: no read
  assert.equal(n.read, false);
  const night = [];
  for (let k = 1; k <= 24; k += 1) {
    const t = T0 + 23 * H + k * 15 * MIN;
    const chatting = t >= T0 + 24 * H && t <= T0 + 25 * H + 30 * MIN; // the person writes from 00:00 to 01:30
    n = step(n.scene, { t, hash: chatting ? hashOf('person', `night ${k}`) : hashOf('kin', 'good night love'), last: n.last, hours: chatting ? 0 : 2, asleep: true });
    if (n.read) night.push(k * 15);
  }
  assert.equal(night[0], 120, 'the chat, from 00:00, is seen at the 01:00 check (within 2 h)');
  assert.deepEqual(night.slice(1, 4), [135, 150, 165], 'then every 15 min while it changes');
  const after = night.filter((m) => m > 165 + 15 * 2);
  assert.ok(after.length <= 2, `back to the light check once it is idle (${night.join(', ')})`);
  assert.equal(n.scene.mode, 'asleep');
});

test('cadence: Update status reads now and never steps the ladder nor moves the planned read; a change still resets it', () => {
  const A = hashOf('person', 'a');
  let s = step(emptyScene(), { t: T0, hash: A, last: null });
  s = step(s.scene, { t: T0 + 15 * MIN, hash: A, last: s.last });
  const planned = s.scene.nextReadAt;
  for (const m of [17, 21, 33]) {
    s = step(s.scene, { t: T0 + m * MIN, hash: A, last: s.last, manual: true });
    assert.equal(s.read, true);
    assert.equal(s.scene.idleSteps, 1);
    assert.equal(s.scene.nextReadAt, planned);
  }
  s = step(s.scene, { t: T0 + 40 * MIN, hash: hashOf('person', 'new'), last: s.last, manual: true });
  assert.equal(s.scene.idleSteps, 0);
  assert.equal(s.scene.nextReadAt, iso(T0 + 30 * MIN + 15 * MIN), 'from its quarter (00:40 belongs to 00:30)');
});

test('cadence: a missing or garbled last_msg counts as a change once, then steps the ladder; the known fingerprint is kept', () => {
  const A = hashOf('person', 'a');
  let s = step(emptyScene(), { t: T0, hash: A, last: null, hours: 0 });
  s = step(s.scene, { t: T0 + 15 * MIN, hash: A, last: s.last, hours: 3 });
  assert.equal(s.scene.idleSteps, 1);
  s = step(s.scene, { t: T0 + 45 * MIN, hash: null, last: s.last });
  assert.equal(s.scene.idleSteps, 0, 'the first unusable one: safe, read again soon');
  assert.equal(s.last, A, 'the last known chat is kept');
  assert.equal(s.same, false);
  const reads = [];
  for (let i = 4; i < 60; i += 1) { s = step(s.scene, { t: T0 + i * 15 * MIN, hash: null, last: s.last }); if (s.read) reads.push(i); }
  assert.deepEqual(reads.slice(0, 5), [4, 6, 10, 16, 22], 'never every 15 min forever: the ladder, up to 90 min');
  assert.ok(s.scene.driftRun > 0);
  s = step(s.scene, { t: T0 + 70 * 15 * MIN, hash: A, last: s.last, hours: 3 });
  assert.equal(s.same, true, 'compared with the last known chat');
});

test('cadence (MEDIUM-2): a drifting, flipping or half-garbled tail is not a live chat; an honest one is, every 15 min', () => {
  // One day, starts every 15 min, the person away (last message 5 h old): reads per day for each kind of Kin.
  const day = (tailAt, hours = () => 5) => {
    let s = { scene: emptyScene(), last: null };
    const at = [];
    for (let i = 0; i < 96; i += 1) {
      s = step(s.scene, { t: T0 + 7 * H + i * 15 * MIN, hash: tailAt(at.length), last: s.last, hours: hours(at.length) });
      if (s.read) at.push(i);
    }
    return at;
  };
  const still = day(() => hashOf('kin', 'see you later')).length;
  const drifting = day((n) => hashOf('kin', `a new tail ${n}`)).length;
  const flip = day((n) => hashOf('kin', n % 2 ? 'alpha one' : 'beta two')).length;
  const garbled = day((n) => (n % 2 ? null : hashOf('kin', 'see you later'))).length;
  const unknownHours = day((n) => hashOf('kin', `a new tail ${n}`), () => null).length;
  for (const [name, reads] of Object.entries({ drifting, flip, garbled, unknownHours })) {
    assert.ok(reads <= 2 * still + 2, `${name}: ${reads} reads vs ${still} for an unchanged chat`);
  }
  // A changed tail with the person's last message recent is a live chat: every start reads.
  const live = day((n) => hashOf('person', `message ${n}`), () => 0);
  assert.deepEqual(live.slice(0, LIVE_RUN_MAX), [...Array(LIVE_RUN_MAX).keys()], 'read at every start for 8 h');
  // ... for at most LIVE_RUN_MAX reads in a row: a Kin stuck on "just now" whose tail changes at every read backs off.
  assert.ok(live.length <= LIVE_RUN_MAX + 12, `stuck "just now" + drifting tail: ${live.length} reads a day`);
});

test('cadence: a failed read keeps the step and tries again at it; paused drops the plan and the next start reads', () => {
  const A = hashOf('person', 'a');
  let s = step(emptyScene(), { t: T0, hash: A, last: null });
  s = step(s.scene, { t: T0 + 15 * MIN, hash: null, last: s.last, answered: false });
  assert.equal(s.scene.idleSteps, 0);
  assert.equal(s.scene.lastReadAt, iso(T0), 'not a reading');
  assert.equal(s.scene.readsToday, 2, 'but its ask counts');
  s = step(s.scene, { t: T0 + 30 * MIN, hash: A, last: s.last, paused: true });
  assert.equal(s.read, false);
  assert.equal(s.scene.mode, 'paused');
  s = step(s.scene, { t: T0 + 45 * MIN, hash: A, last: s.last });
  assert.equal(s.read, true, 'unpaused: the next start reads');
});

test('cadence: deterministic whatever the starts\' jitter (up to a minute early or late)', () => {
  const run = (jitter) => {
    let s = { scene: emptyScene(), last: null };
    const reads = [];
    let x = 7;
    for (let i = 0; i < 200; i += 1) {
      x = (x * 1103515245 + 12345) % 2147483648;
      const t = T0 + i * 15 * MIN + (jitter ? Math.round((x / 2147483648) * 120 - 60) * 1000 : 0);
      const hash = hashOf('person', String(i < 20 || (i >= 90 && i < 100) ? i : 0));
      s = step(s.scene, { t, hash, last: s.last });
      if (s.read) reads.push(i);
    }
    return reads;
  };
  assert.deepEqual(run(true), run(false));
});

test('cadence: a damaged or future record heals (the next start reads); counts restart on a new day', () => {
  const now = at(T0 + 10 * H);
  const far = saneScene({ ...emptyScene(), lastReadAt: iso(T0 + 50 * H), nextReadAt: '2099-01-01T00:00:00Z', idleSteps: 9, readsToday: -3, mode: 'flying' }, now);
  assert.equal(far.lastReadAt, null);
  assert.equal(far.nextReadAt, null);
  assert.equal(far.idleSteps, 3);
  assert.equal(far.readsToday, 0);
  assert.equal(far.mode, 'idle');
  assert.equal(planRead(far, { now, tz: 'UTC', asleep: false, paused: false, manual: false }).read, true);
  const e = normalizeEntry({ engine: { scene: { nextReadAt: 'nope', idleSteps: 'x', mode: 3, readsToday: 1e9, readsDay: '2026-02-31' }, lastTurnHash: 'not-hex!' } });
  assert.deepEqual(e.engine.scene, {
    lastReadAt: null, nextReadAt: null, idleSteps: 0, mode: 'active', readsToday: 9999, readsDay: null,
    ring: [], driftRun: 0, contactRun: 0, liveRun: 0, badRun: 0, owed: [],
  });
  assert.equal(e.engine.lastTurnHash, null);
  assert.equal(normalizeEntry({ engine: {} }).engine.scene, null);
  const today = planRead({ ...emptyScene(), readsToday: 30, readsDay: '2026-02-28' }, { now, tz: 'UTC', asleep: false, paused: false, manual: false });
  assert.equal(today.scene.readsToday, 0);
  assert.equal(today.scene.readsDay, '2026-03-01');
  // LOW-6: a count dated after today (a damaged file, a clock that jumped) is dropped, so Reads today counts again.
  const future = saneScene({ ...emptyScene(), readsToday: 40, readsDay: '2099-01-01' }, now);
  assert.equal(future.readsDay, null);
  assert.equal(future.readsToday, 0);
  const counted = planRead(future, { now, tz: 'UTC', asleep: false, paused: false, manual: false });
  const r = afterRead(counted.scene, { now, hash: null, manual: false, answered: true, asks: 1 });
  assert.deepEqual([r.scene.readsDay, r.scene.readsToday], ['2026-03-01', 1]);
  assert.equal(saneScene({ ...emptyScene(), readsToday: 5, readsDay: '2026-03-01' }, now).readsToday, 5, 'today\'s count stays');
});

test('cadence (MEDIUM-3): no usable answer steps the ladder (the correction only twice in a row); Kindroid or time failures keep the step', () => {
  let s = step(emptyScene(), { t: T0, hash: hashOf('person', 'a'), last: null, hours: 0 });
  const reads = [];
  for (let i = 1; i < 96; i += 1) {
    s = step(s.scene, { t: T0 + i * 15 * MIN, hash: null, last: s.last, answered: false, failure: 'answer' });
    if (s.read) reads.push(i);
  }
  assert.deepEqual(reads.slice(0, 5), [1, 3, 7, 13, 19], 'the ladder: 15, 30, 60, then 90 min');
  assert.ok(reads.length <= 20, `${reads.length} reads in a day`);
  assert.ok(s.scene.badRun >= CORRECTIONS_UNTIL, 'past it, no correction');
  s = step(s.scene, { t: T0 + 100 * 15 * MIN, hash: hashOf('person', 'b'), last: s.last, hours: 0 });
  assert.equal(s.scene.badRun, 0, 'a usable answer starts over');
  const k = step(s.scene, { t: T0 + 101 * 15 * MIN, hash: null, last: s.last, answered: false, failure: 'kindroid' });
  assert.equal(k.scene.idleSteps, 0, 'a Kindroid failure: the same step again');
  assert.equal(k.scene.badRun, 0);
});

// ------------------------------------------------------------ through the runs

test('runs: the order is advance → ask → notes → one save; a start with no read due asks nothing', async () => {
  const { fake, run } = await tracked({ reply: () => answer({ last_from_person: 3, last_msg: { by: 'kin', tail: 'still here' } }) });
  fake.advance(60);
  await run(TICK);
  const kinds = fake.calls.map((c) => c[0]);
  const ask = kinds.indexOf('ask');
  const firstTell = kinds.indexOf('tell');
  assert.ok(ask >= 0 && firstTell > ask, `ask before the notes: ${kinds.join(' ')}`);
  assert.equal(kinds.filter((k) => k === 'put').length, 1, 'one save');
  assert.ok(kinds.lastIndexOf('put') > kinds.lastIndexOf('tell'), 'the save after the notes');
  assert.ok(fake.tells().length >= 1);
  // Same chat: the next read in 30 min; the start at +15 only moves the needs.
  fake.calls.length = 0;
  fake.advance(15);
  const before = fake.entry().engine.at;
  const r = await run(TICK);
  assert.deepEqual(r, { ok: true, message: 'Needs updated; no read was due.' });
  assert.deepEqual(fake.asks(), []);
  assert.notEqual(fake.entry().engine.at, before, 'the engine ran');
  assert.equal(fake.puts(), 1);
});

test('runs: paused by the person, no kin ask and no kin tell, Update status included; the needs still move; unpaused reads', async () => {
  const { fake, run } = await tracked();
  fake.settings({ scenePaused: true });
  const h0 = fake.entry().engine.values.hunger;
  for (let k = 0; k < 12; k += 1) { fake.advance(30); await run(TICK); }
  assert.deepEqual(await run(READ), { ok: true, message: 'Needs updated; reading the chat is paused.' });
  assert.deepEqual(fake.asks(), []);
  assert.deepEqual(fake.tells(), []);
  assert.ok(fake.entry().engine.values.hunger < h0, 'the needs went on');
  assert.equal(fake.entry().engine.scene.mode, 'paused');
  fake.settings({ scenePaused: false });
  fake.advance(15);
  await run(TICK);
  assert.deepEqual(fake.asks(), ['mood']);
  assert.ok(fake.tells().length >= 1, 'and the notes go after the read');
});

test('runs: paused while the read was under way: no note is told', async () => {
  let fake;
  const { fake: f, run } = await tracked({ reply: () => { fake.settings({ scenePaused: true }); return answer(); } });
  fake = f;
  fake.advance(120);
  await run(TICK);
  assert.deepEqual(fake.asks(), ['mood']);
  assert.deepEqual(fake.tells(), []);
});

test('runs: on a start with no read while the chat is idle, no [body] note goes (the next read comes first)', async () => {
  const { fake, run } = await tracked({ reply: () => answer({ last_msg: { by: 'kin', tail: 'see you later then' } }) });
  fake.advance(15); await run(TICK); // the same chat: idle, next read in 30 min
  fake.advance(30); await run(TICK); // read, same: next in 60
  assert.equal(fake.entry().engine.scene.mode, 'idle');
  // Make a band change due now: Hunger down to 26 (starving, not yet the urgent band for the hour that follows).
  const st = fake.status();
  st.kins.k1.engine.values.hunger = 26;
  st.kins.k1.needs.hunger.value = 26;
  fake.files.set('status.json', JSON.stringify(st));
  fake.calls.length = 0;
  fake.advance(15);
  await run(TICK);
  assert.deepEqual(fake.asks(), []);
  assert.equal(fake.tells().filter((t) => t[2].key === 'body').length, 0, 'held until the scene is read');
  fake.advance(15); await run(TICK);
  fake.advance(15); await run(TICK);
  assert.deepEqual(fake.asks(), [], 'still no read, still no note');
  assert.equal(fake.tells().filter((t) => t[2].key === 'body').length, 0);
  fake.advance(15); await run(TICK);
  const kinds = fake.calls.map((c) => c[0]);
  assert.deepEqual(fake.asks(), ['mood'], 'the read is due 60 min after the last');
  const body = fake.tells().filter((t) => t[2].key === 'body');
  assert.equal(body.length, 1);
  assert.match(body[0][1], /Hunger/);
  assert.ok(kinds.indexOf('ask') < kinds.indexOf('tell'));
});

test('runs (MEDIUM-4): on unread idle starts an urgent fact goes at once and a still-true note is renewed; a milder new one waits', async () => {
  const { fake, run } = await tracked({ reply: () => answer({ last_from_person: 3, last_msg: { by: 'kin', tail: 'see you later then' } }) });
  fake.advance(15); await run(TICK); // the same chat: idle, next read in 30 min
  fake.advance(30); await run(TICK); // read, same: next in 60
  assert.equal(fake.entry().engine.scene.mode, 'idle');
  const set = (id, v) => {
    const st = fake.status();
    st.kins.k1.engine.values[id] = v;
    st.kins.k1.needs[id].value = v;
    fake.files.set('status.json', JSON.stringify(st));
  };
  // Bladder at 5: "At the limit", the strongest fact. Told at the next start, with no read.
  set('bladder', 5);
  fake.calls.length = 0;
  fake.advance(15);
  await run(TICK);
  assert.deepEqual(fake.asks(), [], 'no read was due');
  const urgent = fake.tells().filter((t) => t[2].key === 'body');
  assert.equal(urgent.length, 1, 'the emergency goes without waiting for the read');
  assert.match(urgent[0][1], /bladder: at the limit/i);
  // A still-true note about to lapse (told 3 h ago, nothing changed): renewed on an unread start too.
  const st = fake.status();
  st.kins.k1.engine.bodyNote = { ...st.kins.k1.engine.bodyNote, at: new Date(fake.clock().getTime() - 3 * H).toISOString() };
  st.kins.k1.engine.scene.nextReadAt = new Date(fake.clock().getTime() + 60 * MIN).toISOString();
  fake.files.set('status.json', JSON.stringify(st));
  fake.calls.length = 0;
  fake.advance(15);
  await run(TICK);
  assert.deepEqual(fake.asks(), []);
  const renewed = fake.tells().filter((t) => t[2].key === 'body');
  assert.equal(renewed.length, 1, 'renewed: a live fact does not lapse between reads');
  // Time made Hunger and Thirst mildly worse meanwhile: those new facts wait for the read; the renewal carries the
  // live facts as they are now (re-review NEW-3: never a stale copy).
  assert.match(renewed[0][1], /bladder: at the limit/i);
  assert.doesNotMatch(renewed[0][1], /hunger|thirst/i);
  assert.notEqual(renewed[0][1], urgent[0][1], 'the current text, not the old one');
  // A milder new fact (Hunger 30: "Hungry") waits for the read.
  set('hunger', 30);
  fake.calls.length = 0;
  fake.advance(15);
  await run(TICK);
  assert.deepEqual(fake.asks(), []);
  assert.equal(fake.tells().filter((t) => t[2].key === 'body').length, 0, 'held until the scene is read');
});

test('runs (re-review NEW-3): on unread idle starts what time alone does goes (tipsy wears off), never a stale re-send', async () => {
  const { fake, run } = await tracked({ reply: () => answer({ last_from_person: 3, last_msg: { by: 'kin', tail: 'see you later then' } }) });
  fake.advance(15); await run(TICK);
  fake.advance(30); await run(TICK); // read, same: idle, next in 60
  // A little tipsy, told at the last read; the units now gone, the note about to lapse.
  const st = fake.status();
  const k = st.kins.k1;
  k.engine.alcoholUnits = 0;
  k.engine.alcoholTold = 'Tipsy';
  k.engine.bodyNote = { text: '[body, 9:00 AM] Alcohol: a little tipsy', at: new Date(fake.clock().getTime() - 2.6 * H).toISOString() };
  k.engine.scene.nextReadAt = new Date(fake.clock().getTime() + 60 * MIN).toISOString();
  fake.files.set('status.json', JSON.stringify(st));
  fake.calls.length = 0;
  fake.advance(15);
  await run(TICK);
  assert.deepEqual(fake.asks(), [], 'no read was due');
  const body = fake.tells().filter((t) => t[2].key === 'body');
  assert.equal(body.length, 1, 'the change time made goes now');
  assert.doesNotMatch(body[0][1], /tipsy/i, 'not the stale fact');
  assert.notEqual(fake.entry().engine.alcoholTold, 'Tipsy');
});

test('runs (MEDIUM-5): a body note that found no time after the read goes at the next start, even one with no read', async () => {
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    const { fake, run, lines } = await tracked({ reply: () => answer({ last_from_person: 3, last_msg: { by: 'kin', tail: 'see you later then' } }) });
    fake.advance(15); await run(TICK);
    const st = fake.status();
    st.kins.k1.engine.values.hunger = 20;
    st.kins.k1.needs.hunger.value = 20;
    st.kins.k1.engine.scene.nextReadAt = null; // read at once
    fake.files.set('status.json', JSON.stringify(st));
    const slow = { ...fake.kin, async ask(prompt, opts) { clock += opts.timeoutMs + 20000; return fake.kin.ask(prompt, opts); } };
    fake.calls.length = 0;
    fake.advance(15);
    assert.equal((await run(TICK, { kin: slow })).ok, true);
    assert.deepEqual(fake.asks(), ['mood']);
    assert.equal(fake.tells().filter((t) => t[2].key === 'body').length, 0);
    assert.ok(lines.includes('no time left to tell the body note: at the next check'));
    assert.deepEqual(fake.entry().engine.scene.owed, ['body']);
    assert.equal(fake.entry().engine.scene.mode, 'idle');
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    assert.deepEqual(fake.asks(), [], 'no read due');
    assert.equal(fake.tells().filter((t) => t[2].key === 'body').length, 1, 'the owed note goes now');
    assert.deepEqual(fake.entry().engine.scene.owed, []);
  } finally {
    Date.now = realNow;
  }
});

test('runs (LOW-8): while the Kin sleeps a light check every 2 h (about 4 a night); the first start after waking reads', async () => {
  // 09:10 in São Paulo: awake. 23:00 to 07:00: asleep (the profile's defaults). Nobody chatting.
  const { fake, run } = await tracked({ reply: () => answer({ last_from_person: 'none', last_msg: { by: 'kin', tail: 'good night' } }) });
  const asleepReads = [];
  let asleepTicks = 0;
  let woke = false;
  let wasAsleep = false;
  for (let k = 0; k < 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    const asleep = fake.entry().engine.asleep;
    if (asleep) { asleepTicks += 1; if (fake.asks().length) asleepReads.push(fake.clock().getTime()); }
    if (!asleep && wasAsleep && !woke) { woke = true; assert.equal(fake.asks().length, 1, 'the first start awake reads'); }
    wasAsleep = asleep;
  }
  assert.ok(asleepTicks >= 30);
  assert.ok(asleepReads.length >= 3 && asleepReads.length <= 5, `${asleepReads.length} light checks in ${asleepTicks / 4} h asleep`);
  for (let i = 1; i < asleepReads.length; i += 1) assert.equal(asleepReads[i] - asleepReads[i - 1], 2 * H, 'every 2 h');
  assert.equal(woke, true);
});

test('runs (LOW-8): a chat at night is seen within 2 h and read every 15 min while it lasts; the bond never cools', async () => {
  // The person writes from 01:00 to 02:00 (São Paulo), every 10 min, the Kin answering 2 min later.
  const startMs = Date.parse('2026-11-29T12:00:00Z');
  const msgs = [];
  for (let d = 0; d <= 4; d += 1) for (let m = 0; m < 60; m += 10) {
    const from = startMs + d * 24 * H + 16 * H; // 01:00 the next night
    msgs.push({ at: from + m * MIN, by: 'person' }, { at: from + (m + 2) * MIN, by: 'kin' });
  }
  const reply = (now) => {
    const seen = msgs.filter((m) => m.at <= now);
    const newest = seen[seen.length - 1];
    const person = seen.filter((m) => m.by === 'person').pop();
    const h = person ? (now - person.at) / H : 99;
    return answer({ last_from_person: h >= 48 ? 'none' : Math.round(h * 2) / 2, last_msg: newest ? { by: newest.by, tail: `message sent at ${newest.at}` } : { by: 'kin', tail: 'hello' } });
  };
  const { fake, run } = await tracked({ reply, now: iso(startMs), profile: { relationshipType: 'partner' } });
  const seen = [];
  for (let k = 1; k <= 4 * 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    const now = fake.clock().getTime();
    const e = fake.entry();
    const into = (now - startMs - 16 * H) % (24 * H); // minutes into the night's chat
    if (fake.asks().length && into >= 0 && into < 2 * H && !seen.some((x) => now - x < 3 * H)) seen.push(now);
    if (into >= 0 && into <= 2 * H && seen.length && now - seen[seen.length - 1] < 2 * H) assert.equal(e.engine.asleep, true, 'still asleep: 4a does not wake the Kin');
    assert.equal(e.engine.relationships.targets.user.affection, 82, 'never cools');
  }
  assert.ok(seen.length >= 3);
  for (const t of seen) assert.ok((t - startMs - 16 * H) % (24 * H) <= 2 * H, 'seen within 2 h of its start');
});

test('runs: a slow read keeps time for the notes after it; one that finds no time is left for the next start, never half-saved', async () => {
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    // Two notes due after the read: body (Hunger down to 20) and cycle (its record cleared).
    const { fake, run, lines } = await tracked({ profile: { cycle: true, lastPeriod: '2026-11-28' } });
    const due = () => {
      const st = fake.status();
      st.kins.k1.engine.values.hunger = 20;
      st.kins.k1.needs.hunger.value = 20;
      st.kins.k1.engine.cycleNote = null;
      fake.files.set('status.json', JSON.stringify(st));
    };
    // The slowest ask: its whole timeout, and every tell its whole timeout too. The reserve holds both notes.
    due();
    fake.advance(60);
    let given = null;
    const slow = (over) => ({
      ...fake.kin,
      async ask(prompt, opts) { given = opts.timeoutMs; clock += opts.timeoutMs + over; return fake.kin.ask(prompt, opts); },
      async tell(text, opts) { clock += opts.timeoutMs; return fake.kin.tell(text, opts); },
    });
    let started = clock;
    assert.equal((await run(TICK, { kin: slow(0) })).ok, true);
    assert.equal(given, 100000 - 10000 - 3 * 15000, 'the ask leaves the save\'s reserve, two tells and the relationships note');
    assert.deepEqual(fake.tells().map((t) => t[2].key), ['body', 'cycle']);
    assert.ok(clock - started <= 100000);
    // Kindroid overran the ask by 25 s: the body note still goes; the cycle note finds no time, is not recorded,
    // and goes at the next start. The save happens either way.
    due();
    const st = fake.status();
    st.kins.k1.engine.scene.nextReadAt = null; // read at once
    fake.files.set('status.json', JSON.stringify(st));
    fake.calls.length = 0;
    lines.length = 0;
    fake.advance(15);
    started = clock;
    assert.equal((await run(TICK, { kin: slow(25000) })).ok, true);
    assert.deepEqual(fake.tells().map((t) => t[2].key), ['body']);
    assert.ok(lines.includes('no time left to tell the cycle note: at the next check'));
    assert.equal(fake.puts(), 1, 'saved');
    const e = fake.entry();
    assert.equal(e.engine.bodyNote.at, fake.clock().toISOString(), 'what was told is recorded');
    assert.equal(e.engine.cycleNote, null, 'what was not, is not');
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    assert.deepEqual(fake.tells().map((t) => t[2].key), ['cycle'], 'the next start tells only the rest');
  } finally {
    Date.now = realNow;
  }
});

test('runs: two runs at once still give way before telling anything (a scheduled start that lost the race tells nothing)', async () => {
  const { fake, run } = await tracked({ reply: () => { const s = fake.status(); s.kins.k1.rev += 1; fake.files.set('status.json', JSON.stringify(s)); return answer(); } });
  const st = fake.status();
  st.kins.k1.engine.values.hunger = 20;
  st.kins.k1.needs.hunger.value = 20;
  fake.files.set('status.json', JSON.stringify(st));
  fake.advance(60);
  assert.deepEqual(await run(TICK), { ok: true, message: 'Another update of this Kin was saved meanwhile.' });
  assert.deepEqual(fake.tells(), []);
  assert.equal(fake.puts(), 0);
});

test('runs: reads today are counted (each kin ask, the correction included) and shown on the screen', async () => {
  let n = 0;
  const { fake, run } = await tracked({ reply: () => { n += 1; return n === 2 ? '*smiles*' : answer({ last_msg: { by: 'person', tail: `msg ${n}` } }); } });
  const base = fake.entry().engine.scene.readsToday;
  fake.advance(15);
  await run(TICK); // a roleplay answer, then the correction: two asks
  assert.equal(fake.entry().engine.scene.readsToday, base + 2);
  assert.equal(normalizeEntry(fake.entry()).engine.scene.readsToday, base + 2, 'kept through the screen\'s reading of the file');
});

test('runs (MEDIUM-3): a Kin that never answers in JSON is not asked (and corrected) every 15 min', async () => {
  const { fake, run } = await tracked({ reply: () => '*smiles and stretches*' });
  const perRead = [];
  for (let k = 0; k < 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    if (fake.asks().length) perRead.push(fake.asks().length);
  }
  const asks = perRead.reduce((a, b) => a + b, 0);
  assert.ok(asks <= 24, `${asks} asks in a day (${perRead.length} reads)`);
  // The first activation's read was the first unusable one: one more read with the correction, then the ask alone.
  assert.equal(fake.entry().engine.scene.badRun, perRead.length + 1);
  assert.deepEqual(perRead.slice(0, CORRECTIONS_UNTIL - 1), Array(CORRECTIONS_UNTIL - 1).fill(2), 'the ask and its correction');
  assert.ok(perRead.slice(CORRECTIONS_UNTIL - 1).every((n) => n === 1), 'then the ask alone');
  assert.match(fake.entry().error, /couldn’t be read/);
});

// ------------------------------------------------------------ credits over a week

/**
 * A week of starts every 15 min with a Kin that tells the truth: the person chats `chatH` hours a day from 13:00
 * (São Paulo), writing every 10 min with the Kin answering 2 min later. Returns reads per day and where they fell.
 */
async function week({ chatH, days = 7 }) {
  const startMs = Date.parse('2026-11-29T12:00:00Z'); // 09:00 in São Paulo
  const msgs = [];
  for (let d = -1; d <= days; d += 1) {
    const from = startMs + d * 24 * H + 4 * H; // 13:00 local
    for (let m = 0; m < chatH * 60; m += 10) { msgs.push({ at: from + m * MIN, by: 'person' }); msgs.push({ at: from + (m + 2) * MIN, by: 'kin' }); }
  }
  const reply = (now) => {
    const seen = msgs.filter((m) => m.at <= now);
    const newest = seen[seen.length - 1];
    const person = seen.filter((m) => m.by === 'person').pop();
    const h = person ? (now - person.at) / H : 99;
    return answer({ last_from_person: h >= 48 ? 'none' : Math.round(h * 2) / 2, last_msg: newest ? { by: newest.by, tail: `message sent at ${newest.at}` } : { by: 'kin', tail: 'hello' } });
  };
  const { fake, run } = await tracked({ reply, now: iso(startMs), profile: { relationshipType: 'partner' } });
  const perDay = {};
  let asleepReads = 0;
  let chatTicks = 0;
  let chatReads = 0;
  const affection = [];
  for (let k = 1; k <= days * 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    const now = fake.clock().getTime();
    const e = fake.entry();
    const asks = fake.asks().length;
    const day = dayKey(new Date(now), 'America/Sao_Paulo');
    perDay[day] = (perDay[day] || 0) + asks;
    if (e.engine.asleep) asleepReads += asks;
    // Inside a chat, after its first 90 min of possible detection delay is over: every start reads.
    const local = (now - startMs) % (24 * H);
    if (local > 4 * H + 90 * MIN && local <= 4 * H + chatH * H) { chatTicks += 1; chatReads += asks ? 1 : 0; }
    affection.push(e.engine.relationships.targets.user.affection);
  }
  const full = Object.entries(perDay).slice(1, -1).map(([, n]) => n); // whole days only
  return { perDay, full, asleepReads, chatTicks, chatReads, affection, fake };
}

test('credits: a week with 1 h or 2 h of chat a day reads about 1/4 of 96 a day, a light check every 2 h asleep, every 15 min in the chat', async (t) => {
  for (const chatH of [1, 2]) {
    const w = await week({ chatH });
    const max = Math.max(...w.full);
    const mean = w.full.reduce((a, b) => a + b, 0) / w.full.length;
    assert.ok(max <= 26, `${chatH} h: about a quarter of 96 reads a day at most (${w.full.join(', ')})`);
    assert.ok(w.asleepReads / 7 <= 6, `${chatH} h: only the light checks while asleep (${w.asleepReads} in 7 nights)`);
    assert.equal(w.chatReads, w.chatTicks, `${chatH} h: every start reads during the chat (${w.chatReads}/${w.chatTicks})`);
    assert.ok(w.affection.every((a) => a === 82), `${chatH} h: the bond never cools with daily chats`);
    assert.ok(mean > 8, `${chatH} h: still reading (${mean})`);
    t.diagnostic(`${chatH} h of chat a day: reads per day ${w.full.join(', ')} (mean ${mean.toFixed(1)})`);
  }
});

test('credits: the person away for days, the Kin reads at most every 90 min awake and every 2 h asleep (about 15 a day)', async () => {
  const { fake, run } = await tracked({ reply: () => answer({ last_from_person: 'none', last_msg: { by: 'kin', tail: 'are you there' } }) });
  const perDay = {};
  let last = null;
  for (let k = 1; k <= 4 * 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    const day = dayKey(fake.clock(), 'America/Sao_Paulo');
    perDay[day] = (perDay[day] || 0) + fake.asks().length;
    if (fake.asks().length) {
      const now = fake.clock().getTime();
      if (last !== null) assert.ok(now - last <= 2 * H && now - last >= 30 * MIN, `reads ${(now - last) / MIN} min apart`);
      last = now;
    }
  }
  const full = Object.values(perDay).slice(1, -1);
  assert.ok(full.every((n) => n <= 16), full.join(', '));
});

// ------------------------------------------------------------ the 3d contact guarantees under the new cadence

const partner = normalizeProfile({ relationshipType: 'partner' });

/**
 * The contact clock driven by the cadence itself (planRead / afterRead), from T0 in UTC: the person's messages
 * `msgs` (ms, the Kin answering 2 min later), `answer(trueHours, i, t)` what the Kin says for last_from_person, `tail`
 * what it says for the newest message (default: the truth). Asleep 23:00–07:00. Saved and read back every start.
 */
function contactWeek({ days, msgs, answer: say = (h) => (h >= 48 ? 'none' : h), tail = null }) {
  let rel = ensureRelationships(null, partner, new Date(T0 - 72 * H), 'UTC');
  rel.targets.user.lastContactAt = iso(T0 - 2 * H);
  let scene = emptyScene();
  let last = null;
  let reads = 0;
  let cooled = 0;
  const readTimes = [];
  let maxNoise = 0;
  const quiet = [];
  const affection = [];
  for (let i = 1; i <= days * 96; i += 1) {
    const t = T0 + i * 15 * MIN;
    if (t % (24 * H) === 0) {
      const before = rel.targets.user.affection;
      rel = stepRelationshipsDay(rel, { profile: partner, day: dayKey(new Date(t), 'UTC'), atMs: t });
      if (rel.targets.user.affection < before) cooled += 1;
    }
    const hour = (t % (24 * H)) / H;
    const asleep = hour >= 23 || hour < 7;
    const plan = planRead(saneScene(scene, at(t)), { now: at(t), tz: 'UTC', asleep, paused: false, manual: false });
    scene = plan.scene;
    if (plan.read) {
      reads += 1;
      readTimes.push(t);
      const person = msgs.filter((m) => m <= t).pop();
      const kinReply = person !== undefined && person + 2 * MIN <= t ? person + 2 * MIN : null;
      const newest = kinReply !== null ? { by: 'kin', tail: `reply to ${person}` } : person !== undefined ? { by: 'person', tail: `message ${person}` } : { by: 'kin', tail: 'hello' };
      const hash = turnHashOf({ last_msg: tail ? tail(reads, newest) : newest });
      const h = person === undefined ? 99 : (t - person) / H;
      const said = readContact({ last_from_person: say(h, reads, t) }); // the Kin's answers in order
      const hours = said ? (said.none ? Infinity : said.hours) : null;
      const r = afterRead(scene, { now: at(t), hash, hours, last, manual: false, answered: true, asks: 1, asleep });
      scene = r.scene;
      last = r.lastTurnHash;
      const c = contactAt(said, at(t));
      rel = absorbContact(rel, c && { ...c, same: r.same }, { profile: partner, tz: 'UTC' });
      rel = normalizeRelationships(JSON.parse(JSON.stringify(rel)));
      maxNoise = Math.max(maxNoise, rel.targets.user.noise);
    }
    quiet.push(relationshipEntry(rel, partner, at(t), 'UTC').quietDays);
    affection.push(rel.targets.user.affection);
  }
  return { rel, reads, cooled, quiet, affection, readTimes, maxNoise };
}
const daily = (days, from = 19, hours = 1, gap = 10) => {
  const msgs = [];
  for (let d = 0; d < days; d += 1) for (let m = 0; m <= hours * 60; m += gap) msgs.push(T0 + d * 24 * H + from * H + m * MIN);
  return msgs;
};

test('3d under the cadence: an honest Kin with a daily chat never cools, never gets a note, stays trusted (14 days)', () => {
  for (const [from, hours] of [[19, 1], [12, 2], [21.5, 1]]) {
    const w = contactWeek({ days: 14, msgs: daily(14, from, hours) });
    assert.ok(w.affection.every((a) => a === 82), `${from}h for ${hours} h: no cooling`);
    assert.ok(w.quiet.every((q) => q === null), `${from}h: no note`);
    assert.equal(w.rel.targets.user.untrusted, false);
    // A quarter of 96, plus the four light checks of an 8 h night (LOW-8).
    assert.ok(w.reads / 14 <= 24 + 4, `${from}h: ${(w.reads / 14).toFixed(1)} reads a day`);
  }
});

test('3d under the cadence (R-1): a chat longer than the credit, then 1 h a day: no jam, no cooling; real silence cools on time', () => {
  for (const longH of [4, 6]) {
    const msgs = daily(1, 10, longH);
    for (let d = 1; d <= 6; d += 1) for (let m = 0; m <= 60; m += 10) msgs.push(T0 + d * 24 * H + 10 * H + m * MIN);
    const w = contactWeek({ days: 7, msgs });
    assert.ok(w.affection.every((a) => a === 82), `${longH} h: no cooling`);
    assert.ok(w.quiet.every((q) => q === null), `${longH} h: no note`);
    assert.ok(Math.abs(Date.parse(w.rel.targets.user.lastContactAt) - msgs[msgs.length - 1]) <= 0.5 * H, `${longH} h: caught up with the last message`);
  }
  // After the long chat, real silence: the note starts at the first read past the 36 h grace from the chat's end
  // (within the half-hour rounding); asleep, the reads are 2 h apart, so that can be a light check or the first read
  // after waking.
  const w = contactWeek({ days: 4, msgs: daily(1, 10, 6) });
  const first = w.quiet.findIndex((q) => q !== null);
  const firstT = T0 + (first + 1) * 15 * MIN;
  const end = T0 + 16 * H;
  assert.ok(firstT - end >= 35.5 * H, `not before the grace (${(firstT - end) / H} h)`);
  assert.ok(w.readTimes.includes(firstT), 'at a read');
  assert.deepEqual(w.readTimes.filter((t) => t > end + 36.5 * H && t < firstT), [], `the first read past the grace (${(firstT - end) / H} h)`);
  assert.ok(w.cooled >= 1);
});

test('3d under the cadence: cheap noise (and a Kin that garbles the tail every time) still cools ≥ honest − 2 days', () => {
  const rng = (seed) => { let x = seed; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; };
  const patterns = {
    'random 0–1 h': (r) => () => r(),
    'random 0–2 h': (r) => () => 2 * r(),
    'honest, then random 0–1 h': (r) => (h) => (h < 24 ? h : r()),
    '1, 1, 0, 0 repeating': () => (h, i) => [1, 1, 0, 0][i % 4],
    'alternating 1 / 0': () => (h, i) => (i % 2 ? 0 : 1),
  };
  const msgs = [T0 - 2 * H]; // the person left before T0
  for (const days of [10, 30]) {
    const honest = contactWeek({ days, msgs });
    assert.ok(honest.cooled >= days - 2, `honest cools (${honest.cooled} of ${days})`);
    for (const [name, make] of Object.entries(patterns)) {
      for (const seed of [1, 7, 42]) {
        const say = make(rng(seed));
        const plain = contactWeek({ days, msgs, answer: say });
        assert.ok(plain.cooled >= honest.cooled - 2, `${name}, seed ${seed}, ${days} d: ${plain.cooled} vs ${honest.cooled}`);
        // The worst: the tail garbled at every read, so the chat always looks changed (reads every 15 min).
        const g = rng(seed + 1);
        const garbled = contactWeek({ days, msgs, answer: say, tail: () => ({ by: 'person', tail: `word ${Math.floor(g() * 1e9)}` }) });
        assert.ok(garbled.cooled >= honest.cooled - 2, `${name} + garbled tail, seed ${seed}, ${days} d: ${garbled.cooled} vs ${honest.cooled}`);
        assert.ok(garbled.affection[garbled.affection.length - 1] < 82);
      }
    }
  }
});

test('3d under the cadence (HIGH-1): the fingerprint only refuses, and is distrusted when last_from_person keeps contradicting it', () => {
  const start = () => {
    const rel = ensureRelationships(null, partner, new Date(T0 - 72 * H), 'UTC');
    rel.targets.user.lastContactAt = iso(T0 - 30 * H);
    return rel;
  };
  const read = (rel, t, h, same) => absorbContact(rel, { ...contactAt(readContact({ last_from_person: h }), at(t)), same }, { profile: partner, tz: 'UTC' });
  // A first reading, then one stray "just now" on an unchanged chat: refused, no candidate.
  let rel = read(start(), T0, 30, false);
  rel = read(rel, T0 + 30 * MIN, 0, true);
  assert.equal(rel.targets.user.lastContactAt, iso(T0 - 30 * H), 'no message from one "just now" on an unchanged chat');
  assert.equal(rel.targets.user.pending, null);
  assert.equal(rel.targets.user.hashDoubt, 1);
  // The truth again: the doubt goes back down.
  rel = read(rel, T0 + 60 * MIN, 31, true);
  assert.equal(rel.targets.user.hashDoubt, 0);
  // A changed fingerprint confirms nothing by itself: one "just now" with it is only a candidate.
  const changed = read(read(start(), T0, 30, false), T0 + 30 * MIN, 0, false);
  assert.equal(changed.targets.user.lastContactAt, iso(T0 - 30 * H));
  assert.ok(changed.targets.user.pending, 'a candidate, not a message');
  // "Just now" twice, 15 min apart, while the fingerprint says nothing changed (a Kin whose tail never changes):
  // the fingerprint is doubted, not the contact; the readings are judged as in 0.8.0.
  let tail = read(start(), T0, 30, false);
  tail = read(tail, T0 + 15 * MIN, 0, true);
  tail = read(tail, T0 + 30 * MIN, 0, true);
  assert.equal(tail.targets.user.lastContactAt, iso(T0 + 30 * MIN), 'the chat is believed');
  // Read further apart (each "just now" newer than the last by more than the half hour), the doubt itself lifts it.
  let far = read(start(), T0, 30, false);
  far = read(far, T0 + 45 * MIN, 0, true);
  assert.equal(far.targets.user.lastContactAt, iso(T0 - 30 * H), 'the first conflict is refused');
  far = read(far, T0 + 90 * MIN, 0, true);
  assert.equal(far.targets.user.hashDoubt, 2);
  assert.equal(far.targets.user.lastContactAt, iso(T0 + 90 * MIN), 'the second is not: the fingerprint is doubted');
});

/** A week through the real program, the person chatting 1 h a day from `fromH` (São Paulo); the Kin's tail from `tail`. */
async function programWeek({ days = 7, chatDays = () => true, tail, fromH = 19 }) {
  const startMs = Date.parse('2026-11-29T12:00:00Z');
  const msgs = [];
  for (let d = -1; d <= days; d += 1) {
    if (!chatDays(d)) continue;
    const from = startMs + d * 24 * H + (fromH - 9 + (fromH < 9 ? 24 : 0)) * H; // fromH in São Paulo
    for (let m = 0; m <= 60; m += 10) msgs.push({ at: from + m * MIN, by: 'person' }, { at: from + (m + 2) * MIN, by: 'kin' });
  }
  let n = 0;
  const reply = (now) => {
    n += 1;
    const seen = msgs.filter((m) => m.at <= now);
    const newest = seen[seen.length - 1];
    const person = seen.filter((m) => m.by === 'person').pop();
    const h = person ? (now - person.at) / H : 99;
    const truth = newest ? { by: newest.by, tail: `message sent at ${newest.at}` } : { by: 'kin', tail: 'hello' };
    return answer({ last_from_person: h >= 48 ? 'none' : Math.round(h * 2) / 2, last_msg: tail(n, truth, now) });
  };
  const { fake, run } = await tracked({ reply, now: iso(startMs), profile: { relationshipType: 'partner' } });
  const affection = [];
  let reads = 0;
  for (let k = 1; k <= days * 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    reads += fake.asks().length;
    affection.push(fake.entry().engine.relationships.targets.user.affection);
  }
  return { affection, target: fake.entry().engine.relationships.targets.user, msgs, readsPerDay: reads / days };
}

test('runs (MEDIUM-2): a drifting, flipping or half-garbled tail reads at most about twice an honest Kin', async (t) => {
  let x = 3;
  const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const kinds = {
    honest: (n, truth) => truth,
    drifting: () => ({ by: 'kin', tail: `a new tail ${Math.floor(rnd() * 1e9)}` }),
    flip: (n) => ({ by: 'kin', tail: n % 2 ? 'alpha one' : 'beta two' }),
    'garbled every other': (n, truth) => (n % 2 ? truth : { by: 'nobody', tail: '' }),
  };
  const rate = {};
  for (const [name, tail] of Object.entries(kinds)) {
    const w = await programWeek({ days: 3, tail });
    rate[name] = w.readsPerDay;
    assert.ok(w.affection.every((a) => a === 82), `${name}: never cools`);
  }
  for (const name of ['drifting', 'flip', 'garbled every other']) assert.ok(rate[name] <= 2 * rate.honest, `${name}: ${rate[name]} vs ${rate.honest}`);
  t.diagnostic(`reads a day: ${Object.entries(rate).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
});

/**
 * The partner chats once, every 10 min from `from` to `to` (UTC), the Kin answering 2 min later, then silence; four
 * days through the real program. Returns the last contact and when the first [relationships] note went out.
 */
async function longChatThenSilence(from, to) {
  const startMs = Date.parse('2026-11-29T10:00:00Z');
  const msgs = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 10 * MIN) msgs.push({ at: t, by: 'person' }, { at: t + 2 * MIN, by: 'kin' });
  const last = msgs.filter((m) => m.by === 'person').pop().at;
  const reply = (now) => {
    const seen = msgs.filter((m) => m.at <= now);
    const newest = seen[seen.length - 1];
    const person = seen.filter((m) => m.by === 'person').pop();
    const h = person ? (now - person.at) / H : 99;
    return answer({ last_from_person: h >= 48 ? 'none' : Math.round(h * 2) / 2, last_msg: newest ? { by: newest.by, tail: `message sent at ${newest.at}` } : { by: 'kin', tail: 'hello' } });
  };
  const { fake, run } = await tracked({ reply, now: iso(startMs), profile: { relationshipType: 'partner' } });
  let note = null;
  for (let k = 0; k < 4 * 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    await run(TICK);
    if (note === null && fake.tells().some((c) => c[2].key === 'relationships')) note = fake.clock().getTime();
  }
  return { last, lastContactAt: Date.parse(fake.entry().engine.relationships.targets.user.lastContactAt), note };
}

test('runs (re-review NEW-1): a long chat, then silence: the contact catches up with the last message and the note waits the grace', async () => {
  // 09:15–19:05 in São Paulo (past the live reads' 8 h), and 09:00–22:00 (13 h, ending after the Kin fell asleep).
  for (const [from, to] of [['2026-11-29T12:15:00Z', '2026-11-29T22:05:00Z'], ['2026-11-29T12:00:00Z', '2026-11-30T01:00:00Z']]) {
    const w = await longChatThenSilence(from, to);
    assert.ok(Math.abs(w.lastContactAt - w.last) <= 0.5 * H, `${from}: the last contact is the last message (${(w.lastContactAt - w.last) / H} h off)`);
    assert.ok(w.note !== null, 'the note goes, after the silence');
    const after = (w.note - w.last) / H;
    assert.ok(after >= 35.5 && after <= 38.5, `${from}: the note at ${after.toFixed(1)} h, the 36 h grace from the last message`);
  }
});

test('runs (re-review NEW-2): the person away for days: the [relationships] note never lapses while the Kin sleeps', async () => {
  const quiet = Date.parse('2026-11-29T12:00:00Z');
  const { fake, run } = await tracked({
    profile: { relationshipType: 'partner' },
    reply: (now) => { const h = (now - quiet) / H; return answer({ last_from_person: h >= 48 ? 'none' : Math.round(h * 2) / 2, last_msg: { by: 'kin', tail: 'are you there' } }); },
  });
  let lapsed = 0;
  let asleepTicks = 0;
  let renewalsAsleep = 0;
  for (let k = 0; k < 5 * 96; k += 1) {
    fake.calls.length = 0;
    fake.advance(15);
    const before = fake.entry().engine.relationshipsNote;
    await run(TICK);
    const e = fake.entry();
    const note = e.engine.relationshipsNote;
    if (e.engine.asleep) {
      asleepTicks += 1;
      for (const c of fake.tells().filter((x) => x[2].key === 'relationships')) {
        if (!fake.asks().length) { renewalsAsleep += 1; assert.equal(c[1], before && before.key, 'no read: only the same note, renewed'); }
      }
    }
    if (note && fake.clock().getTime() - Date.parse(note.at) > 3 * H) lapsed += 1;
  }
  assert.ok(asleepTicks >= 3 * 32, 'three nights');
  assert.ok(renewalsAsleep >= 3, 'renewed between the light checks');
  assert.equal(lapsed, 0, 'never past its 3 h life');
});

test('runs (HIGH-1): a Kin whose tail never changes, with honest daily chats, never cools and its contact is tracked', async () => {
  const w = await programWeek({ tail: () => ({ by: 'kin', tail: 'always yours, my love' }) });
  assert.ok(w.affection.every((a) => a === 82), `never cools (min ${Math.min(...w.affection)})`);
  assert.ok(w.target.lastContactAt, 'contact tracked');
  const lastMsg = w.msgs.filter((m) => m.by === 'person' && m.at <= Date.parse('2026-11-29T12:00:00Z') + 7 * 24 * H).pop().at;
  assert.ok(Math.abs(Date.parse(w.target.lastContactAt) - lastMsg) <= H, 'caught up with the last chat');
});

test('runs (HIGH-1): a constant tail and a chat at night (reads 2 h apart, every one "newer"): the doubt lifts the refusal', async () => {
  const w = await programWeek({ fromH: 1, tail: () => ({ by: 'kin', tail: 'always yours, my love' }) });
  assert.ok(w.affection.every((a) => a === 82), `never cools (min ${Math.min(...w.affection)})`);
});

test('runs (HIGH-1): two honest days, then the tail stuck on one sentence: the daily chats still never cool', async () => {
  const startMs = Date.parse('2026-11-29T12:00:00Z');
  const w = await programWeek({ tail: (n, truth, now) => (now < startMs + 2 * 24 * H ? truth : { by: 'kin', tail: 'i will be right here' }) });
  assert.ok(w.affection.every((a) => a === 82), `never cools (min ${Math.min(...w.affection)})`);
});

test('3d under the cadence: an honest Kin off by ±0.5 h in 3 % of answers, read at the new spacing, stays trusted', () => {
  for (const seed of [1, 42]) {
    let x = seed;
    const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    const w = contactWeek({
      days: 30,
      msgs: daily(30, 19, 1),
      answer: (h) => {
        let v = h;
        if (rnd() < 0.03) v = Math.max(0, v + (rnd() < 0.5 ? -0.5 : 0.5));
        return v >= 48 ? 'none' : v;
      },
    });
    assert.ok(w.affection.every((a) => a === 82), `seed ${seed}: never cools`);
    assert.ok(w.maxNoise < NOISE_UNTRUST, `seed ${seed}: peak slip rate ${w.maxNoise}`);
    assert.ok(w.quiet.every((q) => q === null));
  }
});
