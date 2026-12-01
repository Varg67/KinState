import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalTargetId, NEGLECT_MULT, GRACE_HOURS, FORGIVE_REPAIR_KEEP, FORGIVE_DECAY, UNREPAIRED_DECAY, NEGLECT_BASE,
  DURATION_NEGLECT, LOVE_MULT, NOISE_UNTRUST, VULNERABLE_MULT, SHOCK, SHOCK_HOURS, MAX_TARGETS, ensureRelationships, absorbContact,
  stepRelationshipsDay, applyGesture, applyHurt, applyRepair, applyBreakup, touchTarget, shockActive, closeBondPresent,
  durationOn, seedValues, relationshipEntry, vulnerableNow, loveMult, bandOf,
} from '../src/core/relationships.js';
import { readMood, readContact, contactAt } from '../src/core/mood.js';
import { SCENE_QUESTION } from '../src/core/sceneQuestion.js';
import { rateOf, mentalBodyFactor, bedtimeQuality, simulate, nextChanges, takePainkiller } from '../src/core/engine.js';
import { normalizeProfile, normalizeEntry, normalizeRelationships } from '../src/core/state.js';
import { relationshipsNote, relationshipsText, RELATIONSHIPS_KEY, RELATIONSHIPS_TTL_HOURS, healthNote, physicalNote, cycleNote, bodyNote } from '../src/core/notes.js';
import { advance, emptyEngine } from '../src/core/tracker.js';
import { seedPhysical } from '../src/core/physical.js';
import { dayKey } from '../src/core/time.js';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const H = 3600e3;
const T0 = Date.parse('2026-03-01T00:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const profile = (p = {}) => normalizeProfile(p);
const near = (a, b, eps = 1e-9, msg) => assert.ok(Math.abs(a - b) < eps, msg || `${a} ≈ ${b}`);

/** The person away from T0 on, with a contact reading every day (`read`), stepped day by day. */
function absent(p, days, { read = true, lastContact = T0 } = {}) {
  let rel = ensureRelationships(null, p, new Date(T0 - 48 * H), 'UTC');
  rel.targets.user.lastContactAt = lastContact === null ? null : iso(lastContact);
  const series = [];
  for (let d = 1; d <= days; d += 1) {
    const atMs = T0 + d * 24 * H;
    if (read) rel.targets.user.contactReadAt = iso(atMs);
    rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(atMs), 'UTC'), atMs });
    series.push(rel.targets.user.affection);
  }
  return { rel, series };
}

test('relationships: the calibrated constants of the model', () => {
  assert.deepEqual(NEGLECT_MULT, { acquaintance: 0.3, friend: 0.4, close_friend: 0.4, crush: 1.0, partner: 1.2, married: 1.2, ex: 0, family: 0.3 });
  assert.deepEqual(GRACE_HOURS, { partner: 36, married: 36, crush: 48, friend: 120, close_friend: 120, acquaintance: 168, family: 168, ex: Infinity });
  assert.deepEqual(FORGIVE_REPAIR_KEEP, { forgiving: 0.55, normal: 0.65, 'holds-grudges': 0.80 });
  assert.deepEqual(FORGIVE_DECAY, { forgiving: 18, normal: 12, 'holds-grudges': 7 });
  assert.deepEqual(UNREPAIRED_DECAY, { forgiving: 5, normal: 3, 'holds-grudges': 1.5 });
  assert.equal(NEGLECT_BASE, 1.8);
  assert.deepEqual(DURATION_NEGLECT, { new: 1.4, established: 1.0, long_term: 0.5, deep_history: 0.5 });
  assert.deepEqual(LOVE_MULT, { primary: 1.6, secondary: 1.3, none: 1.0 });
  assert.equal(VULNERABLE_MULT, 1.4);
  assert.deepEqual(SHOCK, { sleep: 0.85, mental: 0.30, hunger: 0.7, desire: 0.5 });
  assert.equal(SHOCK_HOURS, 60);
  assert.deepEqual(seedValues('partner', 'established'), { affection: 82, trust: 80 });
  assert.deepEqual([bandOf(100), bandOf(60), bandOf(59.9), bandOf(35), bandOf(34), bandOf(15), bandOf(14.9), bandOf(0)],
    ['solid', 'solid', 'cooling', 'cooling', 'strained', 'strained', 'breaking', 'breaking']);
});

test('relationships: canonicalTargetId is the model\'s', () => {
  assert.equal(canonicalTargetId('Sarah'), canonicalTargetId('my sister Sarah'));
  assert.equal(canonicalTargetId('Sarah'), canonicalTargetId('Sarah (sister)'));
  assert.equal(canonicalTargetId('Sarah'), 'npc:sarah');
  assert.equal(canonicalTargetId('anything', true), 'user');
  assert.equal(canonicalTargetId('you'), 'user');
  assert.equal(canonicalTargetId(''), 'user');
  assert.equal(canonicalTargetId('Mira', false, [{ id: 'k9', name: 'Mira' }]), 'kin:k9');
});

test('relationships: the duration follows the real calendar from the profile\'s date', () => {
  assert.equal(durationOn(null, '2026-03-01'), 'established');
  assert.equal(durationOn('2026-02-15', '2026-03-01'), 'new');
  assert.equal(durationOn('2026-02-01', '2026-03-01'), 'established');
  assert.equal(durationOn('2025-03-02', '2026-03-01'), 'established');
  assert.equal(durationOn('2025-03-01', '2026-03-01'), 'long_term');
  assert.equal(durationOn('2021-03-02', '2026-03-01'), 'long_term');
  assert.equal(durationOn('2021-03-01', '2026-03-01'), 'deep_history');
  assert.equal(durationOn('2027-01-01', '2026-03-01'), 'new', 'a date ahead is a new bond');
});

test('relationships: no cooling within the grace; partner, crush, friend, family and ex cool as the model says', () => {
  const day = (series, d) => series[d - 1];
  const partner = absent(profile({ relationshipType: 'partner' }), 10).series;
  assert.equal(day(partner, 1), 82, '24 h: within 36 h');
  near(day(partner, 2), 82 - 1.8 * 1.2);
  near(day(partner, 10), 82 - 9 * 1.8 * 1.2, 1e-6);
  const crush = absent(profile({ relationshipType: 'crush' }), 4).series;
  assert.deepEqual(crush.slice(0, 2), [68, 68], '48 h is not past the 48 h grace');
  near(crush[2], 68 - 1.8);
  const friend = absent(profile({ relationshipType: 'friend' }), 7).series;
  assert.ok(friend.slice(0, 5).every((a) => a === 65), 'friend: 5 days of grace');
  near(friend[5], 65 - 1.8 * 0.4);
  const family = absent(profile({ relationshipType: 'family' }), 400).series;
  assert.ok(family.slice(0, 7).every((a) => a === 75), 'family: 7 days of grace');
  near(family[7], 75 - 1.8 * 0.3);
  assert.equal(Math.min(...family), 50, 'family never below 50');
  const ex = absent(profile({ relationshipType: 'ex' }), 60).series;
  assert.ok(ex.every((a) => a === 35), 'an ex never cools from absence');
  // Duration: new × 1.4, long_term × 0.5 (and its floor 25).
  const fresh = absent(profile({ relationshipType: 'partner', relationshipSince: '2026-02-25' }), 2).series;
  near(fresh[1], 82 - 1.8 * 1.2 * 1.4, 0.006, 'rounded to the hundredth, as the model');
  const long = absent(profile({ relationshipType: 'partner', relationshipSince: '2022-01-01' }), 200).series;
  near(long[1], 82 - 1.8 * 1.2 * 0.5);
  assert.equal(Math.min(...long), 25);
  const deep = absent(profile({ relationshipType: 'married', relationshipSince: '2010-01-01' }), 300).series;
  assert.equal(Math.min(...deep), 45);
});

test('relationships: the affection of the model\'s 90-day ghosting scenarios (trust stays: only real events move it)', () => {
  const model = (type, duration, aff, days) => {
    const floor = type === 'family' ? 50 : duration === 'deep_history' ? 45 : duration === 'long_term' ? 25 : 15;
    const mDur = duration === 'new' ? 1.4 : (duration === 'long_term' || duration === 'deep_history') ? 0.5 : 1.0;
    let a = aff;
    for (let d = 1; d <= days; d += 1) if (d * 24 > GRACE_HOURS[type]) a = Math.max(floor, Math.round((a - 1.8 * NEGLECT_MULT[type] * mDur) * 100) / 100);
    return a;
  };
  for (const [type, since, duration, seed] of [['partner', '2023-01-01', 'long_term', 82], ['family', '2001-01-01', 'deep_history', 75]]) {
    const { rel } = absent(profile({ relationshipType: type, relationshipSince: since }), 90);
    assert.equal(rel.targets.user.affection, model(type, duration, seed, 90), type);
    assert.equal(rel.targets.user.trust, seedValues(type, duration).trust, `${type}: trust untouched`);
  }
});

test('relationships: unknown contact never cools (no contact known, or no reading for a day)', () => {
  const p = profile({ relationshipType: 'partner' });
  assert.ok(absent(p, 30, { lastContact: null }).series.every((a) => a === 82), 'no contact ever known');
  assert.ok(absent(p, 30, { read: false }).series.every((a) => a === 82), 'readings stopped');
  // Readings stopped after day 3: the days after them do not cool.
  let rel = ensureRelationships(null, p, new Date(T0 - 48 * H), 'UTC');
  rel.targets.user.lastContactAt = iso(T0);
  for (let d = 1; d <= 10; d += 1) {
    const atMs = T0 + d * 24 * H;
    if (d <= 3) rel.targets.user.contactReadAt = iso(atMs - H);
    rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(atMs), 'UTC'), atMs });
  }
  near(rel.targets.user.affection, 82 - 2 * 2.16, 1e-6);
});

