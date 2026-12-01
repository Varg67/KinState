import test from 'node:test';
import assert from 'node:assert/strict';
import { fnv1a, mulberry32, dailyRng } from '../src/core/rng.js';
import {
  BASE_DAILY_P, IMMUNITY_CHANCE, IMMUNITY_DUR, LIFESTYLE, LIFESTYLE_CAP, ACTIVE_ROUTINE, ONSET_MIX, BASE_HOURS, IMMUNE_DAYS, RECOVERY,
  addDays, healthRolls, dailyHealth, infectionChance, lifestyleMult, advanceHealth, immuneUntilAfter, newIllness, recoverySpeed,
  lifestyleFlags, headacheTriggers, headacheChance, maybeAllergy,
} from '../src/core/health.js';
import { simulate, nextChanges, rateOf } from '../src/core/engine.js';
import { normalizeEntry, normalizeProfile } from '../src/core/state.js';
import { healthNote, healthText, HEALTH_KEY, HEALTH_TTL_HOURS, HEALTH_SYMPTOMS } from '../src/core/notes.js';
import { emptyEngine } from '../src/core/tracker.js';
import { stageOf, bandOf, factOf } from '../src/core/needs.js';
const NEEDS_FNS = { bandOf, factOf };
import { runProgram } from '../run/program.js';
import { fakeKindroid, BOOTSTRAP_JSON } from './support/fake-kindroid.js';

const UTC = 'UTC';
const H = 3600e3;
const profile = (p = {}) => normalizeProfile(p);

test('rng: FNV-1a and mulberry32 are the audit model\'s, and a day\'s draw never changes', () => {
  assert.equal(fnv1a(''), 0x811c9dc5);
  assert.equal(fnv1a('a'), 0xe40c292c);
  const a = mulberry32(42); const b = mulberry32(42);
  for (let i = 0; i < 5; i += 1) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
  assert.equal(dailyRng('k1', '2026-11-30', 'health')(), mulberry32(fnv1a('k1:2026-11-30:health'))());
  assert.deepEqual(healthRolls('k1', '2026-11-30'), healthRolls('k1', '2026-11-30'));
  assert.notDeepEqual(healthRolls('k1', '2026-11-30'), healthRolls('k1', '2026-12-01'));
});

test('health: the calibrated constants of the model', () => {
  assert.equal(BASE_DAILY_P, 0.016);
  assert.deepEqual(IMMUNITY_CHANCE, { weak: 1.5, normal: 1.0, strong: 0.6 });
  assert.deepEqual(IMMUNITY_DUR, { weak: 1.25, normal: 1.0, strong: 0.8 });
  assert.deepEqual(LIFESTYLE, { sleepDebt: 2.0, badHabits: 1.5, overtraining: 1.4 });
  assert.equal(LIFESTYLE_CAP, 3);
  assert.equal(ACTIVE_ROUTINE, 0.8);
  assert.deepEqual(ONSET_MIX, [['cold', 0.55], ['stomach', 0.80], ['flu', 1]]);
  assert.deepEqual(BASE_HOURS.cold, [72, 48]);
  assert.deepEqual(BASE_HOURS.flu, [120, 48]);
  assert.deepEqual(BASE_HOURS.stomach, [24, 24]);
  assert.deepEqual(BASE_HOURS.headache, [4, 8]);
  assert.deepEqual(IMMUNE_DAYS, [14, 8]);
  assert.deepEqual(RECOVERY, { care: 1.3, normal: 1.0, abuse: 0.7 });
  assert.equal(lifestyleMult({ sleepDebt: true, badHabits: true, overtraining: true }), 3);
  assert.equal(infectionChance(profile(), {}), 0.016);
  assert.ok(Math.abs(infectionChance(profile({ immunity: 'weak' }), { sleepDebt: true, activeRoutine: true }) - 0.016 * 1.5 * 2 * 0.8) < 1e-12);
  assert.equal(newIllness('flu', 1, profile({ immunity: 'weak' }), null).baseHours, 168 * 1.25);
  assert.equal(newIllness('headache', 1, profile({ immunity: 'weak' }), null).baseHours, 12, 'immunity does not stretch a headache');
});

/** The audit's Monte Carlo, through dailyHealth: a day ill moves 24 h at 1.1 (0.85 with bad habits). */
function monteCarlo({ years, immunity = 'normal', flags = {}, kinId }) {
  const p = profile({ immunity });
  const recSpeed = flags.sleepDebt || flags.badHabits ? 0.85 : 1.1;
  let day = '2000-01-01';
  let health = null;
  let immuneUntil = null;
  let episodes = 0;
  const total = years * 365;
  for (let i = 0; i < total; i += 1, day = addDays(day, 1)) {
    if (health) {
      const moved = advanceHealth(health, 24, recSpeed);
      if (moved.cured) immuneUntil = immuneUntilAfter(kinId, day);
      health = moved.health;
      continue;
    }
    health = dailyHealth({ kinId, day, health, immuneUntil, profile: p, flags, at: null });
    if (health) episodes += 1;
  }
  return total / episodes;
}

