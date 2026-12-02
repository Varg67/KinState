import test from 'node:test';
import assert from 'node:assert/strict';
import { runProgram } from '../run/program.js';
import { fakeKindroid, MOOD } from './support/fake-kindroid.js';
import { SCENES } from '../dev/scenes.js';

const START = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } };
const TRACK = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } };
const READ = { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } };
const TICK = { trigger: 'schedule' };
const run = (fake, event, extra = {}) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1, ...extra });

/** A Kin through the first activation and into tracking. */
async function tracked(options) {
  const fake = fakeKindroid(options);
  await run(fake, START);
  await run(fake, TRACK);
  fake.calls.length = 0;
  return fake;
}

test('Ask: the first JSON v2 question, an invalid key asked again alone, and all 10 answers for the screen', async () => {
  const fake = fakeKindroid();
  fake.answers.bootstrap = [fake.answers.bootstrap[0].replace('"desire":"low"', '"desire":"it depends"')];
  const r = await run(fake, START);
  assert.deepEqual(r, { ok: true, message: 'The lines asked again were read.' });
  assert.deepEqual(fake.asks(), ['bootstrap', 'again']);
  const again = fake.calls.filter((c) => c[0] === 'ask')[1][3];
  assert.match(again, /"desire": "none"\|"low"\|"moderate"\|"high"/);
  assert.doesNotMatch(again, /"full_meal"|"drink"/);
  const e = fake.entry();
  assert.equal(e.phase, 'bootstrap');
  assert.equal(e.name, 'Bianca');
  assert.deepEqual(e.bootstrap.answers.map((a) => [a.need, a.start]), [
    ['hunger', 60], ['thirst', 57], ['energy', 70], ['bladder', 67], ['hygiene', 31],
    ['fun', 62], ['social', 61], ['solitude', 72], ['mental', 85], ['desire', 65],
  ]);
  assert.equal(fake.tells().length, 0, 'nothing is told during the first activation');
});

test('a profile without libido is not asked about Desire, and has 9 needs without Desire', async () => {
  const fake = fakeKindroid({ profile: { libido: 'none' } });
  await run(fake, START);
  assert.doesNotMatch(fake.calls.find((c) => c[0] === 'ask')[3], /"desire"/);
  assert.equal(fake.entry().bootstrap.answers.some((a) => a.need === 'desire'), false);
  assert.equal(fake.entry().bootstrap.answers.length, 9);
  await run(fake, TRACK);
  assert.equal(fake.entry().needs.desire, undefined);
  assert.equal(Object.keys(fake.entry().needs).length, 9);
});

test('a roleplay answer gets one correction; two in a row leave the Kin as it was, with the problem for the screen', async () => {
  const fake = fakeKindroid();
  fake.answers.bootstrap = ['*Bianca laughs.* "Why so many questions?"', fake.answers.bootstrap[0]];
  assert.equal((await run(fake, START)).ok, true);
  assert.match(fake.calls.filter((c) => c[0] === 'ask')[1][3], /^\[DIRECTIVE — OUT OF CHARACTER\] Your previous reply to this directive could not be used/);
  const twice = fakeKindroid();
  twice.answers.bootstrap = ['*laughs*', '*laughs again*', 'never used'];
  const r = await run(twice, START);
  assert.deepEqual(r, { ok: false, message: 'Bianca’s answer couldn’t be read. Ask again.' });
  assert.equal(twice.files.has('status.json'), false, 'a new Kin stays new');
});