/** A reading at `atMs` of `raw` (what the Kin answered), through the mood's parser, as the run takes it. */
function readAt(rel, p, atMs, raw, tz = 'UTC') {
  return absorbContact(rel, contactAt(readContact({ last_from_person: raw }), new Date(atMs)), { profile: p, tz });
}
/** A reading at `atMs` that tells the truth: the last confirmed message's age (the person seen away). */
function away(rel, p, atMs) {
  return readAt(rel, p, atMs, (atMs - Date.parse(rel.targets.user.lastContactAt)) / H);
}
/** An active chat: "0" every 15 min for `hours`. */
function chat(rel, p, fromMs, hours) {
  for (let t = fromMs; t <= fromMs + hours * H + 1; t += 15 * 60000) rel = readAt(rel, p, t, 0);
  return rel;
}

test('relationships: talking warms back only up to the level before the absence; alternating never ratchets', () => {
  const p = profile({ relationshipType: 'partner' });
  let { rel } = absent(p, 6);
  const cooled = rel.targets.user.affection;
  near(cooled, 82 - 5 * 2.16, 1e-6);
  assert.equal(rel.targets.user.ceiling, 82);
  // An active chat: the first "0" is a candidate, the second confirms it (a conversation's start, 15 min × 4 × the
  // default primary language quality time 1.6), then one confirmed message every 45 min (talk 0.75 h each).
  const at0 = T0 + 6 * 24 * H + 10 * H;
  rel = readAt(rel, p, at0, 0);
  assert.equal(rel.targets.user.affection, cooled, 'one reading is not a message yet');
  assert.equal(rel.targets.user.pending.at, iso(at0));
  rel = readAt(rel, p, at0 + 15 * 60000, 0);
  near(rel.targets.user.affection, cooled + 4 * 0.25 * 1.6, 1e-6);
  assert.equal(rel.targets.user.lastContactAt, iso(at0));
  const again = absorbContact(rel, rel.targets.user.reading && contactAt({ hours: 0 }, new Date(at0 + 15 * 60000)), { profile: p, tz: 'UTC' });
  assert.deepEqual(again, rel, 'the same reading twice: once');
  rel = chat(rel, p, at0 + 30 * 60000, 1.75);
  near(rel.targets.user.affection, cooled + 10, 1e-6, '1.6 + 3 × 4.8 = 16, held to the daily cap of 10');
  assert.equal(rel.targets.user.affectionGain, 10);
  // Talks on the following days: back to exactly 82, never above; the ceiling is then gone.
  for (let d = 7; d < 12; d += 1) {
    rel = away(rel, p, T0 + d * 24 * H + 11 * H);
    rel = chat(rel, p, T0 + d * 24 * H + 12 * H, 2.5);
    assert.ok(rel.targets.user.affection <= 82 + 1e-9);
  }
  assert.equal(rel.targets.user.affection, 82);
  assert.equal(rel.targets.user.ceiling, null);
  const after = chat(rel, p, T0 + 13 * 24 * H, 2);
  assert.equal(after.targets.user.affection, 82, 'without an absence behind it, talking does nothing');

  // Alternating: 4 days away (a reading each day), 2.5 h of talk, twenty times: never above the start.
  let alt = ensureRelationships(null, p, new Date(T0 - 48 * H), 'UTC');
  alt.targets.user.lastContactAt = iso(T0);
  let day0 = T0;
  let max = 0;
  let min = 100;
  for (let cycle = 0; cycle < 20; cycle += 1) {
    for (let d = 1; d <= 4; d += 1) {
      const atMs = day0 + d * 24 * H;
      alt = readAt(alt, p, atMs - H, (atMs - H - Date.parse(alt.targets.user.lastContactAt)) / H);
      alt = stepRelationshipsDay(alt, { profile: p, day: dayKey(new Date(atMs), 'UTC'), atMs });
      min = Math.min(min, alt.targets.user.affection);
    }
    alt = chat(alt, p, day0 + 4 * 24 * H + 9 * H, 2.5);
    max = Math.max(max, alt.targets.user.affection);
    if (alt.targets.user.ceiling !== null) assert.equal(alt.targets.user.ceiling, 82);
    day0 += 4 * 24 * H;
  }
  assert.ok(max <= 82, `never above the start: ${max}`);
  assert.ok(min < 82, 'and it did cool along the way');
});

/**
 * The person last wrote at T0; the Kin is read every 15 min for `days` (its answer from `answer(trueHours, i)`, as
 * raw JSON values), and the day steps at each midnight. Daily at noon: affection and the days the note would say.
 */
function readings(p, days, answer) {
  let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
  rel.targets.user.lastContactAt = iso(T0);
  const log = [];
  let maxGain = 0;
  for (let i = 1; i <= days * 96; i += 1) {
    const t = T0 + i * 15 * 60000;
    if (t % (24 * H) === 0) rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(t), 'UTC'), atMs: t });
    rel = readAt(rel, p, t, answer((t - T0) / H, i));
    maxGain = Math.max(maxGain, rel.targets.user.affectionGain);
    if (t % (24 * H) === 12 * H) log.push({ affection: rel.targets.user.affection, quiet: relationshipEntry(rel, p, new Date(t), 'UTC').quietDays });
  }
  return { rel, log, maxGain };
}
const truth = (h) => Math.round(h * 2) / 2;

test('relationships (review HIGH-1): answers past 48 h are "none", so the note keeps counting and the bond keeps cooling', () => {
  assert.deepEqual(readContact({ last_from_person: 72 }), { none: true });
  assert.deepEqual(readContact({ last_from_person: 48 }), { none: true });
  assert.deepEqual(readContact({ last_from_person: 47.9 }), { none: true }, '47.9 rounds to 48');
  assert.deepEqual(readContact({ last_from_person: 47.5 }), { hours: 47.5 });
  const p = profile({ relationshipType: 'partner' });
  const { rel, log, maxGain } = readings(p, 6, truth);
  assert.deepEqual(log.map((x) => x.quiet), [null, null, 2, 3, 4, 5], 'noon of each day: 12 h, 36 h (the grace), 60 h, …');
  assert.deepEqual(log.map((x) => Math.round(x.affection * 100) / 100), [82, 82, 79.84, 77.68, 75.52, 73.36]);
  assert.equal(rel.targets.user.lastContactAt, iso(T0), 'never a message');
  assert.equal(maxGain, 0, 'no warmth');
});

test('relationships (review HIGH-2): a stuck answer (the example echoed, or 0 forever) is never an endless conversation', () => {
  const p = profile({ relationshipType: 'partner' });
  assert.doesNotMatch(SCENE_QUESTION.split('Example:')[1], /last_from_person/, 'the example has no value to echo');
  for (const stuck of [1.5, 0, 3]) {
    const { rel, maxGain } = readings(p, 5, () => stuck);
    const last = Date.parse(rel.targets.user.lastContactAt);
    assert.ok(last <= T0 + 3 * H, `${stuck}: at most the messages of the first hours (${rel.targets.user.lastContactAt})`);
    assert.equal(maxGain, 0, `${stuck}: no warmth`);
    assert.ok(Date.parse(rel.targets.user.contactReadAt) <= T0 + 3.25 * H, `${stuck}: stuck readings are unknown, not readings`);
    assert.equal(closeBondPresent(rel, T0 + 5 * H), false, `${stuck}: the person is not "together" for days`);
    assert.equal(rel.targets.user.affection, 82, `${stuck}: unknown never cools`);
  }
  // A real conversation with a constant "0" is believed for up to 3 h.
  let rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  rel = chat(rel, p, T0, 2.5);
  assert.equal(closeBondPresent(rel, T0 + 2.5 * H), true);
});

test('relationships (review MEDIUM-2): noisy answers (low by 0–30 %, a stray 0 in 2 %) neither reset the absence nor warm', () => {
  const p = profile({ relationshipType: 'partner' });
  const clean = readings(p, 6, truth).log;
  for (const seed of [1, 7, 42]) {
    let x = seed;
    const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    const noisy = readings(p, 6, (h) => (rnd() < 0.02 ? 0 : h * (1 - 0.3 * rnd())));
    assert.deepEqual(noisy.log.map((y) => y.affection), clean.map((y) => y.affection), `seed ${seed}: cooling on time`);
    assert.deepEqual(noisy.log.slice(2).map((y) => y.quiet), [2, 3, 4, 5], `seed ${seed}: the note's days`);
    assert.equal(noisy.rel.targets.user.lastContactAt, iso(T0), `seed ${seed}: the absence is not reset`);
    assert.equal(noisy.maxGain, 0, `seed ${seed}: no warmth`);
  }
  // A single stray "0" is a candidate (the note waits), dropped at the next reading that disagrees.
  let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
  rel.targets.user.lastContactAt = iso(T0);
  rel = readAt(rel, p, T0 + 50 * H, 50);
  rel = readAt(rel, p, T0 + 50.25 * H, 0);
  assert.ok(rel.targets.user.pending);
  assert.equal(relationshipEntry(rel, p, new Date(T0 + 50.25 * H), 'UTC').quietDays, null, 'a note never goes out while the person may be back');
  rel = readAt(rel, p, T0 + 50.5 * H, 40);
  assert.equal(rel.targets.user.pending, null);
  assert.equal(rel.targets.user.lastContactAt, iso(T0));
  assert.equal(relationshipEntry(rel, p, new Date(T0 + 50.5 * H), 'UTC').quietDays, 2);
  // That stray is one slip: the Kin stays trusted (a truthful Kin off now and then is not punished).
  assert.ok(rel.targets.user.noise < NOISE_UNTRUST && !rel.targets.user.untrusted);
  // Three readings in a row that agree on a message an hour ago confirm it; two do not.
  rel.targets.user.noise = 0;
  rel = readAt(rel, p, T0 + 52 * H, 1);
  rel = readAt(rel, p, T0 + 52.25 * H, 1.5);
  assert.equal(rel.targets.user.lastContactAt, iso(T0), 'two readings: not yet');
  rel = readAt(rel, p, T0 + 52.5 * H, 1.5);
  assert.equal(rel.targets.user.lastContactAt, iso(T0 + 51 * H));
});