test('health: normal immunity gives an onset every 65 to 90 days on average; the worst case no less than every 30', () => {
  const baseline = monteCarlo({ years: 600, kinId: 'mc-normal' });
  assert.ok(baseline >= 65 && baseline <= 90, `normal: ${baseline} days between onsets`);
  const worst = monteCarlo({ years: 600, immunity: 'weak', flags: { sleepDebt: true, badHabits: true, overtraining: true }, kinId: 'mc-worst' });
  assert.ok(worst >= 30, `worst case: ${worst} days between onsets`);
  assert.ok(worst < baseline);
});

test('health: the stage never goes back while the recovery speed swings between 1.3 and 0.7', () => {
  let h = newIllness('flu', 0.5, profile(), null);
  const rank = { start: 0, peak: 1, recovery: 2 };
  let prev = 0;
  let steps = 0;
  for (;;) {
    const speed = Math.floor((steps * 5) / 360) % 2 === 0 ? 1.3 : 0.7;
    const moved = advanceHealth(h, 5 / 60, speed);
    if (moved.cured) break;
    assert.ok(rank[moved.health.stage] >= prev);
    assert.ok(moved.health.progress > h.progress);
    prev = rank[moved.health.stage];
    h = moved.health;
    steps += 1;
  }
  assert.equal(prev, 2);
  assert.equal(stageOf(0.19), 'start');
  assert.equal(stageOf(0.2), 'peak');
  assert.equal(stageOf(0.7), 'recovery');
});

test('health: no draw while ill or immune, and immunity lasts 14 to 21 days', () => {
  // A Kin and day whose draw gives an illness with no flags.
  let kinId = null;
  for (let i = 0; i < 2000 && !kinId; i += 1) if (dailyHealth({ kinId: `k${i}`, day: '2026-12-01', health: null, immuneUntil: null, profile: profile(), flags: {}, at: null })) kinId = `k${i}`;
  assert.ok(kinId);
  const args = { kinId, day: '2026-12-01', profile: profile(), flags: {}, at: null };
  assert.equal(dailyHealth({ ...args, health: null, immuneUntil: '2026-12-02' }), null, 'immune');
  assert.ok(dailyHealth({ ...args, health: null, immuneUntil: '2026-12-01' }), 'immunity over on its last day');
  const ill = newIllness('cold', 0, profile(), null);
  assert.equal(dailyHealth({ ...args, health: ill, immuneUntil: null }), ill, 'already ill');
  assert.equal(dailyHealth({ ...args, kinId: null, health: null, immuneUntil: null }), null, 'no Kin, no draw');
  for (let i = 0; i < 50; i += 1) {
    const until = immuneUntilAfter(`k${i}`, '2026-12-01');
    const days = Math.round((Date.parse(until) - Date.parse('2026-12-01')) / 864e5);
    assert.ok(days >= 14 && days <= 21, `${days}`);
  }
});

/** A Kin whose daily draws give no illness for the first `quiet` days from `from` and one on the next day. */
function kinWithOnsetAfter(from, quiet) {
  for (let i = 0; i < 20000; i += 1) {
    const kinId = `kin-${i}`;
    let ok = true;
    for (let d = 0; d < quiet && ok; d += 1) ok = !dailyHealth({ kinId, day: addDays(from, d), health: null, immuneUntil: null, profile: profile(), flags: {}, at: null });
    if (ok && dailyHealth({ kinId, day: addDays(from, quiet), health: null, immuneUntil: null, profile: profile(), flags: {}, at: null })) return kinId;
  }
  throw new Error('no such Kin');
}

const awakeState = () => ({ ...emptyEngine(), asleep: false, awakeSince: '2026-11-30T07:00:00Z', lastSleepHours: 8, lastNightSleepHours: 8, day: '2026-11-30' });
const someValues = () => ({ hunger: 90, thirst: 90, energy: 90, mental: 90 });

