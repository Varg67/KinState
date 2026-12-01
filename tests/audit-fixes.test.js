import assert from 'node:assert/strict';
import test from 'node:test';
import { runProgram } from '../run/program.js';
import { parseHours } from '../src/core/bootstrap.js';
import { applySceneEvents, simulate } from '../src/core/engine.js';
import { normalizeEntry, normalizeProfile } from '../src/core/state.js';
import { advance, emptyEngine } from '../src/core/tracker.js';
import { Channel } from '../src/screen/channel.js';
import { createStore } from '../src/screen/store.js';
import { fakeKindroid, MOOD } from './support/fake-kindroid.js';

const profile = normalizeProfile({ sleepFrom: '00:00', sleepTo: '00:00' });
const tz = 'UTC';
const start = '2026-11-30T11:00:00.000Z';
const at = new Date(start);
const schedule = { trigger: 'schedule' };
const action = (op, kin = 'k1') => ({ trigger: 'action', action: 'update_status', input: { kin, op } });
const run = (fake, event = schedule, overrides = {}) => runProgram({
  event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1, ...overrides,
});
const restore = (entry) => normalizeEntry(JSON.parse(JSON.stringify(entry)));

function hungerStatus(timestamp) {
  return normalizeEntry({
    phase: 'tracking',
    engine: { ...emptyEngine(), at: timestamp, dayTrackedMin: 120, values: { hunger: 70 } },
  });
}

async function tracked(tellBody = false) {
  const fake = fakeKindroid({ now: start, settings: { tellBody, tz }, kins: [{ id: 'k1', name: 'A' }, { id: 'k2', name: 'B' }] });
  assert.equal((await run(fake, action('start'))).ok, true);
  assert.equal((await run(fake, action('track'))).ok, true);
  fake.calls.length = 0;
  return fake;
}

test('a clock rollback preserves the saved cursor through reload and does not reapply elapsed time', () => {
  const back = advance(hungerStatus(start), { profile, tz, now: new Date('2026-11-30T10:00:00Z') });
  assert.equal(back.engine.at, start);
  const recovered = advance(restore(back), { profile, tz, now: at });
  assert.equal(recovered.engine.values.hunger, 70);
  assert.equal(recovered.engine.dayTrackedMin, 120);
});

test('an implausibly future cursor resumes from the present without replaying time', () => {
  const future = hungerStatus('2026-12-05T11:00:00.000Z');
  const recovered = advance(future, { profile, tz, now: at });
  assert.equal(recovered.engine.at, start);
  assert.equal(recovered.engine.values.hunger, 70);
});

test('daily balance counts only elapsed time before the local day boundary', () => {
  for (const [zone, midnight] of [['UTC', '2026-12-01T00:00:00Z'], ['America/Sao_Paulo', '2026-12-01T03:00:00Z']]) {
    const boundary = Date.parse(midnight);
    const r = simulate({
      profile, tz: zone, values: { hunger: 70 },
      state: { ...emptyEngine(), day: '2026-11-30', dayTrackedMin: 1076, dailyIntake: 10 },
      from: new Date(boundary - 3 * 60000), to: new Date(boundary + 2 * 60000),
    });
    assert.deepEqual([r.state.day, r.state.dayTrackedMin, r.state.lastBalanceStep], ['2026-12-01', 2, null], zone);
  }
});

test('subminute updates survive persistence without rounding away or doubling the duration', () => {
  let state = emptyEngine();
  let values = { hunger: 70 };
  for (let i = 0; i < 120; i += 1) {
    const from = at.getTime() + i * 30000;
    const step = simulate({ profile, tz, values, state, from: new Date(from), to: new Date(from + 30000) });
    state = restore({ engine: step.state }).engine;
    values = step.values;
  }
  assert.equal(state.dayTrackedMin, 60);
  assert.ok(Math.abs(values.hunger - 60) <= 0.000061);
});

test('bootstrap rejects negative durations in text while retaining positive ranges', () => {
  for (const value of [-2, '-2', 'about -2 hours', '-30 min', '−2', '2 to -3']) assert.equal(parseHours(value), null, String(value));
  assert.equal(parseHours('2 - 3 hours'), 2.5);
  assert.equal(parseHours('30 min'), 0.5);
});

test('invalid drinks do not hydrate or waive the thirst cost of a dry meal', () => {
  const values = { hunger: 50, thirst: 60, bladder: 60 };
  const state = emptyEngine();
  const { applied } = applySceneEvents({ values, state, profile, at, events: [
    { kind: 'meal', portion: 'normal' },
    { kind: 'drink', type: 'invalid', amount: 'glass' },
    { kind: 'drink', type: 'regular', amount: 'invalid' },
  ] });
  assert.deepEqual(applied, ['meal']);
  assert.equal(values.thirst, 52);
  assert.equal(values.bladder, 60);
  assert.equal(state.lastDrinkAt, null);
});