test('Start tracking: answers become the 10 needs, Kin gets factual [body] with suffix, told.text stays canonical', async () => {
  const fake = fakeKindroid({ profile: { cycle: true, lastPeriod: '2026-11-04' } });
  await run(fake, START);
  const r = await run(fake, TRACK);
  assert.deepEqual(r, { ok: true, message: 'Status updated.' });
  const e = fake.entry();
  assert.equal(e.phase, 'tracking');
  assert.equal(e.bootstrap, null);
  assert.deepEqual(Object.fromEntries(Object.entries(e.needs).map(([id, n]) => [id, n.value])), {
    hunger: 60, thirst: 57, energy: 70, bladder: 67, hygiene: 31,
    fun: 62, social: 61, solitude: 72, mental: 85, desire: 65,
  });
  assert.equal(e.needs.hunger.rate, 12, 'PMS: 10 × 1.2');
  assert.equal(e.needs.hunger.recent[0].what, 'Pasta with chicken · normal');
  assert.deepEqual(e.cycle, { phase: 'pms', day: 25, length: 28, late: 0, flow: null, cramps: 0, pregnancy: null, postpartumWeek: null });
  assert.equal(e.engine.cycleState.start, '2026-11-04', 'the evolving cycle is seeded from the profile, in status.json');
  assert.deepEqual(fake.tells().map((t) => [t[1], t[2].key, t[2].ttl]), [
    ['[body, 9:10 PM] Hygiene: needs a shower (last showered 26 h ago)', 'body', 3],
    ['[cycle] Period due in a few days.', 'cycle', 6],
  ]);
  assert.deepEqual(e.needs.hygiene.told, { text: 'Needs a shower', at: '2026-11-29T00:10:00.000Z' });
  assert.equal(e.needs.hygiene.updatesToday, 1);
  assert.equal(e.tellsToday, 2);
  assert.deepEqual(e.mood, { ...JSON.parse(MOOD), at: '2026-11-29T00:10:00.000Z' });
  for (const t of fake.tells()) assert.doesNotMatch(t[1], /irritated|sister|mood/i);
  assert.doesNotMatch(r.message, /irritated|sister/);
});

test('every 15 minutes: only the selected Kin, its needs moved on, and a note only when a band changes', async () => {
  const fake = await tracked();
  fake.advance(15);
  assert.deepEqual(await run(fake, TICK), { ok: true, message: 'Status updated.' });
  assert.deepEqual(fake.asks(), ['mood']);
  assert.equal(fake.tells().length, 0, 'no band changed in 15 minutes');
  assert.equal(fake.entry().needs.hunger.value, 58);
  fake.advance(45);
  await run(fake, TICK);
  assert.deepEqual(fake.tells().map((t) => t[1]), ['[body, 10:10 PM] Hygiene: feeling dirty (last showered 27 h ago) · You can act on this naturally in the scene or mention it if it fits.']);
  fake.settings({ kinId: null });
  fake.calls.length = 0;
  assert.deepEqual(await run(fake, TICK), { ok: true, message: 'No Kin is selected.' });
  assert.deepEqual(fake.calls.filter((c) => c[0] !== 'get'), [], 'nothing asked, nothing written');
});

test('a Kin not started yet costs nothing at the 15-minute start', async () => {
  const fake = fakeKindroid();
  assert.deepEqual(await run(fake, TICK), { ok: true, message: 'Waiting for the first activation.' });
  assert.deepEqual(fake.calls.map((c) => c[0]), ['get', 'get']);
});

test('with telling turned off, nothing is told and nothing is counted', async () => {
  const fake = fakeKindroid({ settings: { tellBody: false } });
  await run(fake, START);
  await run(fake, TRACK);
  assert.equal(fake.tells().length, 0);
  assert.equal(fake.entry().needs.hygiene.told, null);
  assert.equal(fake.entry().needs.hygiene.updatesToday, 0);
});