test('health: three days offline run three daily draws, in order (FASE3-B5)', () => {
  const kinId = kinWithOnsetAfter('2026-12-01', 2); // healthy on Dec 1 and 2, ill from Dec 3
  const from = new Date('2026-11-30T12:00:00Z');
  const to = new Date('2026-12-03T12:00:00Z');
  const r = simulate({ values: someValues(), state: awakeState(), from, to, profile: profile(), tz: UTC, health: null, kinId });
  assert.ok(r.health, 'the third turn of the day drew the illness');
  assert.equal(r.health.onsetAt, '2026-12-03T00:00:00.000Z');
  assert.equal(r.state.day, '2026-12-03');
  assert.ok(r.health.progress > 0 && r.health.progress < 0.2);
  // The look ahead never draws: the same span without a kinId stays healthy.
  const none = simulate({ values: someValues(), state: awakeState(), from, to, profile: profile(), tz: UTC, health: null });
  assert.equal(none.health, null);
});

test('health: one long simulate and many 15-minute runs give the same health, day by day', () => {
  const kinId = kinWithOnsetAfter('2026-12-01', 0);
  const from = new Date('2026-11-30T12:00:00Z');
  const end = new Date('2026-12-04T12:00:00Z').getTime();
  const p = profile();
  const one = simulate({ values: someValues(), state: awakeState(), from, to: new Date(end), profile: p, tz: UTC, health: null, kinId });
  let v = someValues(); let s = awakeState(); let h = null;
  const seen = [];
  for (let t = from.getTime(); t < end; t += 15 * 60000) {
    const r = simulate({ values: v, state: s, from: new Date(t), to: new Date(t + 15 * 60000), profile: p, tz: UTC, health: h, kinId });
    v = r.values; s = r.state; h = r.health;
    if (h) seen.push(`${h.condition}:${h.stage}`);
  }
  assert.ok(one.health && h);
  assert.equal(h.condition, one.health.condition);
  assert.equal(h.stage, one.health.stage);
  assert.equal(h.onsetAt, one.health.onsetAt);
  assert.ok(Math.abs(h.progress - one.health.progress) < 1e-9);
  assert.equal(s.immuneUntil, one.state.immuneUntil);
  // and the stages it went through never went back
  const rank = { start: 0, peak: 1, recovery: 2 };
  for (let i = 1; i < seen.length; i += 1) assert.ok(rank[seen[i].split(':')[1]] >= rank[seen[i - 1].split(':')[1]]);
});

test('health: an illness runs its course in simulate, then the immunity window starts', () => {
  const kinId = kinWithOnsetAfter('2026-12-01', 0);
  const r = simulate({ values: someValues(), state: awakeState(), from: new Date('2026-11-30T12:00:00Z'), to: new Date('2026-12-12T00:00:00Z'), profile: profile(), tz: UTC, health: null, kinId });
  assert.equal(r.health, null, 'cured within 11 days');
  assert.ok(r.state.immuneUntil > '2026-12-12');
});

test('health: the look ahead (nextChanges) neither draws nor moves the saved health', () => {
  const health = { ...newIllness('flu', 0.5, profile(), new Date('2026-11-30T00:00:00Z')), progress: 0.5, stage: 'peak' };
  const copy = JSON.parse(JSON.stringify(health));
  const state = awakeState();
  const stateCopy = JSON.parse(JSON.stringify(state));
  nextChanges({ values: someValues(), state, now: new Date('2026-11-30T12:00:00Z'), profile: profile(), tz: UTC, health });
  assert.deepEqual(health, copy);
  assert.deepEqual(state, stateCopy);
});

test('health: the engine\'s effects follow the evolving stage', () => {
  const m = (health) => ({ asleep: false, sleepQuality: 1, values: { energy: 80 }, health, phase: null, profile: profile() });
  const cold = newIllness('cold', 0.5, profile(), null);
  assert.equal(rateOf('energy', m(cold)).perHour, -5.75); // start: × 1.15
  const peak = advanceHealth(cold, 0.3 * cold.baseHours, 1).health;
  assert.equal(peak.stage, 'peak');
  assert.equal(rateOf('energy', m(peak)).perHour, -6.5);
});

