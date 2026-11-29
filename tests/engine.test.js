import test from 'node:test';
import assert from 'node:assert/strict';
import { rateOf, describeRate, isAsleep, cycleOn, simulate, nextChanges, bedtimeQuality, needIdsFor } from '../src/core/engine.js';
import { normalizeProfile } from '../src/core/state.js';
import { advance } from '../src/core/tracker.js';
import { normalizeEntry } from '../src/core/state.js';

const TZ = 'America/Sao_Paulo'; // UTC-3: 23:00 there is 02:00Z
const profile = (p = {}) => normalizeProfile(p);
const moment = (p, extra = {}) => ({ asleep: false, sleepQuality: 1, values: { energy: 80 }, health: null, phase: null, profile: profile(p), ...extra });
const awake = () => ({ asleep: false, sleepQuality: null, sleepSince: null, sleepStartEnergy: null, bladderZeroSince: null, caffeineAt: null, alcoholAt: null });

test('a rate is the base rate times each multiplier, and the screen gets every factor', () => {
  const r = rateOf('hunger', moment({ traits: ['big-eater'] }, { phase: 'pms' }));
  assert.equal(r.perHour, -15);
  assert.deepEqual(r.factors.map((f) => [f.label, f.value]), [
    ['Base rate', '10 / h'], ['Big eater', '× 1.25'], ['PMS', '× 1.2'], ['Awake (asleep × 0.5)', '× 1'], ['Now', '15 / h'],
  ]);
  assert.equal(rateOf('hunger', moment({}, { asleep: true })).perHour, -5);
  assert.equal(rateOf('thirst', moment({}, { asleep: true })).perHour, -9 * 0.33);
  // A cold at its peak, and half as strong while it starts.
  assert.equal(rateOf('energy', moment({}, { health: { condition: 'cold', stage: 'peak' } })).perHour, -6.5);
  assert.equal(rateOf('energy', moment({}, { health: { condition: 'cold', stage: 'start' } })).perHour, -5.75);
});

test('asleep, Energy rises with the quality of the night, and Fun, Social and Desire pause', () => {
  const night = moment({}, { asleep: true, sleepQuality: 0.85 });
  assert.equal(rateOf('energy', night).perHour, 8.5);
  assert.deepEqual(describeRate('energy', night).rate, 0);
  for (const id of ['fun', 'social', 'desire']) assert.equal(rateOf(id, night).perHour === 0 || Object.is(rateOf(id, night).perHour, -0), true, id);
  assert.equal(describeRate('fun', night).factors.find((f) => f.label === 'Asleep').value, 'paused');
});

test('Desire follows the libido (none turns it off), slows down when Energy is low, and rises in the fertile window', () => {
  assert.deepEqual(needIdsFor(profile({ libido: 'none' })), ['hunger', 'thirst', 'energy', 'bladder', 'hygiene', 'fun', 'social']);
  assert.equal(needIdsFor(profile({ libido: 'low' })).length, 8);
  assert.equal(rateOf('desire', moment({ libido: 'high' })).perHour, -5);
  assert.equal(rateOf('desire', moment({ libido: 'high' }, { values: { energy: 20 } })).perHour, -2.5);
  assert.equal(Math.round(rateOf('desire', moment({ libido: 'medium' }, { phase: 'fertile' })).perHour * 100) / 100, -4.2);
  assert.equal(rateOf('social', moment({ personality: 'introvert' })).perHour, -2.4);
});

test('sleep comes from the profile’s schedule, on the person’s clock', () => {
  const p = profile({ sleepFrom: '23:00', sleepTo: '07:00' });
  assert.equal(isAsleep(new Date('2026-11-29T03:00:00Z'), p, TZ), true); // 00:00 there
  assert.equal(isAsleep(new Date('2026-11-29T09:59:00Z'), p, TZ), true); // 06:59
  assert.equal(isAsleep(new Date('2026-11-29T10:00:00Z'), p, TZ), false); // 07:00
  assert.equal(isAsleep(new Date('2026-11-29T01:59:00Z'), p, TZ), false); // 22:59
  const dayShift = profile({ sleepFrom: '08:00', sleepTo: '16:00' });
  assert.equal(isAsleep(new Date('2026-11-29T15:00:00Z'), dayShift, TZ), true); // 12:00
  assert.equal(isAsleep(new Date('2026-11-29T03:00:00Z'), dayShift, TZ), false);
});