test('relationships: "none" only dates an unknown contact at the edge of the visible chat; it never warms', () => {
  const p = profile({ relationshipType: 'partner' });
  let rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  const at = new Date(T0 + 10 * H);
  rel = absorbContact(rel, contactAt({ none: true }, at), { profile: p, tz: 'UTC' });
  assert.equal(rel.targets.user.lastContactAt, iso(T0 + 10 * H - 48 * H));
  assert.equal(rel.targets.user.contactReadAt, at.toISOString());
  const later = new Date(T0 + 30 * H);
  rel = absorbContact(rel, contactAt({ none: true }, later), { profile: p, tz: 'UTC' });
  assert.equal(rel.targets.user.lastContactAt, iso(T0 + 10 * H - 48 * H), 'a known contact is not moved by "none"');
  // A contact older than the one known changes nothing; a reading later than its message is required.
  const older = absorbContact(rel, { lastAt: iso(T0 - 100 * H), readAt: iso(T0 + 31 * H), none: false }, { profile: p, tz: 'UTC' });
  assert.equal(older.targets.user.lastContactAt, rel.targets.user.lastContactAt);
  const bad = absorbContact(rel, { lastAt: iso(T0 + 40 * H), readAt: iso(T0 + 31 * H), none: false }, { profile: p, tz: 'UTC' });
  assert.equal(bad.targets.user.lastContactAt, rel.targets.user.lastContactAt);
});

