import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, describeRate, isAsleep, cycleOn, simulate, nextChanges, bedtimeQuality, needIdsFor } from '../src/core/engine.js';
import { normalizeProfile, normalizeEntry } from '../src/core/state.js';
import { advance, emptyEngine } from '../src/core/tracker.js';

const TZ = 'America/Sao_Paulo'; // UTC-3: 23:00 there is 02:00Z
const profile = (p = {}) => normalizeProfile(p);
const moment = (p, extra = {}) => ({ asleep: false, sleepQuality: 1, values: { energy: 80 }, health: null, phase: null, profile: profile(p), ...extra });
const awake = (extra = {}) => ({ ...emptyEngine(), ...extra });

test('a rate is the base rate times each multiplier, clamped before sleep, and the screen gets every factor', () => {
  const r = rateOf('hunger', moment({ appetite: 'big-eater' }, { phase: 'pms' }));
  assert.equal(r.perHour, -15);
  assert.deepEqual(r.factors.map((f) => [f.label, f.value]), [
    ['Base rate', '10 / h'], ['Big eater', '× 1.25'], ['PMS', '× 1.2'], ['Awake (asleep × 0.5)', '× 1'], ['Now', '15 / h'],
  ]);
  assert.equal(rateOf('hunger', moment({}, { asleep: true })).perHour, -5);
  assert.equal(rateOf('thirst', moment({}, { asleep: true })).perHour, -7 * 0.33);
  assert.equal(rateOf('energy', moment({}, { health: { condition: 'cold', stage: 'peak' } })).perHour, -6.5);
  assert.equal(rateOf('energy', moment({}, { health: { condition: 'cold', stage: 'start' } })).perHour, -5.75);
});

test('asleep, Energy, Solitude and Mental recover, while Fun, Social and Desire pause', () => {
  const night = moment({}, { asleep: true, sleepQuality: 0.85 });
  assert.equal(rateOf('energy', night).perHour, 8.5);
  assert.equal(rateOf('solitude', night).perHour, 10);
  assert.equal(rateOf('mental', night).perHour, 8.5);
  assert.equal(describeRate('energy', night).rate, 0);
  for (const id of ['fun', 'social', 'desire']) assert.equal(rateOf(id, night).perHour === 0 || Object.is(rateOf(id, night).perHour, -0), true, id);
  assert.equal(describeRate('fun', night).factors.find((f) => f.label === 'Asleep').value, 'paused');
});

test('Desire follows libido and age (none turns it off), slows down with physical brakes, and rises in the fertile window', () => {
  assert.deepEqual(needIdsFor(profile({ libido: 'none' })), ['hunger', 'thirst', 'energy', 'bladder', 'hygiene', 'fun', 'social', 'solitude', 'mental']);
  assert.equal(needIdsFor(profile({ libido: 'low' })).length, 10);
  assert.equal(rateOf('desire', moment({ libido: 'high', age: 35 })).perHour, -5);
  assert.equal(rateOf('desire', moment({ libido: 'high', age: 35 }, { values: { energy: 20 } })).perHour, -2.5);
  assert.equal(Math.round(rateOf('desire', moment({ libido: 'medium', age: 35 }, { phase: 'fertile' })).perHour * 100) / 100, -4.2);
  assert.equal(rateOf('social', moment({ personality: 'introvert' })).perHour, -2.4);
});

test('sleep comes from the profile’s schedule, on the person’s clock', () => {
  const p = profile({ sleepFrom: '23:00', sleepTo: '07:00' });
  assert.equal(isAsleep(new Date('2026-11-29T03:00:00Z'), p, TZ), true);
  assert.equal(isAsleep(new Date('2026-11-29T09:59:00Z'), p, TZ), true);
  assert.equal(isAsleep(new Date('2026-11-29T10:00:00Z'), p, TZ), false);
  assert.equal(isAsleep(new Date('2026-11-29T01:59:00Z'), p, TZ), false);
  const dayShift = profile({ sleepFrom: '08:00', sleepTo: '16:00' });
  assert.equal(isAsleep(new Date('2026-11-29T15:00:00Z'), dayShift, TZ), true);
  assert.equal(isAsleep(new Date('2026-11-29T03:00:00Z'), dayShift, TZ), false);
});

test('the cycle without a saved state reads the profile\'s seed at plain lengths; the pill keeps the period, not the fertile days', () => {
  const p = profile({ cycle: true, cycleLength: 28, lastPeriod: '2026-11-04' });
  const on = (iso, pp = p) => cycleOn(new Date(iso), pp, TZ);
  assert.equal(on('2026-11-04T15:00:00Z').phase, 'period');
  assert.equal(on('2026-11-04T15:00:00Z').flow, 'heavy');
  assert.equal(on('2026-11-04T15:00:00Z').day, 1);
  assert.equal(on('2026-11-07T15:00:00Z').flow, 'light');
  assert.equal(on('2026-11-15T15:00:00Z').phase, 'fertile');
  assert.equal(on('2026-11-11T15:00:00Z').phase, 'none');
  assert.equal(on('2026-11-28T15:00:00Z').phase, 'pms');
  assert.equal(on('2026-11-28T15:00:00Z').day, 25);
  assert.equal(on('2026-12-02T15:00:00Z').phase, 'period');
  const pill = profile({ cycle: true, lastPeriod: '2026-11-04', contraception: 'pill' });
  assert.equal(on('2026-11-15T15:00:00Z', pill).phase, 'none', 'no fertile window on the pill');
  assert.equal(on('2026-11-28T15:00:00Z', pill).phase, 'pms');
  assert.equal(on('2026-11-04T15:00:00Z', pill).phase, 'period');
  assert.equal(cycleOn(new Date('2026-11-28T15:00:00Z'), profile({}), TZ), null);
});