test('an invalid duration leaves leisure credit and eligibility unchanged', () => {
  const values = { fun: 0 };
  const state = emptyEngine();
  const fun = { kind: 'fun', engagement: 'mild', duration: 'short' };
  const scene = (event, minutes) => applySceneEvents({
    values, state, profile, events: [event], at: new Date(at.getTime() + minutes * 60000),
  });
  scene(fun, 0);
  const ledger = { ...state.funSession };
  assert.deepEqual(scene({ ...fun, duration: 'unknown' }, 15).applied, []);
  assert.deepEqual(state.funSession, ledger);
  scene(fun, 30);
  assert.equal(values.fun, 10);
});

test('invalid or missing status on the pre-save reread leaves both Kin records intact', async () => {
  const fake = await tracked();
  assert.equal((await run(fake, action('start', 'k2'))).ok, true);
  assert.equal((await run(fake, action('track', 'k2'))).ok, true);
  const before = fake.files.get('status.json');
  fake.advance(15);
  for (const reply of [before.slice(0, 30), '{"kins":[]}', null]) {
    let reads = 0;
    const kin = { ...fake.kin, async get(path) {
      if (path === 'status.json' && ++reads === 2) return reply;
      return fake.kin.get(path);
    } };
    const result = await run(fake, schedule, { kin });
    assert.equal(result.ok, false);
    assert.match(result.message, /status.json is invalid or unexpectedly missing/);
    assert.equal(fake.files.get('status.json'), before);
  }
});

test('a manual mood response cannot overwrite a more recent saved body checkpoint', { timeout: 5000 }, async () => {
  const fake = await tracked();
  const asking = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const oldAt = new Date(at.getTime() + 15 * 60000);
  const newerAt = new Date(at.getTime() + 45 * 60000);
  const manual = run(fake, action('read'), {
    clock: () => oldAt,
    kin: { ...fake.kin, async ask() { asking.resolve(); await finish.promise; return MOOD; } },
  });
  let newest;
  try {
    await asking.promise;
    assert.equal((await run(fake, schedule, { clock: () => newerAt })).ok, true);
    newest = fake.files.get('status.json');
    assert.equal(fake.entry().engine.at, newerAt.toISOString());
  } finally { finish.resolve(); }
  assert.equal((await manual).ok, true);
  assert.equal(fake.files.get('status.json'), newest);
});

test('Phase 4a: one save per run, after the read and the notes; a failed save leaves the file as it was, never half-saved', async () => {
  const fake = await tracked();
  fake.settings({ tellBody: true });
  fake.advance(60);
  const before = fake.files.get('status.json');
  let puts = 0;
  const kin = { ...fake.kin, async put(path, body) {
    puts += 1;
    throw new Error('503 busy');
  } };
  assert.equal((await run(fake, schedule, { kin })).ok, false);
  assert.equal(puts, 1, 'a single save');
  assert.equal(fake.tells().length, 1);
  assert.equal(fake.files.get('status.json'), before, 'nothing half-saved: not the body, not the note record');
  // The next run starts again from the saved state: the same note goes once more, and this time it is kept.
  assert.equal((await run(fake)).ok, true);
  assert.equal(fake.tells().length, 2);
  assert.equal(fake.tells()[1][1], fake.tells()[0][1]);
  assert.ok(fake.entry().engine.bodyNote);
  assert.equal((await run(fake)).ok, true);
  assert.equal(fake.tells().length, 2, 'then not again');
});

test('the screen restores saved preferences after a rejected write and can update again', async () => {
  let receive;
  let posted = 0;
  const channel = new Channel({
    subscribe: (onMessage) => { receive = onMessage; },
    post: (message) => queueMicrotask(() => {
      if (message.kin === 'files.write') receive({ ...message, ok: false });
      if (message.kin === 'files.read') receive({ ...message, body: null });
      if (message.kin === 'action') { posted += 1; receive({ ...message, ok: true }); }
    }),
  });
  const store = createStore({
    channel, kins: [{ id: 'k1', name: 'A' }], onChange: () => {}, clock: () => at,
    announcer: { alertOnce: () => {}, announce: () => {}, forget: () => {} },
  });
  const previous = store.S.settings;
  assert.equal(await store.saveSettings({ theme: 'sage', tellBody: !previous.tellBody }), false);
  assert.deepEqual(store.S.settings, previous);
  await store.update('read');
  assert.equal(posted, 1);
  assert.equal(store.S.error, null);
});

test('a timed-out action does not let a late reply resolve the next invocation', { timeout: 1000 }, async () => {
  let receive;
  let posts = 0;
  const next = Promise.withResolvers();
  const channel = new Channel({
    timeouts: { action: 30 }, subscribe: (listener) => { receive = listener; },
    post: () => { if (++posts === 2) next.resolve(); },
  });
  const name = 'update_status';
  const read = () => channel.action(name, { kin: 'k1', op: 'read' });
  await assert.rejects(read(), /did not answer/);
  assert.match((await read()).summary, /previous update is still waiting/);
  assert.equal(posts, 1);
  receive({ kin: 'action', name, ok: false, summary: 'late first reply' });
  const second = read();
  await next.promise;
  receive({ kin: 'action', name, ok: true, summary: 'second reply' });
  assert.deepEqual(await second, { ok: true, summary: 'second reply' });
});