test('health: an old static health record migrates to progress and length', () => {
  const e = normalizeEntry({ health: { condition: 'cold', day: 2, days: 4, stage: 'peak' } });
  assert.deepEqual(e.health, { condition: 'cold', stage: 'peak', progress: 0.25, baseHours: 96, onsetAt: null, day: 2, days: 4 });
  const boot = normalizeEntry({ health: { condition: 'flu', day: 1, days: 6, stage: 'peak' } }).health;
  assert.equal(boot.progress, 0.2, 'the first activation\'s "at its peak" starts the peak');
  assert.equal(boot.stage, 'peak');
  const head = normalizeEntry({ health: { condition: 'headache', day: 1, days: 1, stage: 'peak' } }).health;
  assert.equal(head.baseHours, 8);
  assert.equal(head.days, 1);
  const kept = normalizeEntry({ health: { condition: 'stomach', progress: 0.75, baseHours: 30, onsetAt: '2026-11-30T00:00:00Z', stage: 'start', day: 9, days: 9 } }).health;
  assert.deepEqual(kept, { condition: 'stomach', stage: 'recovery', progress: 0.75, baseHours: 30, onsetAt: '2026-11-30T00:00:00Z', day: 1, days: 1 });
  assert.equal(normalizeEntry({ health: { condition: 'plague', progress: 0.5, baseHours: 10 } }).health, null);
  assert.equal(normalizeEntry({ health: { condition: 'cold', progress: 'x', baseHours: -3 } }).health.baseHours, 24);
  const e2 = normalizeEntry({ engine: { immuneUntil: '2026-12-20', headacheDay: 'nope', healthNote: { key: 'cold:peak:2', at: '2026-11-30T00:00:00Z' } } });
  assert.equal(e2.engine.immuneUntil, '2026-12-20');
  assert.equal(e2.engine.headacheDay, null);
  assert.deepEqual(e2.engine.healthNote, { key: 'cold:peak:2', at: '2026-11-30T00:00:00Z' });
});

test('health: lifestyle flags, recovery speed and headache triggers come from the engine\'s own fields', () => {
  const at = Date.parse('2026-12-01T00:00:00Z');
  assert.deepEqual(lifestyleFlags({ state: {}, atMs: at }), { sleepDebt: false, badHabits: false, overtraining: false, activeRoutine: false });
  assert.equal(lifestyleFlags({ state: { lastNightSleepHours: 5.5 }, atMs: at }).sleepDebt, true);
  assert.equal(lifestyleFlags({ state: { lastSleepHours: 4.8 }, atMs: at }).sleepDebt, false, 'a daytime collapse is not last night');
  assert.equal(lifestyleFlags({ state: {}, atMs: at, balance: 'strong_deficit', intake: 0 }).badHabits, false, 'no meal recorded is not a bad diet');
  assert.equal(lifestyleFlags({ state: {}, atMs: at, balance: 'strong_deficit', intake: 2 }).badHabits, true);
  assert.equal(lifestyleFlags({ state: { hungoverUntil: '2026-11-30T14:00:00Z' }, atMs: at }).badHabits, true);
  assert.equal(lifestyleFlags({ state: { overtrainedAt: '2026-11-29T10:00:00Z' }, atMs: at }).overtraining, true);
  // Phase 3c: the active routine is the fitness band (active or athletic), not a single recent workout.
  assert.equal(lifestyleFlags({ state: { lastExercise: { at: '2026-11-30T10:00:00Z', intensity: 'moderate' } }, atMs: at }).activeRoutine, false);
  assert.equal(lifestyleFlags({ state: { physical: { band: 'active' } }, atMs: at }).activeRoutine, true);

  assert.equal(recoverySpeed({ asleep: true, state: {}, atMs: at }), 1.3);
  assert.equal(recoverySpeed({ asleep: false, state: {}, atMs: at }), 1.0);
  assert.equal(recoverySpeed({ asleep: false, state: { cognitiveMode: 'quiet_rest' }, values: { thirst: 60 }, atMs: at }), 1.3);
  assert.equal(recoverySpeed({ asleep: true, state: { alcoholUnits: 2 }, atMs: at }), 0.7);
  assert.equal(recoverySpeed({ asleep: false, state: { awakeSince: '2026-11-30T02:00:00Z' }, atMs: at }), 0.7);

  assert.equal(headacheTriggers({ asleep: false, state: {}, atMs: at }), 0);
  assert.equal(headacheTriggers({ asleep: false, state: { lastDrinkAt: '2026-11-30T20:00:00Z' }, atMs: at }), 0);
  assert.equal(headacheTriggers({ asleep: false, state: { dehydratedSince: '2026-11-30T12:00:00Z' }, atMs: at }), 0, 'no drink seen: the Thirst is not explained');
  assert.equal(headacheTriggers({ asleep: false, state: { dehydratedSince: '2026-11-30T12:00:00Z', lastDrinkAt: '2026-11-30T10:00:00Z', lastNightSleepHours: 4 }, atMs: at }), 2);
  assert.equal(headacheTriggers({ asleep: true, state: { lastNightSleepHours: 4 }, atMs: at }), 0);
  assert.equal(headacheTriggers({ asleep: false, state: { lastSleepHours: 4.8 }, atMs: at }), 0, 'a collapse is not sleep debt');
  assert.equal(headacheTriggers({ asleep: false, state: { lowMentalSince: '2026-11-30T12:00:00Z' }, atMs: at }), 0, 'a low Mental alone is chronic while the chat is not read');
  assert.equal(headacheTriggers({ asleep: false, state: { lowMentalSince: '2026-11-30T12:00:00Z', cognitiveMode: 'focused_work' }, atMs: at }), 1);
  assert.equal(headacheTriggers({ asleep: false, state: { cognitiveMode: 'intense_strain' }, atMs: at }), 1);
  assert.equal(headacheChance(1), 0.2);
  assert.ok(Math.abs(headacheChance(2, true) - 0.35) < 1e-12);
  assert.equal(maybeAllergy({ rolls: { allergy: 0 }, profile: profile(), at: null }), null, 'no allergies on the profile');
  assert.equal(maybeAllergy({ rolls: { allergy: 0, allergyLength: 0 }, profile: profile({ allergies: 'pollen' }), at: null }).condition, 'allergy');
});

