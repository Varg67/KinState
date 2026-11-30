// The needs, one file each: hand-derived rates, integration over time, refills, bands and edge cases (the logic audit
// of 30 nov 2026). fixes.test.js and final.test.js probe the fixes that audit led to.
// Shared helpers for the needs audit. Not a test file.
import { normalizeProfile } from '../../src/core/state.js';
import { emptyEngine } from '../../src/core/tracker.js';
import { simulate } from '../../src/core/engine.js';

export const SP = 'America/Sao_Paulo'; // UTC-3, no DST since 2019: 23:00 local = 02:00Z, 07:00 local = 10:00Z
export const UTC = 'UTC';
export const prof = (p = {}) => normalizeProfile(p);
export const eng = (extra = {}) => ({ ...emptyEngine(), ...extra });
export const D = (iso) => new Date(iso);
export const H = 3600e3;
/** Mental's bodily strain factor for a sum of discomforts (the smooth curve toward 1.9). */
export const mBody = (sum) => 1 + 0.9 * (1 - Math.exp(-sum / 0.9));

/** A Moment for rateOf: awake, quality 1, all other needs comfortable unless given. */
export const mom = (p = {}, extra = {}) => ({
  asleep: false, sleepQuality: 1, values: {}, health: null, phase: null, profile: prof(p), state: eng(),
  at: D('2026-11-29T15:00:00Z'), tz: UTC, inWorkSchedule: false, caffeineCrashRate: 0, ...extra,
});

export const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
export function approx(assert, actual, expected, tol, msg = '') {
  assert.ok(Number.isFinite(actual), `${msg} not finite: ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `${msg} expected ${expected} ± ${tol}, got ${actual}`);
}

export const sim = (o) => simulate({ health: null, tz: UTC, profile: prof(), state: eng(), ...o });

/** Runs `simulate` in consecutive chunks of `chunkMin` minutes (state chained), like the 15-minute runs do. */
export function chunked({ values, state, from, to, profile, tz, health = null, chunkMin = 15 }) {
  let v = values;
  let s = state;
  let t = from.getTime();
  const end = to.getTime();
  const events = [];
  while (t < end) {
    const n = Math.min(end, t + chunkMin * 60000);
    const r = simulate({ values: v, state: s, from: new Date(t), to: new Date(n), profile, tz, health });
    v = r.values; s = r.state; events.push(...r.events);
    t = n;
  }
  return { values: v, state: s, events };
}

/** A NeedState for bodyNote. */
export const needState = (value, extra = {}) => ({
  value, rate: 5, factors: [], next: null, recent: [], told: null, updatesToday: 0, updatesMax: 6, lastChargedRank: 0, ...extra,
});

/** All ten at a comfortable value, with `over` replacing some. */
export const allNeeds = (over = {}) => {
  const ids = ['hunger', 'thirst', 'energy', 'bladder', 'hygiene', 'fun', 'social', 'solitude', 'mental', 'desire'];
  return Object.fromEntries(ids.map((id) => [id, needState(over[id] ?? 80)]));
};

/** Checks every value is a finite number within [0, 100]. */
export function inRange(assert, values) {
  for (const [k, v] of Object.entries(values)) {
    assert.ok(Number.isFinite(v), `${k} not finite: ${v}`);
    assert.ok(v >= 0 && v <= 100, `${k} out of range: ${v}`);
  }
}
