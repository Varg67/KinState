// Phase 4b, the independent review's fixes (M1–M4, L1–L6), each through the real runProgram: the time-first dedup
// (a renamed meal is the same meal; an empty name never matches by name), a night the scene says went on past the
// schedule, the replay following the health as it was, sessions with a length and a daily count, chained naps, the
// exhaustion wake at most once an hour, a manual read holding its body note, and fun without names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { fakeKindroid, BOOTSTRAP_JSON } from './support/fake-kindroid.js';
import { readEvent, applySceneRead, PER_DAY, SESSION_MAX_H } from '../src/core/events.js';
import { normalizeEntry, normalizeProfile } from '../src/core/state.js';

const H = 3600e3;
const MIN = 60000;
const READ = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } };
const START = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } };
const TRACK = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } };
const TICK = { trigger: 'schedule' };
const clone = (x) => JSON.parse(JSON.stringify(x));
const iso = (ms) => new Date(ms).toISOString();

let tailNo = 0;
function answer({ events, sleep, same = null, from = 0 } = {}) {
  tailNo += 1;
  return JSON.stringify({
    mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea',
    last_from_person: from, last_msg: { by: 'person', tail: same || `review message ${tailNo}` },
    ...(sleep ? { sleep_state: sleep } : {}), ...(events ? { events } : {}),
  });
}

async function tracked({ now = '2026-11-29T12:10:00Z', profile = {}, bootstrap } = {}) {
  const fake = fakeKindroid({ now, profile });
  if (bootstrap) fake.answers.bootstrap = [bootstrap];
  const kin = { next: answer({ same: 'the very first message here' }), lines: [] };
  fake.answers.mood = [() => (typeof kin.next === 'function' ? kin.next() : kin.next)];
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1, log: (l) => kin.lines.push(l) });
  await run(START);
  await run(TRACK);
  fake.calls.length = 0;
  const ticks = async (toIso, { read = false } = {}) => {
    for (let t = fake.clock().getTime() + 15 * MIN; t <= Date.parse(toIso); t += 15 * MIN) { fake.at(iso(t)); await run(read ? READ : TICK); }
  };
  return { fake, run, kin, ticks, engine: () => fake.entry().engine, values: () => fake.entry().engine.values };
}
const withBootstrap = (patch) => JSON.stringify({ ...JSON.parse(BOOTSTRAP_JSON), ...patch });

// ------------------------------------------------------------ M1, M2: time first, then names

test('M1: "pasta", then "spaghetti" 30 min later, then "a bowl of noodles" 1 h later is one meal', async () => {
  const k = await tracked();
  const intake = k.engine().dailyIntake;
  k.fake.at('2026-11-29T13:00:00Z');
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'pasta', portion: 'normal', h: 0 }] });
  await k.run(READ);
  k.fake.at('2026-11-29T13:30:00Z');
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'spaghetti', portion: 'normal', h: 0.5 }] });
  await k.run(READ);
  k.fake.at('2026-11-29T14:00:00Z');
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'a bowl of noodles', portion: 'normal', h: 1 }] });
  await k.run(READ);
  assert.equal(k.engine().dailyIntake, intake + 3);
});

test('M2: the first activation\'s nameless full meal does not swallow a real "beef stew" 1 h 45 later', async () => {
  // The full meal 30 min before tracking (12:10Z), a snack before it; reading paused until 13:25Z.
  const k = await tracked({ bootstrap: withBootstrap({ full_meal: { h: 0.5, portion: 'normal' }, food: { name: 'apple', h: 4, portion: 'snack', profile: 'balanced' } }) });
  const stamp = k.engine().sceneLog.stamps.find((s) => s.k === 'meal' && s.l === '');
  assert.equal(stamp.t, '2026-11-29T11:40:00.000Z');
  k.fake.settings({ scenePaused: true });
  await k.ticks('2026-11-29T13:15:00Z');
  k.fake.settings({ scenePaused: false });
  k.fake.at('2026-11-29T13:25:00Z');
  const intake = k.engine().dailyIntake;
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'beef stew', portion: 'normal', h: 0 }] });
  await k.run(READ);
  assert.equal(k.engine().dailyIntake, intake + 3, 'applied');
  assert.equal(k.engine().lastFood, 'beef stew');
});