test('the cycle comes from the calendar: period, fertile window, PMS, and nothing on the pill', () => {
  const p = profile({ cycle: true, cycleLength: 28, lastPeriod: '2026-11-04' });
  const on = (iso) => cycleOn(new Date(iso), p, TZ);
  assert.deepEqual(on('2026-11-04T15:00:00Z'), { phase: 'period', day: 1, length: 28 });
  assert.equal(on('2026-11-15T15:00:00Z').phase, 'fertile'); // day 12
  assert.equal(on('2026-11-11T15:00:00Z').phase, 'none'); // day 8
  assert.deepEqual(on('2026-11-28T15:00:00Z'), { phase: 'pms', day: 25, length: 28 });
  assert.equal(on('2026-12-02T15:00:00Z').phase, 'period'); // day 1 again
  assert.equal(cycleOn(new Date('2026-11-28T15:00:00Z'), profile({ cycle: true, lastPeriod: '2026-11-04', pill: true }), TZ), null);
  assert.equal(cycleOn(new Date('2026-11-28T15:00:00Z'), profile({}), TZ), null);
});

test('a night passes at the night’s rates, and the wake-up is a refill on Energy', () => {
  // 22:00 to 08:00 there: 1 h awake, 8 h asleep, 1 h awake.
  const r = simulate({ values: { hunger: 100, energy: 30 }, state: awake(), from: new Date('2026-11-29T01:00:00Z'), to: new Date('2026-11-29T11:00:00Z'), profile: profile(), tz: TZ, health: null });
  assert.equal(Math.round(r.values.hunger), 40); // 10 + 8 × 5 + 10
  assert.equal(Math.round(r.values.energy), 95); // 25, then +80 capped at 100, then −5
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].what, 'Slept 8 h · slept well');
  assert.equal(r.events[0].at, '2026-11-29T10:00:00.000Z');
  assert.equal(r.events[0].delta, 75);
});

test('the night’s quality is set at bedtime, never below 0.6', () => {
  const at = new Date('2026-11-29T02:00:00Z');
  assert.equal(bedtimeQuality({ values: {}, health: null, phase: null, profile: profile(), caffeineAt: null, alcoholAt: null, at }), 1);
  assert.equal(bedtimeQuality({ values: { bladder: 20 }, health: null, phase: null, profile: profile(), caffeineAt: '2026-11-28T22:00:00Z', alcoholAt: null, at }), 0.72);
  assert.equal(bedtimeQuality({ values: { bladder: 20, hunger: 5 }, health: { condition: 'flu' }, phase: 'period', profile: profile({ traits: ['light-sleeper'] }), caffeineAt: null, alcoholAt: at.toISOString(), at }), 0.6);
});

test('the next band change is found by stepping forward, and an accident only when the profile allows it', () => {
  const now = new Date('2026-11-29T15:00:00Z'); // noon there, awake
  const next = nextChanges({ values: { hunger: 55, hygiene: 10 }, state: awake(), now, profile: profile(), tz: TZ, health: null });
  assert.deepEqual(next.hunger, { text: 'Hungry', at: '2026-11-29T15:35:00.000Z' });
  assert.equal(next.hygiene, null, 'already in the bottom band');
  const off = simulate({ values: { bladder: 1, hygiene: 80 }, state: awake(), from: now, to: new Date(now.getTime() + 3600e3), profile: profile(), tz: TZ, health: null });
  assert.equal(off.values.bladder, 0);
  const on = simulate({ values: { bladder: 1, hygiene: 80 }, state: awake(), from: now, to: new Date(now.getTime() + 3600e3), profile: profile({ bladderAccidents: true }), tz: TZ, health: null });
  assert.equal(on.events[0].what, 'An accident'); // at 0 from 00:05, the accident at 00:35: Bladder 100, Hygiene 20
  assert.equal(on.events[0].at, '2026-11-29T15:35:00.000Z');
  assert.equal(on.values.bladder, 93.75); // then 25 more minutes at 15 / h
  assert.equal(on.values.hygiene, 18.75);
});

test('an entry is brought up to now: values keep their decimals, the screen gets whole numbers, a new day resets the counts', () => {
  const entry = normalizeEntry({ phase: 'tracking', tellsToday: 5, needs: { desire: { value: 70, updatesToday: 2 } },
    engine: { at: '2026-11-29T15:00:00Z', day: '2026-11-28', values: { hunger: 50, thirst: 50, energy: 50, bladder: 50, hygiene: 50, fun: 50, social: 50, desire: 70 } } });
  const later = advance(entry, { profile: profile({ libido: 'low' }), tz: TZ, now: new Date('2026-11-29T15:10:00Z') });
  assert.equal(later.engine.values.desire, 69.75); // 1.5 / h for 10 minutes
  assert.equal(later.needs.desire.value, 70);
  assert.equal(later.needs.desire.updatesToday, 0, 'a new day');
  assert.equal(later.tellsToday, 0);
  assert.equal(later.engine.day, '2026-11-29');
  assert.equal(later.nextCheckAt, '2026-11-29T15:15:00.000Z');
  const none = advance(entry, { profile: profile({ libido: 'none' }), tz: TZ, now: new Date('2026-11-29T15:10:00Z') });
  assert.equal(none.needs.desire, undefined, 'libido none: no Desire at all');
});
