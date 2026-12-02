import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runProgram } from '../run/program.js';
import { buildScreen } from '../scripts/build-screen.mjs';
import { installFiles } from '../scripts/build-install.mjs';
import { normalizeSettings, normalizeScreenStatus, normalizeScreenEntry } from '../src/core/screenState.js';
import { createStore } from '../src/screen/store.js';
import { fakeKindroid, MOOD } from './support/fake-kindroid.js';

const START = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } };
const TRACK = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } };
const READ = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } };
const TICK = { trigger: 'schedule' };
const run = (fake, event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });

async function tracked(options = {}) {
  const fake = fakeKindroid({ now: '2026-11-29T13:10:00Z', ...options });
  await run(fake, START);
  await run(fake, TRACK);
  fake.calls.length = 0;
  return fake;
}

test('screenState split: screen/app.js omits backend engine code and stays comfortably within Kindroid budgets', () => {
  const app = buildScreen();
  assert.doesNotMatch(app, /__def\("src\/core\/state\.js"/);
  assert.doesNotMatch(app, /\bnormalizeEngineBody\b/);
  assert.ok(app.length < 115000, `screen/app.js must stay < 115000 chars (got ${app.length})`);

  const files = installFiles();
  assert.ok(files.includes('src/core/screenState.js'), 'installFiles tracks screenState.js');
  const root = new URL('..', import.meta.url);
  let total = 0;
  for (const f of files) {
    total += [...readFileSync(new URL(f, root), 'utf8')].length;
  }
  assert.ok(total < 600000, `App Library total must stay < 600000 chars (got ${total})`);

  const fromTop = normalizeScreenEntry({ phase: 'tracking', readsToday: 4, runState: 'pause', readDiag: { at: '2026-11-29T13:10:00.000Z', turnChanged: true, rawCount: 2, appliedCount: 1, droppedCount: 1, pendingCount: 0, reason: 'applied' } });
  assert.equal(fromTop.readsToday, 4);
  assert.equal(fromTop.runState, 'pause');
  assert.equal(fromTop.readDiag.appliedCount, 1);
  assert.equal(fromTop.engine, null);

  const legacyFallback = normalizeScreenStatus(JSON.stringify({
    kins: {
      k1: {
        phase: 'tracking',
        engine: {
          scene: { readsToday: 7 },
          sceneLog: { lastReadDiag: { at: '2026-11-29T14:00:00.000Z', turnChanged: false, rawCount: 0, appliedCount: 0, droppedCount: 0, pendingCount: 1, reason: 'same_turn' } },
        },
      },
    },
  }));
  assert.equal(legacyFallback.kins.k1.readsToday, 7);
  assert.equal(legacyFallback.kins.k1.readDiag.reason, 'same_turn');
  assert.equal(legacyFallback.kins.k1.engine, null);
});

test('normalizeSettings: runMode, dispatchIntervalMin clamping/snapping, and legacy scenePaused compatibility', () => {
  const def = normalizeSettings({});
  assert.equal(def.runMode, 'play');
  assert.equal(def.dispatchIntervalMin, 15);
  assert.equal(def.scenePaused, false);

  assert.equal(normalizeSettings({ dispatchIntervalMin: 5 }).dispatchIntervalMin, 15);
  assert.equal(normalizeSettings({ dispatchIntervalMin: 22 }).dispatchIntervalMin, 15);
  assert.equal(normalizeSettings({ dispatchIntervalMin: 23 }).dispatchIntervalMin, 30);
  assert.equal(normalizeSettings({ dispatchIntervalMin: 75 }).dispatchIntervalMin, 75);
  assert.equal(normalizeSettings({ dispatchIntervalMin: 300 }).dispatchIntervalMin, 120);
  assert.equal(normalizeSettings({ dispatchIntervalMin: 'bad' }).dispatchIntervalMin, 15);

  const legacy = normalizeSettings({ scenePaused: true });
  assert.equal(legacy.runMode, 'play', 'legacy scenePaused-only preserves chat-read-only pause');
  assert.equal(legacy.scenePaused, true);

  assert.equal(normalizeSettings({ runMode: 'pause', scenePaused: false }).scenePaused, true);
  assert.equal(normalizeSettings({ runMode: 'stop', scenePaused: false }).scenePaused, true);
});

test('runMode pause: revokes active notes once via --ttl 0, freezes clock, and resumes cleanly without replay or double charge', async () => {
  const fake = await tracked({ profile: { cycle: true, lastPeriod: '2026-11-04' } });
  const before = fake.entry();
  const hungerBefore = before.engine.values.hunger;
  const hygieneUpdatesBefore = before.needs.hygiene.updatesToday;
  assert.ok(before.engine.bodyNote, 'body note active before pause');
  assert.ok(before.engine.cycleNote, 'cycle note active before pause');

  // Seed active health/physical/relationships/away notes to confirm all are revoked cleanly once
  const st = fake.status();
  const toldIso = fake.clock().toISOString();
  st.kins.k1.health = { condition: 'cold', stage: 'peak', progress: 0.4, baseHours: 72, onsetAt: toldIso, day: 2, days: 3 };
  st.kins.k1.away = { from: '2026-11-29T10:00:00.000Z', to: toldIso, toldAt: toldIso, items: [{ at: toldIso, until: null, kind: 'meal', what: 'Had lunch', note: '', event: false }], alsoSent: [] };
  st.kins.k1.engine.healthNote = { key: 'cold:peak:2', at: toldIso };
  st.kins.k1.engine.physicalNote = { key: 'sore', at: toldIso };
  st.kins.k1.engine.relationshipsNote = { key: 'quiet:2', at: toldIso };
  fake.files.set('status.json', JSON.stringify(st));

  fake.settings({ runMode: 'pause', scenePaused: true });
  const p1 = await run(fake, TICK);
  assert.equal(p1.ok, true);
  assert.match(p1.message, /paused; active notes revoked/i);
  assert.deepEqual(fake.asks(), [], 'pause must not call kin ask');
  const revokedKeys = fake.tells().map((t) => [t[2].key, t[2].ttl, t[1]]);
  assert.deepEqual(revokedKeys, [
    ['body', 0, ''],
    ['health', 0, ''],
    ['cycle', 0, ''],
    ['physical', 0, ''],
    ['relationships', 0, ''],
    ['away', 0, ''],
  ]);
  const frozen = fake.entry();
  assert.equal(frozen.runState, 'pause');
  assert.equal(frozen.nextCheckAt, null);
  assert.ok(frozen.engine.pausedAt);
  assert.equal(frozen.engine.scene.mode, 'paused');
  assert.equal(frozen.needs.hygiene.told, null);

  // Subsequent ticks while paused over 6 hours perform 0 asks, 0 tells, 0 puts, and keep values frozen
  fake.calls.length = 0;
  for (let h = 0; h < 6; h += 1) {
    fake.advance(60);
    const pr = await run(fake, TICK);
    assert.deepEqual(pr, { ok: true, message: 'KinState is paused.' });
  }
  assert.deepEqual(fake.calls.filter((c) => c[0] !== 'get' && c[0] !== 'kins'), [], 'no ask, tell, or put while frozen');
  assert.equal(fake.entry().engine.values.hunger, hungerBefore, 'clock frozen: hunger did not decay over 6 paused hours');

  // Resume to play: must not replay 6 paused hours, and must re-tell active body note without double charging updatesToday
  fake.settings({ runMode: 'play', scenePaused: false });
  fake.answers.mood = [JSON.stringify({ ...JSON.parse(MOOD), last_from_person: 0.1, last_msg: { by: 'person', tail: 'welcome back to the scene' }, events: [] })];
  const r = await run(fake, TICK);
  assert.equal(r.ok, true);
  const resumed = fake.entry();
  assert.equal(resumed.runState, 'play');
  assert.equal(resumed.engine.pausedAt, null);
  assert.ok(Math.abs(resumed.engine.values.hunger - hungerBefore) < 0.01, `must not replay frozen decay (before ${hungerBefore}, after ${resumed.engine.values.hunger})`);
  assert.ok(fake.tells().some((t) => t[2].key === 'body' && t[2].ttl === 3 && t[1].includes('Hygiene')), 'pressing body note re-told on resume');
  assert.equal(resumed.needs.hygiene.updatesToday, hygieneUpdatesBefore, 're-telling same severity on resume must not double-charge updatesToday');

  // Normal decay resumes after unpausing
  fake.advance(60);
  await run(fake, TICK);
  assert.ok(fake.entry().engine.values.hunger < hungerBefore - 5, 'normal decay continues after resume');
});

test('runMode stop: revokes active notes, clears pending/activeMeal/owed/unsent away, and freezes', async () => {
  const fake = await tracked();
  const st = fake.status();
  const at = fake.clock().toISOString();
  st.kins.k1.away = { from: '2026-11-29T11:00:00.000Z', to: at, toldAt: null, items: [{ at, until: null, kind: 'meal', what: 'Had snack', note: '', event: false }], alsoSent: [] };
  st.kins.k1.engine.awaySince = at;
  st.kins.k1.engine.scene.owed = ['body'];
  st.kins.k1.engine.sceneLog = {
    ...(st.kins.k1.engine.sceneLog || { checkpoint: null, stamps: [], marks: [] }),
    pending: [{ id: 'meal:soup', kind: 'meal', label: 'soup', event: { kind: 'meal', name: 'soup' }, firstSeenAt: at, lastSeenAt: at, confirmAt: at }],
    activeMeal: { startedAt: at, lastAt: at, label: 'soup', appliedPortion: 'light', appliedPts: 1, food: 'soup' },
  };
  fake.files.set('status.json', JSON.stringify(st));

  fake.settings({ runMode: 'stop', scenePaused: true });
  const r1 = await run(fake, TICK);
  assert.equal(r1.ok, true);
  assert.match(r1.message, /stopped; active notes revoked/i);
  assert.deepEqual(fake.tells().map((t) => [t[2].key, t[2].ttl]), [['body', 0]]);
  const stopped = fake.entry();
  assert.equal(stopped.runState, 'stop');
  assert.equal(stopped.nextCheckAt, null);
  assert.equal(stopped.away, null);
  assert.equal(stopped.engine.awaySince, null);
  assert.deepEqual(stopped.engine.scene.owed, []);
  assert.deepEqual(stopped.engine.sceneLog.pending, []);
  assert.equal(stopped.engine.sceneLog.activeMeal, null);

  fake.calls.length = 0;
  fake.advance(60);
  const r2 = await run(fake, TICK);
  assert.deepEqual(r2, { ok: true, message: 'KinState is stopped.' });
  assert.deepEqual(fake.calls.filter((c) => c[0] !== 'get' && c[0] !== 'kins'), []);
});

test('dispatchIntervalMin software gate: skips off-interval ticks, allows 90s jitter, manual read bypasses, interval decrease works immediately', async () => {
  const kinManifest = JSON.parse(readFileSync(new URL('../kin.json', import.meta.url), 'utf8'));
  assert.equal(kinManifest.triggers[0].cron, '*/15 * * * *', 'kin.json cron stays fixed at 15 min');

  const fake = await tracked();
  fake.settings({ dispatchIntervalMin: 60 });
  const h0 = fake.entry().engine.values.hunger;

  // +15, +30, +45 must skip without asking/telling/putting
  for (const step of [15, 15, 15]) {
    fake.advance(step);
    const res = await run(fake, TICK);
    assert.deepEqual(res, { ok: true, message: 'Next check is not due yet.' });
  }
  assert.deepEqual(fake.asks(), []);
  assert.deepEqual(fake.tells(), []);
  assert.equal(fake.puts(), 0);

  // Manual action bypasses gate cleanly even inside 60 min interval, and advances needs
  const manual = await run(fake, READ);
  assert.equal(manual.ok, true);
  assert.equal(fake.asks().length, 1);
  assert.ok(fake.entry().engine.values.hunger < h0 - 5);

  // +59 min (within 90s cron jitter tolerance) MUST dispatch for interval 60 min
  fake.calls.length = 0;
  fake.advance(59);
  const dueJitter = await run(fake, TICK);
  assert.equal(dueJitter.ok, true);
  assert.notEqual(dueJitter.message, 'Next check is not due yet.');
  assert.equal(fake.asks().length, 1);

  // Set interval to 120 min, advance 30 min, then lower interval to 30 min: takes effect immediately
  fake.settings({ dispatchIntervalMin: 120 });
  fake.calls.length = 0;
  fake.advance(15);
  assert.deepEqual(await run(fake, TICK), { ok: true, message: 'Next check is not due yet.' });
  fake.settings({ dispatchIntervalMin: 30 });
  fake.advance(15); // 30 min total since lastDispatchAt
  const lowered = await run(fake, TICK);
  assert.equal(lowered.ok, true);
  assert.notEqual(lowered.message, 'Next check is not due yet.');
  assert.ok(fake.entry().nextCheckAt);
});

test('readsToday, readDiag, and runState are surfaced at top level of status.json for screenState', async () => {
  const fake = await tracked();
  fake.answers.mood = [JSON.stringify({
    ...JSON.parse(MOOD),
    last_from_person: 0.1,
    last_msg: { by: 'person', tail: 'eating pasta together now' },
    events: [{ kind: 'meal', name: 'pasta', status: 'done', portion: 'normal', profile: 'balanced', h: 0.1 }],
  })];
  fake.advance(15);
  await run(fake, TICK);
  const stText = fake.files.get('status.json');
  const screenStatus = normalizeScreenStatus(stText);
  const e = screenStatus.kins.k1;
  assert.equal(e.runState, 'play');
  assert.ok(e.readsToday >= 2);
  assert.ok(e.readDiag);
  assert.equal(e.readDiag.turnChanged, true);
  assert.equal(e.readDiag.appliedCount, 1);
  assert.equal(e.readDiag.reason, 'applied');
  assert.equal(e.engine, null);

  // Store reads status.json through screenState and persists Play/Pause/Stop + interval changes cleanly
  let statusBody = stText;
  let writtenSettings = null;
  let renders = 0;
  const store = createStore({
    channel: {
      read: async (p) => (p === 'status.json' ? statusBody : writtenSettings),
      write: async (_p, body) => { writtenSettings = body; },
      action: async () => ({ ok: true, summary: '' }),
    },
    kins: [{ id: 'k1', name: 'Bianca' }],
    clock: () => new Date('2026-11-29T13:30:00Z'),
    onChange: () => { renders += 1; },
    announcer: { announce() {}, alertOnce() {}, forget() {} },
  });
  await store.loadStatus();
  assert.equal(store.S.dragging, false);
  assert.equal(store.entryOf('k1').readsToday, e.readsToday);
  assert.equal(store.entryOf('k1').readDiag.reason, 'applied');
  await store.saveSettings({ runMode: 'pause', dispatchIntervalMin: 45 });
  const persisted = JSON.parse(writtenSettings);
  assert.equal(persisted.runMode, 'pause');
  assert.equal(persisted.scenePaused, true);
  assert.equal(persisted.dispatchIntervalMin, 45);
  assert.ok(renders >= 2);
});