test('M2: "chicken salad" then "chicken soup" 2.5 h later are two meals (a shared word is not enough that far apart)', async () => {
  const k = await tracked();
  const intake = k.engine().dailyIntake;
  k.fake.at('2026-11-29T13:00:00Z');
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'chicken salad', portion: 'light', h: 0 }] });
  await k.run(READ);
  k.kin.next = answer({ same: 'nothing new in the chat' });
  await k.ticks('2026-11-29T15:15:00Z');
  k.fake.at('2026-11-29T15:30:00Z');
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'chicken soup', portion: 'light', h: 0 }] });
  await k.run(READ);
  assert.equal(k.engine().dailyIntake, intake + 4, 'two light meals');
  // And within 90 min, a shared word is the same meal; past 1 h without one, two meals.
  k.fake.at('2026-11-29T16:45:00Z');
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'soup', portion: 'light', h: 0 }] });
  await k.run(READ);
  assert.equal(k.engine().dailyIntake, intake + 4, '"soup" 75 min after "chicken soup": the same');
});

// ------------------------------------------------------------ M3: a night past the schedule

test('M3: the schedule woke the Kin at 07:00, the scene says it slept 9 h until 09:00: the night goes on to 09:00', async () => {
  const run = async (events) => {
    const k = await tracked();
    k.kin.next = answer({ same: 'goodnight sleep well dear', from: 20 });
    await k.ticks('2026-11-30T12:15:00Z'); // to 09:15 local, the chat unchanged since last evening
    k.fake.at('2026-11-30T12:30:00Z');
    k.kin.next = answer({ events, sleep: 'awake', from: 3 });
    await k.run(READ);
    return k;
  };
  const control = await run([]);
  const late = await run([{ kind: 'sleep', h: 0.5, slept_h: 9 }]);
  const e = late.engine();
  assert.equal(e.awakeSince, '2026-11-30T12:00:00.000Z', 'awake from 09:00');
  const c = control.engine();
  assert.ok(Math.abs(e.lastSleepHours - (c.lastSleepHours + 2)) < 0.1, `slept ${e.lastSleepHours} h, the control ${c.lastSleepHours} h until 07:00`);
  assert.ok(e.values.energy > control.engine().values.energy + 1, `energy ${e.values.energy} vs ${control.engine().values.energy}`);
  assert.equal(control.engine().awakeSince, '2026-11-30T10:00:00.000Z', 'the control woke at 07:00');
});

test('M3: asleep at the stated start, the schedule cannot wake the Kin before the stated end', () => {
  const now = new Date('2026-11-30T12:30:00Z'); // 09:30 local
  const profile = normalizeProfile({});
  const values = { hunger: 60, thirst: 60, energy: 60, bladder: 70, hygiene: 70, fun: 70, social: 70, solitude: 70, mental: 60, desire: 70 };
  const body = { asleep: true, sleepSource: 'schedule', sleepSince: '2026-11-30T02:00:00.000Z', sleepQuality: 1, sleepStartEnergy: 20 };
  const entry = normalizeEntry({ phase: 'tracking', needs: Object.fromEntries(Object.keys(values).map((id) => [id, { value: values[id] }])),
    engine: { at: now.toISOString(), values, day: '2026-11-30', asleep: false, awakeSince: '2026-11-30T10:00:00.000Z', lastSleepHours: 8,
      sceneLog: { checkpoint: { at: '2026-11-30T09:00:00.000Z', values, body, health: null }, stamps: [], marks: [] } } });
  const out = applySceneRead(entry, { read: { events: [readEvent({ kind: 'sleep', h: 0.5, slept_h: 9 })], sleepState: null }, same: false, live: false, now, profile, tz: 'America/Sao_Paulo', kinId: 'k1' });
  assert.equal(out.entry.engine.awakeSince, '2026-11-30T12:00:00.000Z');
  assert.equal(out.entry.engine.lastSleepHours, 10);
  assert.equal(out.entry.engine.sceneMainUntil, null);
});

// ------------------------------------------------------------ M4: the replay follows the health as it was