test('a night passes at the night’s rates, and the wake-up is a refill on Energy', () => {
  const r = simulate({ values: { hunger: 100, energy: 30 }, state: awake(), from: new Date('2026-11-29T01:00:00Z'), to: new Date('2026-11-29T11:00:00Z'), profile: profile(), tz: TZ, health: null });
  assert.equal(Math.round(r.values.hunger), 40);
  assert.equal(Math.round(r.values.energy), 95);
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].what, 'Slept 8 h · slept well');
  assert.equal(r.events[0].at, '2026-11-29T10:00:00.000Z');
  assert.equal(r.events[0].delta, 75);
});

test('the night’s quality is set at bedtime within [0.6, 1.15], with ×0.75 when drunk', () => {
  const at = new Date('2026-11-29T02:00:00Z');
  assert.equal(bedtimeQuality({ values: {}, health: null, phase: null, profile: profile(), caffeineAt: null, alcoholAt: null, at }), 1);
  assert.equal(bedtimeQuality({ values: {}, health: null, phase: null, profile: profile({ sleepTrait: 'deep-sleeper' }), caffeineAt: null, alcoholAt: null, at }), 1.1);
  assert.equal(bedtimeQuality({ values: {}, health: null, phase: null, profile: profile(), caffeineAt: null, alcoholAt: at.toISOString(), alcoholUnits: 4.0, at }), 0.75);
  assert.equal(bedtimeQuality({ values: { bladder: 20 }, health: null, phase: null, profile: profile(), caffeineAt: '2026-11-28T22:00:00Z', alcoholAt: null, at }), 0.72);
  assert.equal(bedtimeQuality({ values: { bladder: 20, hunger: 5 }, health: { condition: 'flu' }, phase: 'period', profile: profile({ sleepTrait: 'light-sleeper' }), caffeineAt: null, alcoholAt: at.toISOString(), at }), 0.6);
});

test('nextChanges steps forward, and bladder accidents require both bladderAccidents and Very drunk or stomach', () => {
  const now = new Date('2026-11-29T15:00:00Z');
  const next = nextChanges({ values: { hunger: 55, hygiene: 10 }, state: awake(), now, profile: profile(), tz: TZ, health: null });
  assert.deepEqual(next.hunger, { text: 'Hungry', at: '2026-11-29T15:35:00.000Z' });
  assert.equal(next.hygiene, null, 'already in the bottom band');

  const soberNoAccident = simulate({ values: { bladder: 1, hygiene: 80 }, state: awake(), from: now, to: new Date(now.getTime() + 3600e3), profile: profile({ bladderAccidents: true }), tz: TZ, health: null });
  assert.equal(soberNoAccident.events.length, 0);
  assert.equal(soberNoAccident.values.bladder, 0);

  const stomachAccident = simulate({
    values: { bladder: 1, hygiene: 80 },
    state: awake(),
    from: now,
    to: new Date(now.getTime() + 3600e3),
    profile: profile({ bladderAccidents: true }),
    tz: TZ,
    health: { condition: 'stomach', stage: 'peak' },
  });
  assert.equal(stomachAccident.events[0].what, 'An accident');
  assert.equal(stomachAccident.events[0].at, '2026-11-29T15:35:00.000Z');
  assert.equal(stomachAccident.values.bladder, 92.5); // 25 min at 12 * 1.5 = 18 / h -> -7.5
  assert.equal(stomachAccident.values.hygiene, 18.75);
});

test('an entry is brought up to now: values keep 6-decimal precision, screen gets whole numbers, new day resets counts', () => {
  const entry = normalizeEntry({
    phase: 'tracking',
    tellsToday: 5,
    needs: { desire: { value: 70, updatesToday: 2, lastChargedRank: 1 } },
    engine: {
      at: '2026-11-29T15:00:00Z',
      day: '2026-11-28',
      values: { hunger: 50, thirst: 50, energy: 50, bladder: 50, hygiene: 50, fun: 50, social: 50, solitude: 80, mental: 75, desire: 70 },
    },
  });
  const later = advance(entry, { profile: profile({ libido: 'low', age: 35 }), tz: TZ, now: new Date('2026-11-29T15:10:00Z') });
  assert.equal(later.engine.values.desire, 69.75);
  assert.equal(later.needs.desire.value, 70);
  assert.equal(later.needs.desire.updatesToday, 0, 'a new day');
  assert.equal(later.tellsToday, 0);
  assert.equal(later.engine.day, '2026-11-29');
  assert.equal(later.nextCheckAt, '2026-11-29T15:15:00.000Z');
  const none = advance(entry, { profile: profile({ libido: 'none' }), tz: TZ, now: new Date('2026-11-29T15:10:00Z') });
  assert.equal(none.needs.desire, undefined, 'libido none: no Desire at all');
  assert.equal(Object.keys(none.needs).length, 9);
});