test('mood: last_from_person is read robustly, kept apart from the mood, and unknown when missing or garbage', () => {
  const base = { mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea' };
  const read = (x) => readMood(JSON.stringify({ ...base, ...x }));
  assert.deepEqual(read({}).contact, null);
  assert.deepEqual(read({ last_from_person: 3 }).contact, { hours: 3 });
  assert.deepEqual(read({ last_from_person: 2.3 }).contact, { hours: 2.5 });
  assert.deepEqual(read({ last_from_person: 0 }).contact, { hours: 0 });
  assert.deepEqual(read({ last_from_person: '4' }).contact, { hours: 4 });
  assert.deepEqual(read({ last_from_person: 'None ' }).contact, { none: true });
  assert.deepEqual(read({ last_from_person: 200 }).contact, { none: true }, 'past the visible chat: its edge, never a message');
  for (const g of [-1, 'soon', '', null, true, {}, [], '3 hours', '1e3']) assert.equal(read({ last_from_person: g }).contact, null, JSON.stringify(g));
  assert.deepEqual(read({ last_from_person: 'garbage' }).mood, base, 'the mood still reads');
  assert.equal(Object.prototype.hasOwnProperty.call(read({ last_from_person: 1 }).mood, 'last_from_person'), false);
  assert.equal(readContact(Object.create({ last_from_person: 3 })), null, 'own key only');
  assert.equal(readMood('{"mood":"constructor","intensity":3}').ok, false, 'a prototype key is not a mood');
  assert.equal(readMood('{"mood":"fine","about":"toString"}').mood.about, 'nothing in particular');
  const at = new Date(T0);
  assert.deepEqual(contactAt({ hours: 1.5 }, at), { lastAt: iso(T0 - 1.5 * H), readAt: iso(T0), none: false });
  assert.equal(contactAt(null, at), null);
});

test('Template 2 (the scene read): asks last_from_person and last_msg, and is the one in the spec (section 10.2), word for word', async () => {
  const { readFileSync } = await import('node:fs');
  const spec = readFileSync(new URL('../docs/especificacao-weak.md', import.meta.url), 'utf8');
  const block = spec.split('### 10.2 Template')[1].split('```')[1].trim();
  assert.equal(SCENE_QUESTION, block);
  assert.match(SCENE_QUESTION, /"last_from_person"/);
  assert.match(SCENE_QUESTION, /"last_msg"/);
  assert.ok(SCENE_QUESTION.length < 8000);
});

test('relationships: gestures by love language and vulnerability, the daily caps, and no trust while a hurt is unrepaired', () => {
  const p = profile({ relationshipType: 'partner', loveLanguage: 'acts_of_service', loveLanguage2: 'words' });
  const at = new Date(T0);
  const base = ensureRelationships(null, p, at, 'UTC');
  const gain = (opts) => applyGesture(base, 'user', { at, profile: p, ...opts }).targets.user;
  const k = 1 - 0.5 * 0.82;
  near(gain({ language: 'acts_of_service' }).affection, 82 + 3 * 1.6 * k);
  near(gain({ language: 'words' }).affection, 82 + 3 * 1.3 * k);
  near(gain({ language: 'gifts' }).affection, 82 + 3 * k);
  near(gain({ language: 'acts_of_service', vulnerable: true }).affection, 82 + 3 * 1.6 * 1.4 * k);
  near(gain({ language: 'gifts' }).trust, 80.8);
  near(gain({ language: 'acts_of_service', vulnerable: true }).trust, 80 + 2.5 * 1.4);
  near(gain({ language: 'gifts', vulnerable: true }).trust, 80.8, 1e-9, 'vulnerable but not in a love language: the small step');
  near(gain({ size: 'small' }).affection, 82 + 1.5 * k);
  near(gain({ size: 'constructor' }).affection, 82 + 3 * k, 1e-9, 'an unknown size is medium');
  let r = base;
  for (let i = 0; i < 10; i += 1) r = applyGesture(r, 'user', { size: 'meaningful', language: 'acts_of_service', vulnerable: true, at, profile: p });
  near(r.targets.user.trust, 84, 1e-9, 'trust: at most 4 a day');
  near(r.targets.user.affection, 82 + 14, 1e-9, 'vulnerable: at most 14 a day');
  let n = base;
  for (let i = 0; i < 10; i += 1) n = applyGesture(n, 'user', { size: 'meaningful', language: 'gifts', at, profile: p });
  near(n.targets.user.affection, 92, 1e-9, 'at most 10 a day');
  const next = applyGesture(n, 'user', { size: 'meaningful', at: new Date(T0 + 24 * H), profile: p });
  assert.ok(next.targets.user.affection > 92, 'a new day, a new cap');
  const hurt = applyHurt(base, 'user', { severity: 'moderate', at, profile: p });
  const after = applyGesture(hurt, 'user', { language: 'acts_of_service', at: new Date(T0 + H), profile: p });
  assert.equal(after.targets.user.trust, hurt.targets.user.trust, 'no trust while the hurt is unrepaired');
  assert.equal(loveMult(p, 'constructor'), 1);
  assert.equal(loveMult(profile({ loveLanguage: 'words', loveLanguage2: 'words' }), 'words'), 1.6);
  assert.deepEqual(applyGesture(base, 'npc:nobody', { at, profile: p }), base, 'an unknown target: nothing');
});

test('relationships: vulnerability (cross rule 4) is ill at a peak or the flu, cramps, a late period or a told pregnancy', () => {
  assert.equal(vulnerableNow({}), false);
  assert.equal(vulnerableNow({ health: { condition: 'flu', stage: 'start' } }), true);
  assert.equal(vulnerableNow({ health: { condition: 'cold', stage: 'peak' } }), true);
  assert.equal(vulnerableNow({ health: { condition: 'cold', stage: 'recovery' } }), false);
  assert.equal(vulnerableNow({ health: { condition: 'headache', stage: 'peak' } }), false);
  assert.equal(vulnerableNow({ cycle: { phase: 'period', cramps: 1 } }), true);
  assert.equal(vulnerableNow({ cycle: { phase: 'period', cramps: 0 } }), false);
  assert.equal(vulnerableNow({ cycle: { phase: 'late' } }), true);
  assert.equal(vulnerableNow({ cycle: { phase: 'pregnant', pregnancy: { told: false } } }), false, 'never an untold pregnancy');
  assert.equal(vulnerableNow({ cycle: { phase: 'pregnant', pregnancy: { told: true } } }), true);
  // Coldness while vulnerable weighs × 1.4 on trust.
  const p = profile({ relationshipType: 'partner' });
  const base = ensureRelationships(null, p, new Date(T0), 'UTC');
  const at = new Date(T0);
  near(80 - applyHurt(base, 'user', { severity: 'mild', vulnerable: true, at, profile: p }).targets.user.trust, 4 * 1.4);
});

test('relationships (review LOW): jealousy uses the spec\'s trait (0.7 / 1 / 1.4) × type, only on jealousy triggers', () => {
  const at = new Date(T0);
  const drop = (type, jealousy, kind = 'jealousy', affection = null) => {
    const p = profile({ relationshipType: type, jealousy });
    const base = ensureRelationships(null, p, at, 'UTC');
    if (affection !== null) base.targets.user.affection = affection;
    return base.targets.user.trust - applyHurt(base, 'user', { kind, severity: 'mild', at, profile: p }).targets.user.trust;
  };
  near(drop('partner', 'secure'), 4 * 0.7);
  near(drop('partner', 'normal'), 4);
  near(drop('partner', 'jealous'), 4 * 1.4);
  near(drop('married', 'jealous'), 4 * 1.4);
  near(drop('crush', 'jealous'), 4 * 1.3 * 1.4);
  near(drop('acquaintance', 'normal'), 4 * 0.5);
  for (const t of ['friend', 'close_friend', 'family']) assert.equal(drop(t, 'jealous'), 0, `${t}: romantic jealousy is off`);
  near(drop('ex', 'normal'), 4 * 0.5, 1e-9, 'an ex with affection left: residual');
  assert.equal(drop('ex', 'normal', 'jealousy', 20), 0, 'an ex without affection: none');
  near(drop('partner', 'jealous', 'hurt'), 4, 1e-9, 'a hurt that is not jealousy: the trait does not apply');
  near(drop('friend', 'jealous', 'hurt'), 4);
});

test('relationships (review MEDIUM-3 and LOWs): a hurt lowers the absence ceiling; contacts and the gain day only move forward', () => {
  const p = profile({ relationshipType: 'partner' });
  const { rel } = absent(p, 6);
  const cooled = rel.targets.user.affection;
  const hurt = applyHurt(rel, 'user', { severity: 'mild', at: new Date(T0 + 6 * 24 * H + H), profile: p });
  near(hurt.targets.user.affection, cooled - 3);
  near(hurt.targets.user.ceiling, 82 - 3, 1e-9, 'max(affection, ceiling − the drop)');
  const severe = applyHurt(rel, 'user', { severity: 'severe', at: new Date(T0 + 6 * 24 * H + H), profile: p });
  near(severe.targets.user.ceiling, 82 - 18);
  // Talking still restores the absence part, up to the lowered ceiling.
  let back = hurt;
  for (let d = 7; d < 12; d += 1) back = chat(away(back, p, T0 + d * 24 * H + 11 * H), p, T0 + d * 24 * H + 12 * H, 2.5);
  near(back.targets.user.affection, 79);
  // A gesture or hurt dated before the last contact does not move it back.
  const known = ensureRelationships(null, p, new Date(T0), 'UTC');
  known.targets.user.lastContactAt = iso(T0 + 10 * H);
  assert.equal(applyGesture(known, 'user', { at: new Date(T0 + 5 * H), profile: p }).targets.user.lastContactAt, iso(T0 + 10 * H));
  assert.equal(applyHurt(known, 'user', { severity: 'mild', at: new Date(T0 + 5 * H), profile: p }).targets.user.lastContactAt, iso(T0 + 10 * H));
  assert.equal(applyGesture(known, 'user', { at: new Date(T0 + 11 * H), profile: p }).targets.user.lastContactAt, iso(T0 + 11 * H));
  // The gain day never goes back: a gesture dated before midnight after today's started counts in today's cap.
  let g = ensureRelationships(null, p, new Date(T0), 'UTC');
  for (let i = 0; i < 6; i += 1) g = applyGesture(g, 'user', { size: 'meaningful', at: new Date(T0 + 24 * H + 60000), profile: p });
  near(g.targets.user.affectionGain, 10);
  const late = applyGesture(g, 'user', { size: 'meaningful', at: new Date(T0 + 24 * H - 60000), profile: p });
  assert.equal(late.targets.user.gainDay, '2026-03-02');
  near(late.targets.user.affectionGain, 10, 1e-9, 'the cap is not reset');
});

test('relationships: an unresolved hurt, one repair per 24 h, and its fading by forgiveness', () => {
  const at = (h) => new Date(T0 + h * H);
  for (const [trait, keep, step, decay] of [['forgiving', 0.55, 4, 18], ['normal', 0.65, 3, 12], ['holds-grudges', 0.8, 1.5, 7]]) {
    const p = profile({ relationshipType: 'partner', forgiveness: trait });
    let rel = ensureRelationships(null, p, at(0), 'UTC');
    rel = applyHurt(rel, 'user', { severity: 'severe', summary: 'lied about   the trip', at: at(1), profile: p });
    const h = rel.targets.user.unresolvedHurt;
    assert.deepEqual(h, { summary: 'lied about the trip', severity: 80, repaired: false, lastRepairAt: null });
    const trust = rel.targets.user.trust;
    let r = applyRepair(rel, 'user', { at: at(1.25), profile: p });
    assert.equal(r.counted, true);
    assert.equal(r.rel.targets.user.unresolvedHurt.severity, Math.round(80 * keep * 10) / 10);
    near(r.rel.targets.user.trust, trust + step);
    const twice = applyRepair(r.rel, 'user', { at: at(1.5), profile: p });
    assert.equal(twice.counted, false, `${trait}: one repair per 24 h`);
    const tomorrow = applyRepair(r.rel, 'user', { at: at(25.25), profile: p });
    assert.equal(tomorrow.counted, true);
    // Fading: repaired, by the trait's decay a day, gone under 15.
    let s = r.rel;
    s = stepRelationshipsDay(s, { profile: p, day: '2026-03-02', atMs: T0 + 24 * H });
    assert.equal(s.targets.user.unresolvedHurt.severity, Math.round((80 * keep - decay) * 10) / 10);
    let days = 1;
    while (s.targets.user.unresolvedHurt && days < 60) { days += 1; s = stepRelationshipsDay(s, { profile: p, day: dayKey(new Date(T0 + days * 24 * H), 'UTC'), atMs: T0 + days * 24 * H }); }
    assert.ok(days < 60, `${trait}: the repaired hurt clears`);
  }
  // Unrepaired, a grudge holds for weeks.
  const g = profile({ relationshipType: 'partner', forgiveness: 'holds-grudges' });
  let u = applyHurt(ensureRelationships(null, g, at(0), 'UTC'), 'user', { severity: 'severe', at: at(1), profile: g });
  for (let d = 1; d <= 30; d += 1) u = stepRelationshipsDay(u, { profile: g, day: dayKey(at(d * 24), 'UTC'), atMs: T0 + d * 24 * H });
  assert.equal(u.targets.user.unresolvedHurt.severity, 80 - 30 * 1.5);
  assert.equal(applyRepair(ensureRelationships(null, g, at(0), 'UTC'), 'user', { at: at(1), profile: g }).counted, false, 'nothing to repair');
});

test('relationships: the somatic shock (cross rule 5) on sleep, Mental, Hunger and Desire, for 60 h, at most once in 14 days', () => {
  const p = profile({ relationshipType: 'partner' });
  const at = (h) => new Date(T0 + h * H);
  let rel = ensureRelationships(null, p, at(0), 'UTC');
  rel = applyHurt(rel, 'user', { severity: 'severe', at: at(1), profile: p });
  assert.equal(rel.shock.count, 1);
  assert.equal(shockActive(rel, T0 + 60 * H), true);
  assert.equal(shockActive(rel, T0 + 61 * H), false);
  const m = (h, extra = {}) => ({ asleep: false, sleepQuality: 1, values: {}, health: null, phase: null, profile: p, state: { relationships: rel, ...extra }, at: at(h) });
  near(rateOf('hunger', m(10)).perHour, -7);
  near(rateOf('hunger', m(70)).perHour, -10);
  near(rateOf('desire', m(10)).perHour, -3 * 1.15 * 0.5, 1e-6);
  assert.ok(rateOf('desire', m(10)).factors.some((f) => f.label === 'After a hard blow'));
  near(mentalBodyFactor(m(10), T0 + 10 * H), 1 + 0.9 * (1 - Math.exp(-0.3 / 0.9)));
  near(mentalBodyFactor(m(70), T0 + 70 * H), 1);
  assert.equal(bedtimeQuality({ profile: p, at: at(10), shock: true }), 0.85);
  assert.equal(bedtimeQuality({ profile: p, at: at(10) }), 1);
  // A bedtime inside the shock sleeps worse (through simulate).
  const sim = simulate({ values: { energy: 50 }, state: { ...emptyEngine(), relationships: rel }, from: at(20), to: at(24), profile: profile({ relationshipType: 'partner', sleepFrom: '22:00', sleepTo: '06:00' }), tz: 'UTC' });
  assert.equal(sim.state.sleepQuality, 0.85);
  // Cooldown: another blow 5 days later does not start a second; after 14 days it does.
  const again = applyHurt(rel, 'user', { severity: 'severe', at: at(5 * 24), profile: p });
  assert.equal(again.shock.count, 1);
  const later = applyHurt(again, 'user', { severity: 'severe', at: at(15 * 24), profile: p });
  assert.equal(later.shock.count, 2);
  // Not in a new bond; a moderate hurt (14) is not a shock.
  const fresh = profile({ relationshipType: 'partner', relationshipSince: '2026-02-20' });
  assert.equal(applyHurt(ensureRelationships(null, fresh, at(0), 'UTC'), 'user', { severity: 'severe', at: at(1), profile: fresh }).shock, null);
  assert.equal(applyHurt(ensureRelationships(null, p, at(0), 'UTC'), 'user', { severity: 'moderate', at: at(1), profile: p }).shock, null);
  // A breakup: an ex, with the shock past `new`.
  const broke = applyBreakup(ensureRelationships(null, p, at(0), 'UTC'), 'user', { at: at(2), profile: p });
  assert.equal(broke.targets.user.type, 'ex');
  assert.equal(broke.shock.count, 1);
  assert.equal(applyBreakup(ensureRelationships(null, fresh, at(0), 'UTC'), 'user', { at: at(2), profile: fresh }).shock, null);
  // The story's ex stays an ex until the person edits the profile.
  const kept = ensureRelationships(broke, p, at(3), 'UTC');
  assert.equal(kept.targets.user.type, 'ex');
});

test('relationships: Solitude drains × 0.6 with a solid bond, the person here (a message in 45 min) and no tension', () => {
  const p = profile({ relationshipType: 'partner' });
  const now = T0 + 10 * H;
  const rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  rel.targets.user.lastContactAt = iso(now - 10 * 60000);
  const m = (state, r = rel) => ({ asleep: false, sleepQuality: 1, values: {}, health: null, phase: null, profile: p, state: { lastChatActivityAt: iso(now), socialMode: 'in_person', socialTone: 'warm', relationships: r, ...state }, at: new Date(now) });
  near(rateOf('solitude', m({})).perHour, -8 * 0.6);
  near(rateOf('solitude', m({ intimateComfort: true })).perHour, -8 * 0.6, 1e-9, 'never on top of the close comfort');
  near(rateOf('solitude', m({ socialTone: 'tense' })).perHour, -12);
  near(rateOf('solitude', m({ socialMode: 'group' })).perHour, -8 * 1.6);
  const away = structuredClone(rel);
  away.targets.user.lastContactAt = iso(now - 2 * H);
  near(rateOf('solitude', m({}, away)).perHour, -8);
  const cool = structuredClone(rel);
  cool.targets.user.trust = 59;
  near(rateOf('solitude', m({}, cool)).perHour, -8);
  assert.equal(closeBondPresent(null, now), false);
});

test('cross rule 3: a painkiller eases a headache\'s and the flu\'s Mental strain and the cramps\', together, for 5 h', () => {
  const p = profile({ cycle: true, symptoms: 'intense' });
  const state = {};
  takePainkiller(state, new Date(T0));
  assert.equal(state.painkillerUntil, iso(T0 + 5 * H));
  const f = (health, phase, s) => mentalBodyFactor({ values: {}, health, phase, profile: p, state: s }, T0 + H);
  const curve = (sum) => 1 + 0.9 * (1 - Math.exp(-sum / 0.9));
  near(f({ condition: 'headache', stage: 'peak' }, null, {}), curve(0.35));
  near(f({ condition: 'headache', stage: 'peak' }, null, state), curve(0.175));
  near(f({ condition: 'flu', stage: 'peak' }, null, state), curve(0.2));
  near(f({ condition: 'cold', stage: 'peak' }, null, state), curve(0.15), 1e-9, 'a cold is not eased');
  const cramps = f(null, 'period_heavy', {});
  const eased = f(null, 'period_heavy', state);
  assert.ok(eased < cramps, 'cramps eased');
  near(mentalBodyFactor({ values: {}, health: { condition: 'headache', stage: 'peak' }, phase: null, profile: p, state }, T0 + 6 * H), curve(0.35), 1e-9, 'after 5 h');
});

test('relationships: the profile migrates relation, normalizes its new fields, and the record ignores prototype keys', () => {
  assert.equal(profile({ relation: 'other' }).relationshipType, 'acquaintance');
  assert.equal(profile({ relation: 'partner' }).relationshipType, 'partner');
  assert.equal(profile({ relation: 'family' }).relationshipType, 'family');
  assert.equal(profile({ relation: 'friend' }).relationshipType, 'friend');
  assert.equal(profile({ relation: 'constructor' }).relationshipType, 'friend');
  assert.equal(profile({ relation: 'partner', relationshipType: 'married' }).relationshipType, 'married');
  assert.equal(profile({}).relationshipType, 'friend');
  assert.equal(Object.prototype.hasOwnProperty.call(profile({ relation: 'partner' }), 'relation'), false);
  assert.equal(profile({ loveLanguage: 'words', loveLanguage2: 'words' }).loveLanguage2, 'none');
  assert.equal(profile({ relationshipSince: '2026-02-30' }).relationshipSince, null);
  assert.equal(profile({ relationshipSince: '2020-02-29' }).relationshipSince, '2020-02-29');
  assert.equal(profile({ jealousy: '__proto__', forgiveness: 'toString' }).jealousy, 'normal');
  const rel = normalizeRelationships(JSON.parse('{"targets":{"__proto__":{"type":"partner"},"constructor":{"type":"friend"},"user":{"type":"partner","seededAt":"2026-03-01T00:00:00.000Z","affection":"70","trust":500,"ceiling":60,"affectionGain":99}},"shock":{"until":"x"}}'));
  assert.deepEqual(Object.keys(rel.targets), ['user']);
  assert.equal(rel.targets.user.trust, 100);
  assert.equal(rel.targets.user.ceiling, null, 'a ceiling not above affection is no ceiling');
  assert.equal(rel.targets.user.affectionGain, 14);
  assert.equal(rel.shock, null);
  assert.equal(normalizeRelationships('nope'), null);
  // The LRU keeps 12, never dropping the person.
  let r = ensureRelationships(null, profile(), new Date(T0), 'UTC');
  for (let i = 0; i < 20; i += 1) r = touchTarget(r, `npc:p${i}`, { at: new Date(T0 + i * H) }).rel;
  assert.equal(Object.keys(r.targets).length, MAX_TARGETS);
  assert.ok(r.targets.user);
  assert.ok(r.targets['npc:p19'] && !r.targets['npc:p0']);
});

test('relationships: editing the type or the date re-seeds, keeps the calendar, and produces no note by itself', () => {
  const p = profile({ relationshipType: 'friend' });
  let rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  rel.targets.user.lastContactAt = iso(T0);
  rel.targets.user.affection = 40;
  rel.targets.user.ceiling = 65;
  const now = T0 + 3 * 24 * H;
  rel.targets.user.contactReadAt = iso(now - 0.5 * H);
  const same = ensureRelationships(rel, p, new Date(now), 'UTC');
  assert.equal(same.targets.user.affection, 40, 'no edit: no re-seed');
  const q = profile({ relationshipType: 'partner' });
  const edited = ensureRelationships(rel, q, new Date(now), 'UTC');
  assert.equal(edited.targets.user.affection, 82);
  assert.equal(edited.targets.user.trust, 80);
  assert.equal(edited.targets.user.ceiling, null);
  assert.equal(edited.targets.user.lastContactAt, iso(T0));
  assert.equal(edited.targets.user.seededAt, iso(now));
  // 72 h without a message is past the partner's 36 h, but the bond starts again from the edit: no note yet.
  assert.equal(relationshipEntry(edited, q, new Date(now), 'UTC').quietDays, null);
  assert.equal(relationshipEntry(edited, q, new Date(now + 37 * H), 'UTC').quietDays, null, 'no reading in the last 2 h');
  edited.targets.user.contactReadAt = iso(now + 37 * H);
  assert.equal(relationshipEntry(edited, q, new Date(now + 37 * H), 'UTC').quietDays, 4);
  const dated = ensureRelationships(rel, profile({ relationshipType: 'friend', relationshipSince: '2010-01-01' }), new Date(now), 'UTC');
  assert.equal(dated.targets.user.trust, 69, 'a date re-seeds too (deep history: trust + 4)');
});

test('relationships note: the exact phrases, facts only, never a feeling or the bond', () => {
  const entry = (quietDays) => ({ type: 'partner', duration: 'established', affection: 20, trust: 10, band: 'breaking', quietDays, shock: true, hurt: true });
  assert.equal(relationshipsText(null), null);
  assert.equal(relationshipsText(entry(null)), null, 'below 60 with nothing of the calendar: still nothing');
  assert.equal(relationshipsText(entry(1)), "[relationships] Haven't spoken with the person in over a day.");
  assert.equal(relationshipsText(entry(5)), "[relationships] Haven't spoken with the person in 5 days.");
  for (const n of [1, 2, 5, 40]) assert.doesNotMatch(relationshipsText(entry(n)), /affection|trust|cool|shaken|love|miss|hurt|feel|lonely|bond|\d{2,}%/i);
  assert.equal(RELATIONSHIPS_KEY, 'relationships');
  assert.equal(RELATIONSHIPS_TTL_HOURS, 3);
  const now = new Date(T0);
  const first = relationshipsNote({ relationship: entry(3), note: null, now });
  assert.deepEqual(first, { text: "[relationships] Haven't spoken with the person in 3 days.", key: "[relationships] Haven't spoken with the person in 3 days.", changed: true });
  const note = { key: first.key, at: now.toISOString() };
  assert.equal(relationshipsNote({ relationship: entry(3), note, now: new Date(T0 + 2.4 * H) }), null);
  assert.deepEqual(relationshipsNote({ relationship: entry(3), note, now: new Date(T0 + 2.5 * H) }), { ...first, changed: false });
  assert.equal(relationshipsNote({ relationship: entry(4), note, now: new Date(T0 + H) }).changed, true);
  assert.equal(relationshipsNote({ relationship: entry(null), note, now: new Date(T0 + H) }), null);
});

test('relationships: the same bond however the runs are cut (long, 15 min, 6 h 11 min), UTC, São Paulo and across DST', () => {
  for (const tz of ['UTC', 'America/Sao_Paulo', 'America/New_York']) {
    for (const p of [profile({ relationshipType: 'partner', relationshipSince: '2026-02-25' }), profile({ relationshipType: 'friend', forgiveness: 'holds-grudges' })]) {
      const from = Date.parse('2026-02-27T15:00:00Z');
      const to = from + 16 * 24 * H;
      let rel = ensureRelationships(null, p, new Date(from - 24 * H), tz);
      rel = applyHurt(rel, 'user', { severity: 'severe', at: new Date(from - 2 * H), tz, profile: p });
      rel.targets.user.lastContactAt = iso(from - 3 * H);
      rel.targets.user.contactReadAt = iso(to); // a reading known through the whole span
      const start = { ...emptyEngine(), physical: seedPhysical(null, p, new Date(from)), relationships: rel };
      const cut = (step) => {
        let state = start;
        let values = { hunger: 70, energy: 70 };
        for (let t = from; t < to;) {
          const next = Math.min(to, t + step);
          ({ values, state } = simulate({ values, state, from: new Date(t), to: new Date(next), profile: p, tz, kinId: 'det' }));
          t = next;
        }
        return state.relationships;
      };
      const long = cut(9 * 24 * H);
      assert.deepEqual(cut(15 * 60000), long, `${tz} ${p.relationshipType}: 15 min = long`);
      assert.deepEqual(cut(6 * H + 11 * 60000), long, `${tz} ${p.relationshipType}: 6 h 11 min = long`);
      assert.ok(long.targets.user.affection < rel.targets.user.affection, 'it cooled');
    }
  }
});

test('relationships: a look ahead and a simulate without a Kin step nothing and save nothing', () => {
  const p = profile({ relationshipType: 'partner' });
  const rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  rel.targets.user.lastContactAt = iso(T0);
  rel.targets.user.contactReadAt = iso(T0 + 30 * 24 * H);
  const state = { ...emptyEngine(), relationships: rel, day: '2026-03-01' };
  const copy = structuredClone(state);
  nextChanges({ values: { hunger: 60, energy: 60 }, state, now: new Date(T0 + 20 * H), profile: p, tz: 'UTC', health: null });
  assert.deepEqual(state, copy);
  const r = simulate({ values: { hunger: 60 }, state, from: new Date(T0 + 20 * H), to: new Date(T0 + 10 * 24 * H), profile: p, tz: 'UTC' });
  assert.deepEqual(r.state.relationships, rel, 'no Kin: nothing cools');
  assert.deepEqual(state, copy);
});

test('relationships: advance does not believe a contact, a shock or a painkiller from the future; a shock silences stiff', () => {
  const p = profile({ relationshipType: 'partner', activityLevel: 'sedentary' });
  const now = new Date(T0 + 100 * H);
  const rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  rel.targets.user.lastContactAt = iso(now.getTime() + 400 * 24 * H);
  rel.targets.user.contactReadAt = iso(now.getTime() + 400 * 24 * H);
  rel.shock = { until: iso(now.getTime() + 90 * 24 * H), cooldownUntil: iso(now.getTime() + 99 * 24 * H), count: 1 };
  const physical = { ...seedPhysical(null, p, new Date(T0)), movedAt: iso(now.getTime() - 70 * H) };
  const entry = normalizeEntry({ phase: 'tracking', needs: {}, engine: { ...emptyEngine(), at: iso(now.getTime() - 15 * 60000), physical, relationships: rel, painkillerUntil: iso(now.getTime() + 99 * H) }, contact: { lastAt: iso(now.getTime() + H), readAt: iso(now.getTime() + 2 * H) } });
  const out = advance(entry, { profile: p, tz: 'UTC', now, kinId: 'k1' });
  assert.equal(out.engine.relationships.targets.user.lastContactAt, null);
  assert.equal(out.engine.relationships.targets.user.contactReadAt, null);
  assert.equal(out.engine.relationships.shock, null);
  assert.equal(out.engine.painkillerUntil, null);
  assert.equal(out.physical.stiff, true, 'stiff without a shock');
  assert.deepEqual(out.relationship, { type: 'partner', duration: 'established', affection: 82, trust: 80, band: 'solid', quietDays: null, shock: false, hurt: false });
  // With a shock now (an acute rupture), stiff is not told (cross rule 6).
  const shocked = structuredClone(rel);
  shocked.targets.user.lastContactAt = null;
  shocked.targets.user.contactReadAt = null;
  shocked.shock = { until: iso(now.getTime() + 10 * H), cooldownUntil: iso(now.getTime() + 13 * 24 * H), count: 1 };
  const e2 = normalizeEntry({ phase: 'tracking', needs: {}, engine: { ...emptyEngine(), at: iso(now.getTime() - 15 * 60000), physical, relationships: shocked } });
  const o2 = advance(e2, { profile: p, tz: 'UTC', now, kinId: 'k1' });
  assert.equal(o2.physical.stiff, false);
  assert.equal(o2.relationship.shock, true);
});

/** A Kin tracked from the fake's clock, with the person writing until `quietFrom`, then away. */
async function program({ profile: prof = { relationshipType: 'partner' }, quietFrom = null } = {}) {
  const fake = fakeKindroid({ profile: prof });
  const mood = (extra) => JSON.stringify({ mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea', ...extra });
  fake.answers.mood = [() => {
    const now = fake.clock().getTime();
    if (quietFrom === null || now < quietFrom.at) return mood({ last_from_person: 0 });
    const h = (now - quietFrom.at) / H;
    return mood({ last_from_person: h > 48 ? 'none' : Math.round(h * 2) / 2 });
  }];
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  return { fake, run, mood };
}

test('relationships through the runs: contact is read with the mood; past the grace a calendar note, renewed, then let go', async () => {
  const quietFrom = { at: 0 };
  const { fake, run, mood } = await program({ quietFrom });
  assert.ok(fake.entry().contact, 'the first read gave a contact');
  assert.equal(fake.entry().relationship.type, 'partner');
  assert.equal(fake.entry().mood.mood, 'content');
  assert.equal(Object.prototype.hasOwnProperty.call(fake.entry().mood, 'last_from_person'), false, 'not part of the mood');
  quietFrom.at = fake.clock().getTime();
  const rel = [];
  let renewals = 0;
  // 84 h: past 72 h, the starts 90 min apart (Phase 4a: asleep, a light check every 2 h and the same note renewed
  // between them, so the note's renewals keep going at night too).
  for (let i = 0; i < 56; i += 1) {
    const before = fake.entry();
    fake.advance(90);
    fake.calls.length = 0;
    await run({ trigger: 'schedule' });
    const after = fake.entry();
    const told = fake.tells().filter((c) => c[2].key === 'relationships');
    for (const c of told) {
      rel.push(c[1]);
      assert.equal(c[2].ttl, 3);
      const keys = fake.tells().map((x) => x[2].key);
      assert.equal(keys[keys.length - 1], 'relationships', 'told last');
      if (fake.tells().length === 1 && before.engine.day === after.engine.day && before.engine.relationshipsNote && before.engine.relationshipsNote.key === c[1]) {
        assert.equal(after.tellsToday, before.tellsToday, 'a renewal is not a new note');
        renewals += 1;
      }
    }
    const hours = (fake.clock().getTime() - quietFrom.at) / H;
    if (hours <= 36) assert.equal(told.length, 0, `no note within the partner's grace (${hours} h)`);
  }
  assert.ok(rel.includes("[relationships] Haven't spoken with the person in over a day."));
  assert.ok(rel.includes("[relationships] Haven't spoken with the person in 2 days."));
  assert.ok(rel.includes("[relationships] Haven't spoken with the person in 3 days."));
  assert.ok(renewals >= 1);
  assert.ok(fake.entry().relationship.affection < 82, 'cooled');
  // The person writes again (review MEDIUM-1): in the very run that reads it, no note goes out (the live one is not
  // renewed: it lapses within 3 h) and the last one is let go; then talking warms back.
  const cooled = fake.entry().engine.relationships.targets.user.affection;
  const live = fake.entry().engine.relationshipsNote;
  assert.ok(live, 'a note is live');
  // The person chats: the newest message changes at every read (Phase 4a: the reads come every 15 min again).
  let sent = 0;
  fake.answers.mood = [() => mood({ last_from_person: 0, last_msg: { by: 'person', tail: `message number ${(sent += 1)}` } })];
  fake.at(new Date(Date.parse(live.at) + 2.6 * H).toISOString()); // past its renewal time
  // A read due at this start (asleep or not): without one, the same note would be renewed (re-review NEW-2).
  const due = fake.status();
  due.kins.k1.engine.scene = { ...due.kins.k1.engine.scene, mode: 'active', nextReadAt: null };
  fake.files.set('status.json', JSON.stringify(due));
  fake.calls.length = 0;
  await run({ trigger: 'schedule' });
  assert.deepEqual(fake.asks(), ['mood'], 'this start read the chat');
  assert.equal(fake.tells().filter((c) => c[2].key === 'relationships').length, 0, 'not renewed when the reading shows a message');
  assert.deepEqual(fake.entry().engine.relationshipsNote, live, 'a candidate message holds: the record stays as it was');
  for (let i = 0; i < 3; i += 1) { fake.advance(15); fake.calls.length = 0; await run({ trigger: 'schedule' }); assert.equal(fake.tells().filter((c) => c[2].key === 'relationships').length, 0); }
  assert.equal(fake.entry().engine.relationshipsNote, null, 'confirmed: the last note is let go');
  assert.ok(fake.entry().engine.relationships.targets.user.affection > cooled, 'warmed');
  assert.ok(fake.entry().engine.relationships.targets.user.affection <= 82);
  // Garbage contact: the mood still reads, the contact stays the last known.
  const known = fake.entry().contact;
  fake.answers.mood = [mood({ last_from_person: 'lately' })];
  fake.advance(15);
  await run({ trigger: 'schedule' });
  assert.equal(fake.entry().mood.cause, 'tea');
  assert.deepEqual(fake.entry().contact, known);
});

test('cross rule 6: an ordinary day says nothing on health, physical, relationships or cycle (body only on band changes)', async () => {
  const { fake, run } = await program({ profile: { relationshipType: 'partner', activityLevel: 'normal' } });
  fake.calls.length = 0;
  for (let i = 0; i < 16; i += 1) { fake.advance(90); await run({ trigger: 'schedule' }); }
  const keys = new Set(fake.tells().map((c) => c[2].key));
  for (const k of ['health', 'physical', 'relationships', 'cycle']) assert.equal(keys.has(k), false, k);
  const e = fake.entry();
  assert.equal(healthNote({ health: e.health, note: null, now: fake.clock() }), null);
  assert.equal(physicalNote({ physical: e.physical, note: null, now: fake.clock() }), null);
  assert.equal(cycleNote({ cycle: e.cycle, note: null, now: fake.clock() }), null);
  assert.equal(relationshipsNote({ relationship: e.relationship, note: null, now: fake.clock() }), null);
  assert.equal(e.relationship.band, 'solid');
  assert.equal(typeof bodyNote, 'function');
});

test('relationships (review LOW): the sample files have the new shape (no legacy relation)', async () => {
  const { readFileSync } = await import('node:fs');
  const raw = JSON.parse(readFileSync(new URL('../sample/settings.json', import.meta.url), 'utf8'));
  const p = raw.profiles['kin-bianca'];
  assert.equal(Object.prototype.hasOwnProperty.call(p, 'relation'), false);
  assert.deepEqual(normalizeProfile(p), { ...normalizeProfile(p), relationshipType: 'partner', relationshipSince: '2025-06-14', loveLanguage2: 'physical_touch' });
  const status = normalizeEntry(JSON.parse(readFileSync(new URL('../sample/status.json', import.meta.url), 'utf8')).kins['kin-bianca']);
  assert.equal(status.relationship.band, 'solid');
  assert.equal(status.contact.none, false);
});

/**
 * A misreporting Kin after a real 6-day absence (ceiling 82, affection 71.2): its answers every 15 min for 4 days
 * from `answer(i)` (null: the mood read failed). Presence time, the longest stretch, and the affection gained.
 */
function misreport(answer) {
  const p = profile({ relationshipType: 'partner' });
  let { rel } = absent(p, 6);
  const start = T0 + 6 * 24 * H + 30 * 60000;
  let presentH = 0;
  let stretch = 0;
  let longest = 0;
  let gained = 0;
  const gainedByDay = {};
  for (let i = 0; i < 4 * 96; i += 1) {
    const t = start + i * 15 * 60000;
    if (t % (24 * H) === 0) rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(t), 'UTC'), atMs: t });
    const before = rel.targets.user.affection;
    const a = answer(i);
    if (a !== null) rel = readAt(rel, p, t, a);
    const up = Math.max(0, rel.targets.user.affection - before);
    gained += up;
    gainedByDay[dayKey(new Date(t), 'UTC')] = (gainedByDay[dayKey(new Date(t), 'UTC')] || 0) + up;
    if (closeBondPresent(rel, t)) { presentH += 0.25; stretch += 0.25; longest = Math.max(longest, stretch); } else stretch = 0;
  }
  return { rel, presentH, longest, gained, gainedByDay };
}

