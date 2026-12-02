import test from 'node:test';
import assert from 'node:assert/strict';
import { bandOf, factOf, squaresOf, bandWords, moodLine, NEEDS, uiVal, alcoholStateOf } from '../src/core/needs.js';
import { normalizeSettings, normalizeStatus, normalizeProfile, PROFILE_DEFAULTS, profileOf } from '../src/core/state.js';
import { formatDuration, formatRate, formatUntil, formatClock, formatRelative } from '../src/core/format.js';
import { APP_VERSION } from '../src/core/constants.js';
import { SCENES } from '../dev/scenes.js';
import { readFileSync } from 'node:fs';

test('the bands: 50 and up is fine, 30 to 49 mild, 15 to 29 moderate, below 15 strong', () => {
  assert.deepEqual([100, 50, 49.6, 49, 30, 29, 15, 14, 0].map(bandOf), ['ok', 'ok', 'ok', 'mild', 'mild', 'moderate', 'moderate', 'strong', 'strong']);
  assert.equal(bandOf('broken'), 'strong');
  assert.equal(bandOf(250), 'ok');
  assert.equal(uiVal(29.6), 30);
});

test('each band of each of the 10 needs has its words, plus alcohol and headache support', () => {
  assert.equal(factOf('hunger', 34), 'Hungry');
  assert.equal(factOf('bladder', 12), 'At the limit');
  assert.equal(factOf('energy', 27), 'Exhausted');
  assert.equal(factOf('social', 81), 'Fine');
  assert.equal(factOf('solitude', 20), 'Socially drained, needs alone time');
  assert.equal(factOf('mental', 10), "Mentally fried, can't focus or process much right now");
  assert.equal(NEEDS.length, 10);
  for (const n of NEEDS) assert.equal(new Set(n.facts).size, 3, n.id);
  assert.deepEqual(bandWords('thirst').map((w) => w.text), ['Fine', 'Thirsty', 'Very thirsty', 'Dizzy with thirst']);
  assert.equal(alcoholStateOf(0.5, false), 'Fine');
  assert.equal(alcoholStateOf(1.2, false), 'Buzzed');
  assert.equal(alcoholStateOf(2.4, false), 'Tipsy');
  assert.equal(alcoholStateOf(4.0, true), 'Drunk');
  assert.equal(alcoholStateOf(0.2, true), 'Hungover');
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

test('settings: damaged data falls back to defaults, legacy traits migrate, and impossible calendar dates are rejected', () => {
  // Phase 3 intentionally extends settings.json with runMode ('play') and dispatchIntervalMin (15).
  assert.deepEqual(normalizeSettings('not json'), { v: 1, kinId: null, theme: 'warm', tz: 'UTC', tellBody: true, scenePaused: false, runMode: 'play', dispatchIntervalMin: 15, profiles: {} });
  const s = normalizeSettings({
    kinId: 'k',
    theme: 'neon',
    tellBody: false,
    profiles: {
      k: {
        age: 150,
        libido: 'extreme',
        cycleLength: 99,
        lastPeriod: '2026-02-31',
        sleepFrom: '25:00',
        traits: ['big-eater', 'light-sleeper'],
      },
    },
  });
  assert.equal(s.theme, 'warm');
  assert.equal(s.tellBody, false);
  const p = s.profiles.k;
  assert.equal(p.age, 99);
  assert.equal(p.libido, PROFILE_DEFAULTS.libido);
  assert.equal(p.cycleLength, 40);
  assert.equal(p.lastPeriod, null, '2026-02-31 rejected by calendar round-trip');
  assert.equal(p.sleepFrom, '23:00');
  assert.equal(p.appetite, 'big-eater', 'migrated from legacy traits');
  assert.equal(p.sleepTrait, 'light-sleeper', 'migrated from legacy traits');
  assert.equal(p.hobbies, undefined);
  assert.equal(p.away, undefined);
  assert.equal(p.traits, undefined);
  assert.equal(normalizeProfile({ lastPeriod: '2024-02-29' }).lastPeriod, '2024-02-29');
  assert.equal(normalizeProfile({ lastPeriod: '2026-02-29' }).lastPeriod, null);
  assert.deepEqual(profileOf(s, 'other'), normalizeProfile(null));
});

test('status: values kept between 0 and 100, headache supported, 16 factors preserved, 1e6 engine precision', () => {
  const manyFactors = Array.from({ length: 14 }, (_, i) => ({ label: `F${i}`, value: '× 1' }));
  const s = normalizeStatus({
    kins: {
      k: {
        name: 'Bia',
        needs: { hunger: { value: 140, factors: manyFactors, lastChargedRank: 2 }, thirst: { value: -3 }, hunger2: { value: 5 } },
        mood: { mood: 'ecstatic' },
        health: { condition: 'headache', day: 1, days: 1, stage: 'peak' },
        engine: { values: { hunger: 49.1234567 }, day: '2026-02-31' },
      },
    },
  });
  const e = s.kins.k;
  assert.equal(e.phase, 'tracking');
  assert.equal(e.needs.hunger.value, 100);
  assert.equal(e.needs.hunger.factors.length, 14);
  assert.equal(e.needs.hunger.lastChargedRank, 2);
  assert.equal(e.needs.thirst.value, 0);
  assert.equal(e.needs.hunger2, undefined);
  assert.equal(e.mood, null);
  assert.equal(e.health.condition, 'headache');
  assert.equal(e.engine.values.hunger, 49.123457);
  assert.equal(e.engine.day, null);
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
  assert.equal(Object.keys(sample.kins['kin-bianca'].needs).length, 10);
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