test('M4: a health change inside the window is replayed at its time: every need but the event\'s own matches the live runs', async () => {
  const bootstrap = withBootstrap({ health: 'headache' });
  // Pass 1: when does the headache change (stage or cure)?
  const probe = await tracked({ bootstrap });
  probe.fake.settings({ scenePaused: true });
  const key = (h) => (h ? `${h.condition}:${h.stage}` : 'healthy');
  const first = key(probe.fake.entry().health);
  let changedAt = null;
  for (let t = probe.fake.clock().getTime() + 15 * MIN; t < probe.fake.clock().getTime() + 72 * H; t += 15 * MIN) {
    probe.fake.at(iso(t));
    await probe.run(TICK);
    if (key(probe.fake.entry().health) !== first) { changedAt = t; break; }
  }
  assert.ok(changedAt, 'the headache moves on within 3 days');
  // Pass 2: the same Kin read 45 min before the change, then paused until an hour after it.
  const k = await tracked({ bootstrap });
  k.fake.settings({ scenePaused: true });
  await k.ticks(iso(changedAt - 60 * MIN));
  k.fake.settings({ scenePaused: false });
  k.fake.at(iso(changedAt - 45 * MIN));
  k.kin.next = answer({ events: [] });
  await k.run(READ);
  k.fake.settings({ scenePaused: true });
  await k.ticks(iso(changedAt + 60 * MIN));
  const live = clone(k.fake.entry());
  assert.notEqual(key(live.health), first);
  assert.ok(live.engine.sceneLog.marks.length >= 1, 'the change is recorded with its time');
  const out = applySceneRead(normalizeEntry(live), {
    read: { events: [readEvent({ kind: 'hygiene', action: 'wash_hands', h: 1.5 })], sleepState: null }, same: false, live: false,
    now: new Date(changedAt + 60 * MIN), profile: normalizeProfile({}), tz: 'America/Sao_Paulo', kinId: 'k1',
  });
  for (const id of Object.keys(live.engine.values)) {
    if (id === 'hygiene' || id === 'desire') continue; // the event's own, and Desire's hygiene brake
    assert.ok(Math.abs(out.entry.engine.values[id] - live.engine.values[id]) < 1e-4, `${id}: ${out.entry.engine.values[id]} vs ${live.engine.values[id]}`);
  }
  assert.deepEqual(out.entry.health, live.health, 'the health itself is the live one');
  assert.deepEqual(out.entry.engine.sceneLog.marks, [], 'the new checkpoint starts a new record');
});

// ------------------------------------------------------------ L2: sessions

test('L2: "social, text, short" at every read all day: a session lasts at most 3 h, and every application counts toward the day\'s cap', async () => {
  const k = await tracked();
  k.kin.next = () => answer({ events: [{ kind: 'social', mode: 'text', tone: 'casual', duration: 'short', h: 0 }] });
  let applied = 0;
  for (let i = 0; i < 96; i += 1) {
    k.fake.advance(15);
    k.kin.lines.length = 0;
    await k.run(TICK);
    const m = k.kin.lines.map((l) => /scene events: (\d+) applied/.exec(l)).find(Boolean);
    if (m) applied += Number(m[1]);
  }
  assert.ok(applied <= PER_DAY.social, `${applied} social applications in 24 h`);
  for (const s of k.engine().sceneLog.stamps.filter((x) => x.k === 'social')) {
    assert.ok(Date.parse(s.t) - Date.parse(s.s) <= SESSION_MAX_H * H, `a session from ${s.s} to ${s.t}`);
  }
});

// ------------------------------------------------------------ L3: naps

test('L3: "napping" at every read through the afternoon does not chain into back-to-back naps; asleep/napping is ignored while the person just wrote', async () => {
  const k = await tracked();
  k.fake.at('2026-11-29T15:00:00Z'); // 12:00 local
  k.kin.next = answer({ sleep: 'napping', from: 0 });
  await k.run(READ);
  assert.equal(k.engine().asleep, false, 'the person just wrote');
  k.kin.next = () => answer({ sleep: 'napping', from: 1 });
  let asleepMin = 0;
  for (let t = Date.parse('2026-11-29T15:15:00Z'); t <= Date.parse('2026-11-30T02:00:00Z'); t += 15 * MIN) {
    k.fake.at(iso(t));
    await k.run(TICK);
    if (k.engine().asleep) asleepMin += 15;
  }
  // 12:00 to 23:00 local: a nap of at most 1.5 h, then at least 2 h awake before the next.
  assert.ok(asleepMin <= 11 * 60 * 0.5, `${asleepMin} min asleep of 660`);
  const naps = k.fake.entry().needs.energy.recent.filter((r) => r.where === 'in the chat');
  for (const r of naps) {
    const m = /Slept (\d+) h(?: (\d+) min)?/.exec(r.what);
    const min = m ? Number(m[1]) * 60 + Number(m[2] || 0) : 0;
    assert.ok(min <= 95, r.what);
  }
});

