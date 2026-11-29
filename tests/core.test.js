import test from 'node:test';
import assert from 'node:assert/strict';
import { bandOf, factOf, squaresOf, bandWords, moodLine, NEEDS } from '../src/core/needs.js';
import { normalizeSettings, normalizeStatus, normalizeProfile, PROFILE_DEFAULTS, profileOf } from '../src/core/state.js';
import { formatDuration, formatRate, formatUntil, formatClock, formatRelative } from '../src/core/format.js';
import { APP_VERSION } from '../src/core/constants.js';
import { SCENES } from '../dev/scenes.js';
import { readFileSync } from 'node:fs';

test('the bands: 50 and up is fine, 30 to 49 mild, 15 to 29 moderate, below 15 strong', () => {
  assert.deepEqual([100, 50, 49.6, 49, 30, 29, 15, 14, 0].map(bandOf), ['ok', 'ok', 'ok', 'mild', 'mild', 'moderate', 'moderate', 'strong', 'strong']);
  assert.equal(bandOf('broken'), 'strong'); // not a number: 0
  assert.equal(bandOf(250), 'ok');
});

test('each band of each need has its words, and the top band is never told', () => {
  assert.equal(factOf('hunger', 34), 'Hungry');
  assert.equal(factOf('bladder', 12), 'At the limit');
  assert.equal(factOf('energy', 27), 'Exhausted');
  assert.equal(factOf('social', 81), 'Fine');
  assert.equal(NEEDS.length, 8);
  for (const n of NEEDS) assert.equal(new Set(n.facts).size, 3, n.id);
  assert.deepEqual(bandWords('thirst').map((w) => w.text), ['Fine', 'Thirsty', 'Very thirsty', 'Dizzy with thirst']);
});

test('ten squares, one per ten points: the unfinished ten is a part-filled square', () => {
  assert.deepEqual(squaresOf(34), { full: 3, part: 4 });
  assert.deepEqual(squaresOf(50), { full: 5, part: 0 });
  assert.deepEqual(squaresOf(100), { full: 10, part: 0 });
  assert.deepEqual(squaresOf(-5), { full: 0, part: 0 });
});

test('the mood line names what it is about, and the person is "you"', () => {
  assert.equal(moodLine({ mood: 'irritated', about: 'someone else' }), 'Irritated, about someone else');
  assert.equal(moodLine({ mood: 'sad', about: 'the person' }), 'Sad, about you');
  assert.equal(moodLine({ mood: 'content', about: 'nothing in particular' }), 'Content');
});

test('settings: anything damaged falls back to the defaults', () => {
  assert.deepEqual(normalizeSettings('not json'), { v: 1, kinId: null, theme: 'warm', tz: 'UTC', tellBody: true, profiles: {} });
  const s = normalizeSettings({ kinId: 'k', theme: 'neon', tellBody: false, profiles: { k: { libido: 'extreme', hobbies: ['  Painting ', '', 3], cycleLength: 99, sleepFrom: '25:00', traits: ['neat', 'neat', 'flying'] } } });
  assert.equal(s.theme, 'warm');
  assert.equal(s.tellBody, false);
  const p = s.profiles.k;
  assert.equal(p.libido, PROFILE_DEFAULTS.libido);
  assert.deepEqual(p.hobbies, ['Painting']);
  assert.equal(p.cycleLength, 40);
  assert.equal(p.sleepFrom, '23:00');
  assert.deepEqual(p.traits, ['neat']);
  assert.deepEqual(profileOf(s, 'other'), normalizeProfile(null));
});

test('status: values are kept between 0 and 100, unknown needs and moods are dropped', () => {
  const s = normalizeStatus({ kins: { k: { name: 'Bia', needs: { hunger: { value: 140 }, thirst: { value: -3 }, hunger2: { value: 5 } }, mood: { mood: 'ecstatic' }, health: { condition: 'plague' } } } });
  const e = s.kins.k;
  assert.equal(e.phase, 'tracking');
  assert.equal(e.needs.hunger.value, 100);
  assert.equal(e.needs.thirst.value, 0);
  assert.equal(e.needs.hunger2, undefined);
  assert.equal(e.mood, null);
  assert.equal(e.health, null);
  assert.equal(normalizeStatus('{').kins && Object.keys(normalizeStatus('{').kins).length, 0);
});

test('every scene of the harness, and the sample files, read back without losing anything', () => {
  for (const scene of SCENES) {
    const { status, settings } = scene.build(Date.parse('2026-11-28T22:05:00Z'), 'UTC');
    const s = normalizeStatus(JSON.stringify(status));
    for (const [id, raw] of Object.entries(status.kins)) {
      const e = s.kins[id];
      assert.equal(Object.keys(e.needs).length, Object.keys(raw.needs || {}).length, `${scene.id}: ${id}`);
      if (raw.away) assert.equal(e.away.items.length, raw.away.items.length);
      if (raw.mood) assert.equal(e.mood.mood, raw.mood.mood);
    }
    normalizeSettings(JSON.stringify(settings));
  }
  const sample = normalizeStatus(readFileSync(new URL('../sample/status.json', import.meta.url), 'utf8'));
  assert.equal(sample.kins['kin-bianca'].needs.hunger.value, 34);
  assert.equal(sample.runVersion, APP_VERSION);
});

test('times and rates read the way the screen shows them', () => {
  assert.equal(formatDuration('2026-11-28T01:10:00Z', '2026-11-28T19:40:00Z'), '18 h 30 min');
  assert.equal(formatDuration('2026-11-28T01:10:00Z', '2026-11-28T01:55:00Z'), '45 min');
  assert.equal(formatRate(12), '12 / h');
  assert.equal(formatRate(6.5), '6.5 / h');
  const now = new Date('2026-11-28T22:05:00Z');
  assert.equal(formatUntil('2026-11-28T22:27:00Z', now), 'in about 20 min');
  assert.equal(formatUntil('2026-11-29T00:00:00Z', now), 'in about 2 h');
  assert.equal(formatClock('2026-11-28T22:05:00Z', { timeZone: 'UTC', now }), '10:05 PM');
  assert.equal(formatClock('2026-11-27T22:05:00Z', { timeZone: 'UTC', now }), 'Nov 27, 10:05 PM');
  assert.equal(formatClock('nope'), 'unknown time');
  assert.equal(formatRelative('2026-11-28T21:25:00Z', now), '40 minutes ago');
});