test('health note: the exact phrasing, key and ttl', () => {
  assert.equal(HEALTH_KEY, 'health');
  assert.equal(HEALTH_TTL_HOURS, 2);
  const texts = [];
  for (const condition of Object.keys(HEALTH_SYMPTOMS)) {
    for (const stage of ['start', 'peak', 'recovery']) {
      const days = condition === 'headache' || condition === 'allergy' ? 1 : 4;
      texts.push(healthText({ condition, stage, day: 2 > days ? 1 : 2, days }));
    }
  }
  assert.deepEqual(texts, [
    '[health] A cold (day 2 of 4), starting: scratchy throat, sneezing.',
    '[health] A cold (day 2 of 4), at its peak: runny nose, blocked nose, sneezing, low energy.',
    '[health] A cold (day 2 of 4), getting better: lingering cough, a slightly blocked nose.',
    '[health] The flu (day 2 of 4), starting: chills, aching muscles.',
    '[health] The flu (day 2 of 4), at its peak: fever, body aches, exhaustion, little appetite.',
    '[health] The flu (day 2 of 4), getting better: tiredness, a lingering cough.',
    '[health] An upset stomach (day 2 of 4), starting: a queasy stomach.',
    '[health] An upset stomach (day 2 of 4), at its peak: nausea, stomach cramps, frequent bathroom trips, little appetite.',
    '[health] An upset stomach (day 2 of 4), getting better: a sensitive stomach.',
    '[health] An allergy attack, starting: itchy eyes, sneezing.',
    '[health] An allergy attack, at its peak: itchy watery eyes, sneezing, runny nose.',
    '[health] An allergy attack, getting better: mild sneezing.',
    '[health] A bad headache, starting: a dull headache.',
    '[health] A bad headache, at its peak: a pounding headache, sensitive to light and noise.',
    '[health] A bad headache, getting better: a fading headache.',
  ]);
});

test('health note: only while ill; sent on a change and again before the 2 h ttl runs out', () => {
  const now = new Date('2026-11-30T12:00:00Z');
  const cold = { condition: 'cold', stage: 'peak', day: 2, days: 4 };
  assert.equal(healthNote({ health: null, note: null, now }), null);
  const first = healthNote({ health: cold, note: null, now });
  assert.deepEqual(first, { text: healthText(cold), key: 'cold:peak:2', changed: true });
  assert.equal(healthNote({ health: cold, note: { key: 'cold:peak:2', at: '2026-11-30T10:30:00Z' }, now }).changed, false, 'a renewal');
  assert.equal(healthNote({ health: cold, note: { key: 'cold:peak:2', at: '2026-11-30T11:00:00Z' }, now }), null);
  assert.ok(healthNote({ health: cold, note: { key: 'cold:peak:2', at: '2026-11-30T10:30:00Z' }, now }), 'renewed 30 min before the ttl');
  assert.ok(healthNote({ health: { ...cold, stage: 'recovery' }, note: { key: 'cold:peak:2', at: '2026-11-30T11:55:00Z' }, now }), 'a new stage');
});

test('health note: the run tells it with --key health --ttl 2 when the first activation reads an illness', async () => {
  const fake = fakeKindroid();
  fake.answers.bootstrap = [BOOTSTRAP_JSON.replace('"health":"healthy"', '"health":"cold"')];
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  const tells = fake.tells().filter((c) => c[2].key === 'health');
  assert.equal(tells.length, 1);
  assert.equal(tells[0][1], '[health] A cold (day 1 of 4), at its peak: runny nose, blocked nose, sneezing, low energy.');
  assert.equal(tells[0][2].ttl, 2);
  const entry = fake.entry();
  assert.equal(entry.health.condition, 'cold');
  assert.equal(entry.engine.healthNote.key, 'cold:peak:1');
  // The next check within the ttl sends nothing new about health.
  fake.advance(15);
  fake.calls.length = 0;
  await run({ trigger: 'schedule' });
  assert.equal(fake.tells().filter((c) => c[2].key === 'health').length, 0);
  // With tellBody off, nothing is told.
  fake.settings({ tellBody: false });
  fake.advance(120);
  fake.calls.length = 0;
  await run({ trigger: 'schedule' });
  assert.equal(fake.tells().length, 0);
});