test('Kindroid busy: tried once more, the needs are kept, the problem is shown; maintenance is not tried again', async () => {
  const fake = await tracked();
  fake.answers.mood = [new Error('kin ask failed: 429 busy')];
  fake.advance(60);
  const r = await run(fake, TICK);
  assert.equal(r.ok, false);
  assert.match(r.message, /^Kindroid didn’t answer \(service busy\)/);
  assert.deepEqual(fake.asks(), ['mood', 'mood']);
  assert.equal(fake.entry().needs.hunger.value, 50, 'the needs were saved before asking');
  assert.match(fake.entry().error, /service busy/);
  assert.equal(fake.entry().mood.mood, 'irritated', 'the last mood stays');
  fake.answers.mood = [new Error('Kindroid is under scheduled maintenance. Authorization: Bearer CANARY')];
  fake.calls.length = 0;
  fake.advance(15); // a failed read is tried again at the next start (Phase 4a: not twice in the same quarter)
  const m = await run(fake, TICK);
  assert.deepEqual(fake.asks(), ['mood']);
  assert.doesNotMatch(JSON.stringify([m, fake.status()]), /CANARY|Bearer/);
  fake.answers.mood = [MOOD];
  await run(fake, READ);
  assert.equal(fake.entry().error, null, 'a good read clears the problem');
});

test('a Kin that was detached is never asked anything', async () => {
  const fake = await tracked();
  fake.kins.length = 0;
  assert.deepEqual(await run(fake, READ), { ok: false, message: 'This Kin is not attached to KinState any more.' });
  assert.deepEqual(fake.asks(), []);
});

test('files: an unreadable status.json is never written over; a failed save ends the run as failed', async () => {
  const fake = await tracked();
  fake.unreadable = 'status.json';
  const r = await run(fake, TICK);
  assert.deepEqual(r, { ok: false, message: "Could not read the app's files, so nothing was changed: service request failed." });
  assert.equal(fake.puts(), 0);
  fake.unreadable = null;
  fake.unwritable = 'status.json';
  fake.advance(15);
  assert.deepEqual(await run(fake, TICK), { ok: false, message: 'status.json could not be saved: service busy.' });
});

test('two runs at once: the person’s action wins, a 15-minute start gives way', async () => {
  const fake = await tracked();
  const bump = () => { const s = fake.status(); s.kins.k1.rev += 1; s.kins.k1.error = 'saved by the other run'; fake.files.set('status.json', JSON.stringify(s)); };
  fake.answers.mood = [() => { bump(); return MOOD; }];
  fake.advance(15);
  assert.deepEqual(await run(fake, TICK), { ok: true, message: 'Another update of this Kin was saved meanwhile.' });
  assert.equal(fake.entry().error, 'saved by the other run');
  fake.advance(15);
  assert.deepEqual(await run(fake, READ), { ok: true, message: 'Status updated.' });
  assert.equal(fake.entry().error, null);
});

test('a file written by hand or by the harness scenes (no engine record) is followed from the values it shows', async () => {
  const scene = SCENES.find((s) => s.id === 'rough-day').build(Date.parse('2026-11-29T00:10:00Z'), 'America/Sao_Paulo');
  const fake = fakeKindroid({ kins: [{ id: 'kin-bianca', name: 'Bianca' }], settings: scene.settings });
  fake.files.set('status.json', JSON.stringify(scene.status));
  const r = await run(fake, { trigger: 'action', action: 'update_status', input: { kin: 'kin-bianca', op: 'read' } });
  assert.equal(r.ok, true);
  const e = fake.entry('kin-bianca');
  assert.equal(e.needs.hunger.value, 34);
  assert.equal(e.engine.values.hunger, 34);
  assert.equal(Object.keys(e.needs).length, 10);
  assert.equal(e.away.items.length, 8, 'what the run does not write is kept');
  assert.equal(fake.entry('kin-theo').name, 'Theo', 'other Kins are left alone');
});

test('triggers and actions that are not KinState’s are refused without touching anything', async () => {
  const fake = fakeKindroid();
  assert.deepEqual(await run(fake, { trigger: 'webhook' }), { ok: false, message: 'Unsupported KinState trigger.' });
  assert.deepEqual(await run(fake, { trigger: 'action', action: 'other' }), { ok: false, message: 'Unsupported KinState action.' });
  assert.deepEqual(await run(fake, { trigger: 'action', action: 'update_status', input: {} }), { ok: false, message: 'No Kin was given.' });
  assert.deepEqual(await run(fake, TRACK), { ok: false, message: 'Ask the first question first.' });
  assert.equal(fake.puts(), 0);
});