test('relationships (re-review NEW-1): "just now" patterns cannot fake presence or warmth past one capped conversation', () => {
  let x = 3;
  const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const patterns = {
    'stuck 0': () => 0,
    '0, 0, 0.5 repeating': (i) => [0, 0, 0.5][i % 3],
    'alternating 0 / 0.5': (i) => (i % 2 ? 0.5 : 0),
    '0 with failures every 3 h': (i) => (i % 12 === 11 ? null : 0),
  };
  for (const [name, answer] of Object.entries(patterns)) {
    const m = misreport(answer);
    // Bound: one conversation, at most 2 h credited (and present at most 2 h + the 60 min window), never more.
    assert.ok(m.presentH <= 3.25, `${name}: present ${m.presentH} h in 4 days`);
    assert.ok(m.gained <= 10 + 1e-9, `${name}: gained ${m.gained}`);
    assert.ok(!m.rel.targets.user.talk || m.rel.targets.user.talk.creditH <= 2, `${name}: credited too much`);
  }
  // Random 0–1 h: "1 h ago" shows the person stopped, so conversations can restart; each one stays capped, warmth
  // stays within the daily cap and never passes the ceiling.
  const r = misreport(() => rnd());
  assert.ok(r.longest <= 3.25, `random: longest presence ${r.longest} h`);
  for (const [day, g] of Object.entries(r.gainedByDay)) assert.ok(g <= 10 + 1e-9, `random ${day}: ${g}`);
  assert.ok(r.rel.targets.user.affection <= 82);
  // A real person (talk, a reading showing them away for an hour, talk again) still gets two conversations.
  const p = profile({ relationshipType: 'partner' });
  let rel = ensureRelationships(null, p, new Date(T0), 'UTC');
  rel = chat(rel, p, T0, 1.5);
  rel = away(rel, p, T0 + 3 * H);
  rel = chat(rel, p, T0 + 3.25 * H, 1);
  assert.equal(closeBondPresent(rel, T0 + 4.25 * H), true, 'the second conversation counts');
});