// ------------------------------------------------------------ L4: the exhaustion wake

test('L4: a live chat wakes a collapse at most once an hour (the collapse/wake loop cannot spam notes)', async () => {
  const k = await tracked();
  const collapse = (wokeMinAgo) => {
    const st = k.fake.status();
    const e = st.kins.k1;
    const now = k.fake.clock().getTime();
    e.engine = { ...e.engine, asleep: true, sleepSource: 'exhaustion', sleepSince: iso(now - 10 * MIN), sleepQuality: 1, sleepStartEnergy: 1,
      values: { ...e.engine.values, energy: 2 }, exhaustionWokeAt: wokeMinAgo === null ? null : iso(now - wokeMinAgo * MIN) };
    k.fake.files.set('status.json', JSON.stringify(st));
  };
  k.fake.at('2026-11-29T20:00:00Z');
  collapse(30);
  k.kin.next = answer({ sleep: 'awake', from: 0 });
  await k.run(READ);
  assert.equal(k.engine().asleep, true, 'woken 30 min ago: not again');
  k.fake.advance(15);
  collapse(70);
  k.kin.next = answer({ sleep: 'awake', from: 0 });
  await k.run(READ);
  const e = k.engine();
  assert.equal(e.asleep, false, 'more than an hour: woken');
  assert.equal(e.exhaustionWokeAt, k.fake.clock().toISOString());
  assert.ok(e.values.energy < 5, 'Energy stays low');
});

// ------------------------------------------------------------ L5 / N2: a manual read and its body note

test('N2: an ordinary manual read after a burger tells the new body note at once (nothing owed)', async () => {
  const bootstrap = withBootstrap({ full_meal: { h: 9, portion: 'light' }, food: { name: 'toast', h: 9, portion: 'light', profile: 'balanced' } });
  const k = await tracked({ bootstrap });
  k.fake.advance(15);
  k.kin.next = answer({ events: [{ kind: 'meal', name: 'burger', portion: 'heavy', h: 0 }] });
  await k.run(READ);
  const body = k.fake.tells().filter((t) => t[2].key === 'body');
  assert.equal(body.length, 1);
  assert.doesNotMatch(body[0][1], /hung|starv/i);
  assert.deepEqual(k.engine().scene.owed, []);
});

test('L5: a manual read whose save merges over another run\'s tells no body note from its fed body; the next start tells it from the saved body', async () => {
  const bootstrap = withBootstrap({ full_meal: { h: 9, portion: 'light' }, food: { name: 'toast', h: 9, portion: 'light', profile: 'balanced' } });
  const k = await tracked({ bootstrap });
  k.fake.advance(15);
  await k.run(TICK); // the body at this cursor
  k.fake.advance(1);
  k.fake.calls.length = 0;
  // While this manual read asks, another save lands at the same cursor (only its revision moves).
  k.kin.next = () => {
    const st = k.fake.status();
    st.kins.k1.rev += 1;
    k.fake.files.set('status.json', JSON.stringify(st));
    return answer({ events: [{ kind: 'meal', name: 'burger', portion: 'heavy', h: 0 }] });
  };
  await k.run(READ);
  assert.equal(k.fake.tells().filter((t) => t[2].key === 'body').length, 0);
  assert.deepEqual(k.engine().scene.owed, ['body']);
  assert.ok(k.values().hunger < 50, 'the merge kept the saved body');
  k.fake.advance(14);
  k.kin.next = answer({ same: 'nothing new at all here' });
  await k.run(TICK);
  for (const t of k.fake.tells().filter((x) => x[2].key === 'body')) assert.match(t[1], /hung|starv/i, 'only ever from the saved (hungry) body');
  assert.deepEqual(k.engine().scene.owed, [], 'the owed note was taken up');
});

// ------------------------------------------------------------ N1, N3, N4