test('health: an intense workout on low Energy marks overtraining', async () => {
  const { applyExercise } = await import('../src/core/engine.js');
  const state = {};
  applyExercise({ values: { energy: 20 }, state, intensity: 'intense', at: new Date('2026-11-30T10:00:00Z') });
  assert.equal(state.overtrainedAt, '2026-11-30T10:00:00.000Z');
  const fresh = {};
  applyExercise({ values: { energy: 80 }, state: fresh, intensity: 'intense', at: new Date('2026-11-30T10:00:00Z') });
  assert.equal(fresh.overtrainedAt, undefined);
});

// ------------------------------------------------------------ review fixes

test('health: a condition named like an Object prototype key is no illness anywhere', () => {
  for (const condition of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf']) {
    const raw = JSON.parse(`{"condition":"${condition}","progress":0.5,"baseHours":10,"stage":"peak","day":1,"days":1}`);
    assert.equal(normalizeEntry({ health: raw }).health, null, condition);
    assert.equal(normalizeEntry({ health: { condition, day: 1, days: 2, stage: 'peak' } }).health, null, condition);
    assert.equal(healthNote({ health: raw, note: null, now: new Date() }), null, condition);
    assert.equal(healthText(raw), null, condition);
    const r = rateOf('energy', { asleep: false, sleepQuality: 1, values: { energy: 80 }, health: raw, phase: null, profile: profile() });
    assert.ok(Number.isFinite(r.perHour), condition);
  }
  const odd = rateOf('energy', { asleep: false, sleepQuality: 1, values: { energy: 80 }, health: { condition: 'cold', stage: 'constructor' }, phase: null, profile: profile() });
  assert.ok(Number.isFinite(odd.perHour));
});

test('health: a daytime collapse from exhaustion is not last night\'s sleep', () => {
  const p = profile({ sleepFrom: '23:00', sleepTo: '07:00' });
  const state = { ...awakeState(), awakeSince: '2026-11-29T07:00:00Z', zeroEnergySince: '2026-11-30T16:00:00Z' };
  const r = simulate({ values: { energy: 0, mental: 80 }, state, from: new Date('2026-11-30T16:00:00Z'), to: new Date('2026-11-30T22:30:00Z'), profile: p, tz: UTC, health: null, kinId: 'k-collapse' });
  assert.equal(r.state.asleep, false, 'woke from the collapse before bedtime');
  assert.ok(r.state.lastSleepHours < 6, `collapse of ${r.state.lastSleepHours} h`);
  assert.equal(r.state.lastNightSleepHours, 8, 'last night is still the night before');
  assert.equal(headacheTriggers({ asleep: false, state: r.state, atMs: Date.parse('2026-11-30T22:30:00Z') }), 0);
  const night = simulate({ values: r.values, state: r.state, from: new Date('2026-11-30T22:30:00Z'), to: new Date('2026-12-01T08:00:00Z'), profile: p, tz: UTC, health: null, kinId: 'k-collapse' });
  assert.equal(night.state.lastNightSleepHours, 8, 'the scheduled night counts');
});

test('health: a headache does not block the day\'s infection draw; the infection replaces it', () => {
  let kinId = null;
  for (let i = 0; i < 2000 && !kinId; i += 1) if (dailyHealth({ kinId: `h${i}`, day: '2026-12-01', health: null, immuneUntil: null, profile: profile(), flags: {}, at: null })) kinId = `h${i}`;
  const headache = newIllness('headache', 0.5, profile(), null);
  const after = dailyHealth({ kinId, day: '2026-12-01', health: headache, immuneUntil: null, profile: profile(), flags: {}, at: null });
  assert.ok(INFECTION_NAMES.includes(after.condition));
  const flu = newIllness('flu', 0.5, profile(), null);
  assert.equal(dailyHealth({ kinId, day: '2026-12-01', health: flu, immuneUntil: null, profile: profile(), flags: {}, at: null }), flu);
});
const INFECTION_NAMES = ['cold', 'flu', 'stomach'];

/** Runs from `from` to `to` in runs of `everyMin` minutes; the infection onsets seen and the final state. */
function runInPieces(kinId, from, to, everyMin, tz) {
  let v = someValues(); let s = awakeState(); let h = null;
  const onsets = new Set();
  for (let t = from; t < to; t += everyMin * 60000) {
    const r = simulate({ values: v, state: s, from: new Date(t), to: new Date(Math.min(to, t + everyMin * 60000)), profile: profile(), tz, health: h, kinId });
    v = r.values; s = r.state; h = r.health;
    if (h && INFECTION_NAMES.includes(h.condition)) onsets.add(`${h.condition}@${h.onsetAt}`);
  }
  return { onsets: [...onsets], immuneUntil: s.immuneUntil, health: h };
}