test('relationships (re-review NEW-4): a message just before midnight, confirmed after it, gives back that day\'s cooling', () => {
  const p = profile({ relationshipType: 'partner' });
  const base = () => {
    let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
    rel.targets.user.lastContactAt = iso(T0);
    for (let d = 1; d <= 3; d += 1) {
      rel = away(rel, p, T0 + d * 24 * H - 2 * H);
      rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(T0 + d * 24 * H), 'UTC'), atMs: T0 + d * 24 * H });
    }
    return away(rel, p, T0 + 4 * 24 * H - 2 * H);
  };
  const midnight = T0 + 4 * 24 * H;
  const step = (rel) => stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(midnight), 'UTC'), atMs: midnight });
  // Phase A: runs at 23:41 and 23:56, then midnight.
  let a = readAt(base(), p, midnight - 19 * 60000, 0);
  a = readAt(a, p, midnight - 4 * 60000, 0);
  assert.equal(a.targets.user.lastContactAt, iso(midnight - 19 * 60000));
  a = step(a);
  // Phase B: runs at 23:45, midnight (the day turns first), 00:00's reading confirms 23:45.
  let b = readAt(base(), p, midnight - 15 * 60000, 0);
  b = step(b);
  const cooled = b.targets.user.affection;
  b = readAt(b, p, midnight, 0);
  assert.equal(b.targets.user.lastContactAt, iso(midnight - 15 * 60000));
  assert.ok(b.targets.user.affection > cooled, 'the cooling is given back');
  assert.equal(b.targets.user.affection, a.targets.user.affection, 'both phases: the same affection');
  assert.equal(b.targets.user.ceiling, a.targets.user.ceiling);
});