test('N1: the person writes, the Kin answers by curling up for a nap: its own newest message makes the nap believed (sleep_state and events alike)', async () => {
  for (const how of [{ sleep: 'napping' }, { events: [{ kind: 'nap', h: 0, slept_h: 0.25 }] }]) {
    const k = await tracked();
    k.fake.at('2026-11-29T16:35:00Z');
    k.kin.next = JSON.stringify({ mood: 'content', intensity: 3, about: 'myself', cause: 'sleepy', last_from_person: 0,
      last_msg: { by: 'kin', tail: 'curls up for a nap now' }, ...(how.sleep ? { sleep_state: how.sleep } : {}), ...(how.events ? { events: how.events } : {}) });
    await k.run(READ);
    assert.equal(k.engine().asleep, true, JSON.stringify(how));
    // The person's own newest message, just written: neither is believed.
    const p = await tracked();
    p.fake.at('2026-11-29T16:35:00Z');
    p.kin.next = JSON.stringify({ mood: 'content', intensity: 3, about: 'myself', cause: 'sleepy', last_from_person: 0,
      last_msg: { by: 'person', tail: 'go take a nap then' }, ...(how.sleep ? { sleep_state: how.sleep } : {}), ...(how.events ? { events: how.events } : {}) });
    await p.run(READ);
    assert.equal(p.engine().asleep, false, JSON.stringify(how));
  }
});

test('N3: a claimed 14 h sleep read hours after the schedule woke the Kin is a nap at most, not the whole window', async () => {
  const run = async (events) => {
    const k = await tracked();
    k.kin.next = answer({ same: 'goodnight sleep well dear', from: 20 });
    await k.ticks('2026-11-30T10:30:00Z');
    k.fake.at('2026-11-30T10:45:00Z'); // 07:45 local: a read, the chat unchanged
    await k.run(READ);
    k.fake.settings({ scenePaused: true });
    await k.ticks('2026-11-30T16:15:00Z');
    k.fake.settings({ scenePaused: false });
    k.fake.at('2026-11-30T16:30:00Z'); // 13:30 local
    k.kin.next = answer({ events, sleep: 'awake', from: 3 });
    await k.run(READ);
    return k.engine();
  };
  const control = await run([]);
  const claimed = await run([{ kind: 'sleep', h: 0.25, slept_h: 14 }]);
  // A 1.5 h nap gives ~20–23 points (vs ~70 / ~98–100 for the whole 5.5 h window).
  // Phase 2: away autonomy prevents Sunday bladder/hunger starvation, so control wakes healthier (~49.5 vs ~35).
  assert.ok(claimed.values.energy < control.values.energy + 25 && claimed.values.energy < 80, `energy ${claimed.values.energy} vs ${control.values.energy}`);
  assert.equal(claimed.lastSleepHours, control.lastSleepHours, 'the night is the one the schedule had');
  assert.equal(claimed.asleep, false);
});

test('N4: an ongoing daytime sleep the Kin keeps stating holds; the engine does not end it by itself; when the Kin stops saying so, it ends', async () => {
  const k = await tracked();
  k.fake.at('2026-11-29T18:00:00Z'); // 15:00 local
  k.kin.next = answer({ events: [{ kind: 'sleep', h: 0, slept_h: 0.5 }], sleep: 'asleep', from: 3, same: 'falls asleep on the couch' });
  await k.run(READ);
  assert.equal(k.engine().asleep, true);
  assert.equal(k.engine().sceneMainUntil, '2026-11-29T20:15:00.000Z');
  k.kin.next = answer({ same: 'falls asleep on the couch', sleep: 'asleep', from: 3 });
  await k.ticks('2026-11-29T23:00:00Z'); // to 20:00 local: the 2 h checks see the same chat, still asleep
  assert.equal(k.engine().asleep, true, 'held by each check');
  k.kin.next = answer({ same: 'falls asleep on the couch', from: 3 });
  await k.ticks('2026-11-30T01:30:00Z'); // the checks no longer say asleep: the hold ends ~2 h 15 after the last one
  assert.equal(k.engine().sceneMainUntil, null);
  assert.equal(k.engine().asleep, false, '22:30 local: awake again before the schedule\'s night');
});

// ------------------------------------------------------------ L6: fun has no name

test('L6: fun is labelled by engagement and length; its name is never stored, echoed or shown', async () => {
  const k = await tracked();
  k.fake.advance(15);
  k.kin.next = answer({ events: [{ kind: 'fun', name: 'my secret diary', engagement: 'loved', duration: 'long', h: 0 }] });
  await k.run(READ);
  assert.doesNotMatch(k.fake.files.get('status.json'), /secret|diary/);
  assert.equal(k.fake.entry().needs.fun.recent[0].what, 'Something fun · loved, long');
  const stamp = k.engine().sceneLog.stamps.find((s) => s.k === 'fun');
  assert.equal(stamp.l, 'loved long');
});