test('health: off-grid runs (every 6 h 11 min) and 15-minute runs give the same infection onsets and immunity', () => {
  const kinId = kinWithOnsetAfter('2026-12-01', 1);
  for (const tz of [UTC, 'America/Sao_Paulo']) {
    const from = Date.parse('2026-11-30T09:07:00Z');
    const to = Date.parse('2026-12-20T09:07:00Z');
    const grid = runInPieces(kinId, from, to, 15, tz);
    const odd = runInPieces(kinId, from, to, 6 * 60 + 11, tz);
    assert.ok(grid.onsets.length >= 1, tz);
    assert.deepEqual(odd.onsets, grid.onsets, tz);
    assert.equal(odd.immuneUntil, grid.immuneUntil, tz);
    assert.ok(grid.immuneUntil, tz);
    for (const o of grid.onsets) {
      const at = new Date(o.split('@')[1]);
      assert.equal(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric' }).format(at), '00:00', 'dated from the start of its day');
    }
  }
});

test('health: an onset is never dated before its day, even when the run crossed midnight a few seconds early', () => {
  const kinId = kinWithOnsetAfter('2026-12-01', 0);
  const r = simulate({ values: someValues(), state: awakeState(), from: new Date('2026-11-30T23:57:40Z'), to: new Date('2026-12-01T00:20:00Z'), profile: profile(), tz: UTC, health: null, kinId });
  assert.equal(r.health.onsetAt, '2026-12-01T00:00:00.000Z');
});

test('health: a clock that goes back never runs a processed day again', () => {
  const state = { ...awakeState(), day: '2026-12-02', dailyIntake: 3, dayTrackedMin: 600, lastBalanceStep: 'balanced' };
  const r = simulate({ values: someValues(), state, from: new Date('2026-12-01T22:00:00Z'), to: new Date('2026-12-02T01:00:00Z'), profile: profile(), tz: UTC, health: null, kinId: 'k-back' });
  assert.equal(r.state.day, '2026-12-02');
  assert.equal(r.state.dailyIntake, 3, 'no second turn of Dec 2');
  assert.equal(r.state.lastBalanceStep, 'balanced');
});

test('health: the look ahead never draws, even for a Kin who falls ill at the next midnight', () => {
  let kinId = null;
  for (let i = 0; i < 20000 && !kinId; i += 1) {
    const h = dailyHealth({ kinId: `f${i}`, day: '2026-12-01', health: null, immuneUntil: null, profile: profile(), flags: {}, at: null });
    if (h && h.condition === 'flu') kinId = `f${i}`;
  }
  assert.ok(kinId);
  const now = new Date('2026-11-30T20:00:00Z');
  const values = { energy: 75, hunger: 75, mental: 75 };
  const state = awakeState();
  const stateCopy = JSON.parse(JSON.stringify(state));
  const { bandOf, factOf } = NEEDS_FNS;
  /** nextChanges' loop, with or without a Kin. */
  const project = (withKin) => {
    const out = {};
    let v = values; let s = state; let h = null;
    for (let t = now.getTime(); t < now.getTime() + 48 * H; t += 5 * 60000) {
      const r = simulate({ values: v, state: s, from: new Date(t), to: new Date(t + 5 * 60000), profile: profile(), tz: UTC, health: h, kinId: withKin ? kinId : null });
      v = r.values; s = r.state; if (withKin) h = r.health;
      for (const id of Object.keys(values)) if (!out[id] && bandOf(v[id]) !== bandOf(values[id])) out[id] = `${factOf(id, v[id])}@${t}`;
    }
    return { out, h };
  };
  const ill = project(true);
  assert.equal(ill.h && ill.h.condition, 'flu', 'a real run would make the Kin ill');
  assert.notDeepEqual(project(false).out, ill.out, 'and that would change the projection');
  const next = nextChanges({ values, state, now, profile: profile(), tz: UTC, health: null });
  const plain = project(false).out;
  for (const id of Object.keys(values)) {
    if (next[id]) assert.equal(`${next[id].text}@${Date.parse(next[id].at) - 5 * 60000}`, plain[id], id);
  }
  assert.deepEqual(state, stateCopy, 'the state given is untouched');
});

test('health note: over a 15-minute schedule it never lapses while ill, renewals do not count, and the cure clears it', async () => {
  const fake = fakeKindroid();
  fake.answers.bootstrap = [BOOTSTRAP_JSON.replace('"health":"healthy"', '"health":"headache"')];
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  const sentAt = fake.tells().filter((c) => c[2].key === 'health').map(() => fake.clock().getTime());
  assert.equal(sentAt.length, 1);
  let renewalsChecked = 0;
  let curedAt = null;
  for (let i = 0; i < 48; i += 1) {
    const before = fake.entry();
    fake.advance(15);
    fake.calls.length = 0;
    await run({ trigger: 'schedule' });
    const after = fake.entry();
    const tells = fake.tells();
    const health = tells.filter((c) => c[2].key === 'health');
    if (health.length) {
      assert.equal(health[0][2].ttl, 2);
      sentAt.push(fake.clock().getTime());
      const sameKey = before.engine.healthNote && before.engine.healthNote.key === after.engine.healthNote.key;
      if (sameKey && tells.length === 1 && before.engine.day === after.engine.day) {
        assert.equal(after.tellsToday, before.tellsToday, 'a renewal is not a new note');
        renewalsChecked += 1;
      }
    }
    if (after.health) {
      assert.ok(fake.clock().getTime() - sentAt[sentAt.length - 1] < HEALTH_TTL_HOURS * H, 'the note never lapses while ill');
    } else if (!curedAt) {
      curedAt = i;
      assert.equal(after.engine.healthNote, null, 'the cure forgets the last note');
    } else {
      assert.equal(health.length, 0, 'nothing about health once cured');
    }
  }
  assert.ok(curedAt !== null, 'the headache ended');
  assert.ok(renewalsChecked >= 1);
});

test('days: a stored day far in the future heals on the next run, and the day turns resume', async () => {
  const { advance } = await import('../src/core/tracker.js');
  const p = profile();
  const entry = normalizeEntry({
    phase: 'tracking', tellsToday: 5,
    needs: { hunger: { value: 60, updatesToday: 4, updatesMax: 12 } },
    engine: { at: '2026-11-30T20:00:00Z', values: { hunger: 60 }, day: '2099-01-01', immuneUntil: '2099-01-01', dailyIntake: 3 },
  });
  const a = advance(entry, { profile: p, tz: UTC, now: new Date('2026-11-30T20:15:00Z'), kinId: 'k-future' });
  assert.equal(a.engine.day, '2026-11-30');
  assert.equal(a.tellsToday, 0);
  assert.equal(a.needs.hunger.updatesToday, 0);
  assert.equal(a.engine.immuneUntil, null);
  const b = advance(normalizeEntry({ ...a, engine: { ...a.engine, dailyIntake: 3 }, tellsToday: 2 }), { profile: p, tz: UTC, now: new Date('2026-12-01T00:15:00Z'), kinId: 'k-future' });
  assert.equal(b.engine.day, '2026-12-01');
  assert.equal(b.engine.dailyIntake, 0, 'the midnight turn ran');
  assert.equal(b.tellsToday, 0);
  // simulate on its own does not believe a far-future day either
  const r = simulate({ values: someValues(), state: { ...awakeState(), day: '2099-01-01', dailyIntake: 3 }, from: new Date('2026-11-30T23:00:00Z'), to: new Date('2026-12-01T01:00:00Z'), profile: p, tz: UTC, health: null });
  assert.equal(r.state.day, '2026-12-01');
  assert.equal(r.state.dailyIntake, 0);
});

test('days: startOfDay finds the first minute of the day across offset changes', async () => {
  const { startOfDay, dayKey } = await import('../src/core/time.js');
  const cases = [
    ['2026-09-06T04:02:30Z', 'America/Santiago', '2026-09-06T04:00:00.000Z'], // clocks skip 00:00 -> 01:00
    ['2026-03-08T19:00:00Z', 'America/New_York', '2026-03-08T05:00:00.000Z'], // EST midnight, EDT afternoon
    ['2026-11-01T18:00:00Z', 'America/New_York', '2026-11-01T04:00:00.000Z'], // EDT midnight, EST afternoon
    ['2026-10-04T12:00:00Z', 'Australia/Lord_Howe', '2026-10-03T13:30:00.000Z'], // half-hour offsets
    ['2026-12-01T00:20:00Z', 'UTC', '2026-12-01T00:00:00.000Z'],
    ['2026-12-01T03:01:00Z', 'America/Sao_Paulo', '2026-12-01T03:00:00.000Z'],
  ];
  for (const [iso, tz, want] of cases) {
    const at = new Date(iso);
    const r = startOfDay(at, tz);
    assert.equal(r.toISOString(), want, `${tz} ${iso}`);
    assert.equal(dayKey(r, tz), dayKey(at, tz));
    assert.notEqual(dayKey(new Date(r.getTime() - 1), tz), dayKey(at, tz));
  }
});