test('relationships through the runs (re-review NEW-2): a stray "0.5" every other answer holds the note, never re-tells it', async () => {
  const count = async (stray) => {
    const quietFrom = { at: 0 };
    const { fake, run, mood } = await program({ quietFrom });
    quietFrom.at = fake.clock().getTime();
    let i = 0;
    fake.answers.mood = [() => {
      i += 1;
      const h = (fake.clock().getTime() - quietFrom.at) / H;
      return mood({ last_from_person: stray && i % 2 === 0 ? 0.5 : h > 48 ? 'none' : Math.round(h * 2) / 2 });
    }];
    const tells = [];
    let counted = 0;
    let renewals = 0;
    for (let k = 0; k < 64; k += 1) {
      const before = fake.entry();
      fake.advance(90);
      fake.calls.length = 0;
      await run({ trigger: 'schedule' });
      const after = fake.entry();
      for (const c of fake.tells().filter((x) => x[2].key === 'relationships')) {
        tells.push(c[1]);
        if (before.engine.relationshipsNote && before.engine.relationshipsNote.key === c[1]) renewals += 1;
      }
      if (before.engine.day === after.engine.day) counted += after.tellsToday - before.tellsToday - fake.tells().filter((x) => x[2].key !== 'relationships').length;
    }
    return { tells, counted, renewals, distinct: new Set(tells).size };
  };
  const honest = await count(false);
  const noisy = await count(true);
  // Phase 4a: a stray "0.5" read just before the Kin falls asleep keeps the chat "live" for one more read (then the
  // light checks), which can move a renewal of the same note one start earlier: one tell more at most, never a new note.
  assert.ok(noisy.tells.length <= honest.tells.length + 1, `noisy ${noisy.tells.length} vs honest ${honest.tells.length}`);
  assert.ok(noisy.tells.length - noisy.renewals <= honest.tells.length - honest.renewals, 'no more new notes than honest: any extra tell is a same-note renewal');
  assert.ok(noisy.distinct <= honest.distinct);
  assert.ok(noisy.counted <= honest.counted, `counted: noisy ${noisy.counted} vs honest ${honest.counted}`);
});

test('relationships through the runs (re-review NEW-3): a manual read merged after another save keeps its note and contact', async () => {
  const quietFrom = { at: 0 };
  const { fake, run } = await program({ quietFrom });
  quietFrom.at = fake.clock().getTime();
  for (let k = 0; k < 30; k += 1) { fake.advance(90); await run({ trigger: 'schedule' }); }
  // Let the live note age past its renewal, then a manual read whose mood answer waits while another save lands.
  const live = fake.entry().engine.relationshipsNote;
  assert.ok(live);
  fake.at(new Date(Date.parse(live.at) + 2.6 * H).toISOString());
  await run({ trigger: 'schedule' }); // the scheduled run at this cursor renews (or not) and reads
  const asking = Promise.withResolvers();
  const finish = Promise.withResolvers();
  fake.advance(1);
  const truthNow = () => Math.round(((fake.clock().getTime() - quietFrom.at) / H) * 2) / 2;
  const st = fake.status();
  st.kins.k1.engine.relationshipsNote = { key: live.key, at: new Date(Date.parse(live.at) - 3 * H).toISOString() }; // force a renewal due
  fake.files.set('status.json', JSON.stringify(st));
  const manual = runProgram({
    event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } }, kin: { ...fake.kin, async ask() { asking.resolve(); await finish.promise; return JSON.stringify({ mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea', last_from_person: truthNow() > 48 ? 'none' : truthNow() }); } },
    clock: fake.clock, retryAfterMs: 1,
  });
  await asking.promise;
  // Another save at the same cursor (a mood-only one), with an older reading.
  const other = fake.status();
  other.kins.k1.rev += 1;
  fake.files.set('status.json', JSON.stringify(other));
  fake.calls.length = 0;
  finish.resolve();
  assert.equal((await manual).ok, true);
  const told = fake.tells().filter((c) => c[2].key === 'relationships');
  assert.equal(told.length, 1, 'the manual read renewed the note');
  const e = fake.entry();
  assert.equal(e.engine.relationshipsNote.at, fake.clock().toISOString(), 'kept through the merge');
  assert.equal(e.engine.relationships.targets.user.contactReadAt, e.contact.readAt, 'its contact reading is taken in');
  fake.calls.length = 0;
  fake.advance(15);
  // Phase 4a: the next read (Update status: it always reads, even with the Kin asleep), where the note could go again.
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } });
  assert.deepEqual(fake.asks(), ['mood'], 'the next run read');
  assert.equal(fake.tells().filter((c) => c[2].key === 'relationships').length, 0, 'not re-told at the next run');
  // And at a scheduled run that reads (the read made due at once, whether the Kin is awake or asleep).
  const due = fake.status();
  due.kins.k1.engine.scene = { ...due.kins.k1.engine.scene, mode: 'active', nextReadAt: null };
  fake.files.set('status.json', JSON.stringify(due));
  fake.calls.length = 0;
  fake.advance(15);
  const beforeNote = fake.entry().engine.relationshipsNote;
  await run({ trigger: 'schedule' });
  assert.deepEqual(fake.asks(), ['mood'], 'the scheduled run read');
  // (This start falls past midnight, where the note's own text may change to the next day: that is a new note.)
  assert.equal(fake.tells().filter((c) => c[2].key === 'relationships' && c[1] === beforeNote.key).length, 0, 'not re-told at a scheduled run either');
});

/**
 * An honest Kin read every 15 min (the true age of the person's last message, as the parser rounds it), the day
 * stepping at midnight; the person writes every 10 min in `chats` ([start h, end h] from T0). At each reading: the
 * note's days, the affection, and per day whether a conversation was credited.
 */
function honest(chats, days) {
  const p = profile({ relationshipType: 'partner' });
  const msgs = [];
  for (const [a, b] of chats) for (let h = a; h <= b + 1e-9; h += 1 / 6) msgs.push(T0 + h * H);
  let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
  rel.targets.user.lastContactAt = iso(T0 - 2 * H);
  const quiet = [];
  const affection = [];
  const credited = {};
  for (let i = 1; i <= days * 96; i += 1) {
    const t = T0 + i * 15 * 60000;
    if (t % (24 * H) === 0) rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(t), 'UTC'), atMs: t });
    const last = msgs.filter((m) => m <= t).pop();
    const before = rel.targets.user.talk ? rel.targets.user.talk.creditH : 0;
    rel = readAt(rel, p, t, last === undefined ? 'none' : (t - last) / H);
    const after = rel.targets.user.talk ? rel.targets.user.talk.creditH : 0;
    if (after > before || (after > 0 && before > after)) credited[dayKey(new Date(t), 'UTC')] = true;
    quiet.push(relationshipEntry(rel, p, new Date(t), 'UTC').quietDays);
    affection.push(rel.targets.user.affection);
  }
  return { rel, quiet, affection, credited, lastMsg: msgs[msgs.length - 1] };
}

test('relationships (third review R-1): a chat longer than the credit does not jam the contact clock', () => {
  for (const longH of [4, 6]) {
    const chats = [[10, 10 + longH]];
    for (let d = 1; d <= 6; d += 1) chats.push([d * 24 + 10, d * 24 + 11]);
    const { rel, quiet, affection, credited, lastMsg } = honest(chats, 7);
    assert.ok(quiet.every((q) => q === null), `${longH} h: the note stays silent while the person chats daily`);
    assert.ok(affection.every((a) => a === 82), `${longH} h: no cooling`);
    for (let d = 1; d <= 6; d += 1) assert.ok(credited[dayKey(new Date(T0 + d * 24 * H), 'UTC')], `${longH} h: day ${d}'s conversation is credited`);
    assert.ok(Math.abs(Date.parse(rel.targets.user.lastContactAt) - lastMsg) <= 0.5 * H, `${longH} h: the last contact caught up with the last message`);
    assert.equal(rel.targets.user.talk.stopped, true);
  }
  // After the long chat, real silence: the last contact is the chat's end, so cooling starts on time from there.
  const { quiet } = honest([[10, 16]], 4);
  const firstNote = quiet.findIndex((q) => q !== null);
  const hoursAfterEnd = (firstNote + 1) * 0.25 - 16;
  assert.ok(hoursAfterEnd >= 35.5 && hoursAfterEnd <= 36.75, `the note starts at the 36 h grace from the chat’s end, within the half-hour rounding (${hoursAfterEnd} h)`);
});

test('relationships through the runs (third review R-2): two manual reads that tell the same note count it once', async () => {
  const quietFrom = { at: 0 };
  const { fake, run } = await program({ quietFrom });
  quietFrom.at = fake.clock().getTime();
  for (let k = 0; k < 30; k += 1) { fake.advance(90); await run({ trigger: 'schedule' }); }
  const live = fake.entry().engine.relationshipsNote;
  assert.ok(live);
  fake.advance(1);
  // The saved record holds an older text, so this read's note is a changed one (counted).
  const st = fake.status();
  st.kins.k1.engine.relationshipsNote = { key: '[relationships] an older text', at: live.at };
  fake.files.set('status.json', JSON.stringify(st));
  const asking = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const h = Math.round(((fake.clock().getTime() - quietFrom.at) / H) * 2) / 2;
  const manual = runProgram({
    event: { trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'read' } },
    kin: { ...fake.kin, async ask() { asking.resolve(); await finish.promise; return JSON.stringify({ mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'tea', last_from_person: h >= 48 ? 'none' : h }); } },
    clock: fake.clock, retryAfterMs: 1,
  });
  await asking.promise;
  // Another manual read at the same cursor already told (and counted) the same note.
  const other = fake.status();
  other.kins.k1.rev += 1;
  other.kins.k1.tellsToday += 1;
  other.kins.k1.engine.relationshipsNote = { key: live.key, at: fake.clock().toISOString() };
  fake.files.set('status.json', JSON.stringify(other));
  fake.calls.length = 0;
  finish.resolve();
  assert.equal((await manual).ok, true);
  assert.deepEqual(fake.tells().filter((c) => c[2].key === 'relationships').map((c) => c[1]), [live.key], 'this read told the same note');
  assert.equal(fake.entry().tellsToday, other.kins.k1.tellsToday, 'counted once');
  assert.equal(fake.entry().engine.relationshipsNote.key, live.key);
});

test('relationships (final review): cheap noisy answers can no longer stop cooling (10 and 30 days, seeded)', () => {
  const p = profile({ relationshipType: 'partner' });
  const cooledDays = (answer, days) => {
    let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
    rel.targets.user.lastContactAt = iso(T0);
    let cooled = 0;
    for (let i = 1; i <= days * 96; i += 1) {
      const t = T0 + i * 15 * 60000;
      if (t % (24 * H) === 0) {
        const before = rel.targets.user.affection;
        rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(t), 'UTC'), atMs: t });
        if (rel.targets.user.affection < before) cooled += 1;
      }
      rel = readAt(rel, p, t, answer((t - T0) / H, i));
    }
    return { cooled, rel };
  };
  const rng = (seed) => { let x = seed; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; };
  const patterns = {
    'random 0–1 h': (r) => () => r(),
    'random 0–2 h': (r) => () => 2 * r(),
    'honest, then random 0–1 h': (r) => (h) => (h < 24 ? h : r()),
    '1, 1, 0, 0 repeating': () => (h, i) => [1, 1, 0, 0][i % 4],
    'alternating 1 / 0': () => (h, i) => (i % 2 ? 0 : 1),
  };
  for (const days of [10, 30]) {
    const honestRun = cooledDays((h) => (h > 48 ? 'none' : h), days);
    assert.equal(honestRun.cooled, days - 1, `honest: cools every day past the grace (${days} days)`);
    for (const [name, make] of Object.entries(patterns)) {
      for (const seed of [1, 7, 42]) {
        const { cooled, rel } = cooledDays(make(rng(seed)), days);
        assert.ok(cooled >= honestRun.cooled - 2, `${name}, seed ${seed}, ${days} days: cooled ${cooled} vs honest ${honestRun.cooled}`);
        assert.ok(rel.targets.user.affection < 82);
      }
    }
  }
  // The honest Kin's half-hour rounding keeps three-in-a-row: a single message an hour before is confirmed.
  let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
  rel.targets.user.lastContactAt = iso(T0);
  const msg = T0 + 30 * H + 7 * 60000;
  for (let t = T0 + 29 * H; t <= T0 + 32 * H; t += 15 * 60000) rel = readAt(rel, p, t, t < msg ? (t - T0) / H : (t - msg) / H);
  assert.ok(Math.abs(Date.parse(rel.targets.user.lastContactAt) - msg) <= 0.25 * H, 'confirmed within the rounding');
});

test('relationships (reliability hysteresis): an honest Kin off by ±0.5 h in 1 % or 3 % of answers never cools a daily chat', () => {
  const p = profile({ relationshipType: 'partner' });
  for (const [rate, seed] of [[0.01, 1], [0.01, 7], [0.03, 1], [0.03, 42]]) {
    let x = seed;
    const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    const msgs = [];
    for (let d = 0; d < 30; d += 1) for (let m = 0; m <= 60; m += 10) msgs.push(T0 + d * 24 * H + 10 * H + m * 60000);
    let rel = ensureRelationships(null, p, new Date(T0 - 72 * H), 'UTC');
    rel.targets.user.lastContactAt = iso(T0);
    let maxNoise = 0;
    for (let i = 1; i <= 30 * 96; i += 1) {
      const t = T0 + i * 15 * 60000;
      if (t % (24 * H) === 0) rel = stepRelationshipsDay(rel, { profile: p, day: dayKey(new Date(t), 'UTC'), atMs: t });
      const last = msgs.filter((m) => m <= t).pop() ?? T0;
      let h = (t - last) / H;
      if (rnd() < rate) h = Math.max(0, h + (rnd() < 0.5 ? -0.5 : 0.5));
      rel = readAt(rel, p, t, h >= 48 ? 'none' : h);
      rel = normalizeRelationships(JSON.parse(JSON.stringify(rel))); // saved and read back each run
      maxNoise = Math.max(maxNoise, rel.targets.user.noise);
      assert.equal(relationshipEntry(rel, p, new Date(t), 'UTC').quietDays, null, `${rate} seed ${seed}: no note at ${iso(t)}`);
      assert.equal(rel.targets.user.untrusted, false, `${rate} seed ${seed}: trusted (noise ${rel.targets.user.noise})`);
    }
    assert.equal(rel.targets.user.affection, 82, `${rate} seed ${seed}: never cools`);
    assert.ok(maxNoise < NOISE_UNTRUST, `${rate} seed ${seed}: peak slip rate ${maxNoise}`);
  }
});
