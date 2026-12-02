// Autonomous offscreen self-care when the Kin has been genuinely idle and away from chat (> 1 h), preventing
// artificial starvation / emotional dependence without touching the user bond (`relationships.targets.user`).
// Pure: zero Node imports.
import { fnv1a, mulberry32 } from './rng.js';
import { zonedParts, dayKey } from './time.js';
import { applyMeal, applyDrink, applyFunActivity, applySocialActivity, applyHygiene, isWorking } from './engine.js';
import { advance } from './tracker.js';
import { checkpointOf, saneLog } from './events.js';
import { STAMPS_MAX } from './state.js';

export const AWAY_IDLE_MIN = 60;
const MIN = 60000;

const FUN_ACTIVITIES = ['Read for a bit', 'Spent some time on a hobby', 'Watched a show to relax'];
const SOCIAL_ACTIVITIES = ['Caught up with a friend', 'Chatted with family for a bit'];

function minSinceIso(iso, t0) {
  if (!iso) return Infinity;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? (t0 - t) / MIN : Infinity;
}

function minSinceStamp(stamps, kind, t0) {
  let latest = -Infinity;
  for (const s of stamps) {
    if (s && s.k === kind) {
      const t = Date.parse(s.t);
      if (Number.isFinite(t) && t <= t0 && t > latest) latest = t;
    }
  }
  return latest > -Infinity ? (t0 - latest) / MIN : Infinity;
}

function mealChoice(hour) {
  if (hour >= 6 && hour <= 10) return { food: 'breakfast', portion: 'normal', what: 'Had breakfast' };
  if (hour >= 11 && hour <= 14) return { food: 'lunch', portion: 'normal', what: 'Had lunch' };
  if (hour >= 18 && hour <= 21) return { food: 'dinner', portion: 'normal', what: 'Had dinner' };
  return { food: 'light meal', portion: 'light', what: 'Had a light meal' };
}

function pushRefill(refills, values, beforeVal, need, at, what) {
  if (values[need] === undefined) return;
  refills.push({ need, at, what, where: 'while away', delta: Math.round(values[need] - beforeVal) });
}

/**
 * Simulates realistic offscreen self-care when awake, in idle cadence, and away from user activity > AWAY_IDLE_MIN.
 * @param {import('./state.js').Entry} entry
 * @param {{ profile: import('./state.js').Profile, tz: string, now: Date, kinId?: string|null }} opts
 * @returns {{ entry: import('./state.js').Entry, acted: boolean }}
 */
export function runAwayAutonomy(entry, { profile, tz, now, kinId = null }) {
  if (!entry || entry.phase !== 'tracking' || !entry.engine) return { entry, acted: false };
  const engine = /** @type {any} */ (entry.engine);
  const t0 = now.getTime();
  if (engine.asleep || !engine.scene || engine.scene.mode !== 'idle') return { entry, acted: false };
  if (minSinceIso(engine.awaySince, t0) <= AWAY_IDLE_MIN) return { entry, acted: false };
  if (engine.lastUserActivityAt && minSinceIso(engine.lastUserActivityAt, t0) <= AWAY_IDLE_MIN) return { entry, acted: false };

  const slot = Math.floor(t0 / (15 * MIN));
  const rng = mulberry32(fnv1a(`${kinId || 'kin'}:${dayKey(now, tz)}:${slot}`));
  const state = { ...engine };
  const values = { ...state.values };
  const snapshot = { ...values };
  const log = saneLog(state.sceneLog, now);
  const stamps = log.stamps.slice();
  const nowIso = now.toISOString();
  const working = isWorking(now, profile, tz);
  const refills = [];
  const added = [];

  // 1. Physiology (allowed whenever awake, including work breaks).
  if (values.bladder !== undefined && values.bladder < 35 && minSinceStamp(stamps, 'bathroom', t0) >= 30) {
    const prev = values.bladder;
    values.bladder = 100;
    stamps.push({ k: 'bathroom', l: '', t: nowIso });
    pushRefill(refills, values, prev, 'bladder', nowIso, 'Used the toilet');
    added.push({ at: nowIso, until: null, kind: 'bathroom', what: 'Used the bathroom', note: '', event: false });
  }

  if (values.thirst !== undefined && values.thirst < 42
    && minSinceStamp(stamps, 'drink', t0) >= 60
    && minSinceIso(state.lastDrinkAt, t0) >= 60) {
    const prev = values.thirst;
    applyDrink({ values, state, profile, amount: 'glass', type: 'regular', alcohol: 'none', drink: 'water', at: now });
    stamps.push({ k: 'drink', l: 'water', t: nowIso });
    pushRefill(refills, values, prev, 'thirst', nowIso, 'Water · glass');
    added.push({ at: nowIso, until: null, kind: 'drink', what: 'Drank a glass of water', note: '', event: true });
  }

  const stuffed = state.stuffedUntil && t0 < Date.parse(state.stuffedUntil);
  if (values.hunger !== undefined && values.hunger < 38 && !stuffed
    && minSinceStamp(stamps, 'meal', t0) >= 150
    && minSinceIso(state.lastMealAt, t0) >= 150) {
    const prev = values.hunger;
    const meal = mealChoice(zonedParts(now, tz).h);
    applyMeal({ values, state, portion: meal.portion, mealProfile: 'balanced', food: meal.food, withDrink: true, health: entry.health || null, at: now });
    stamps.push({ k: 'meal', l: meal.food, t: nowIso });
    pushRefill(refills, values, prev, 'hunger', nowIso, `${meal.what} · ${meal.portion} meal`);
    added.push({ at: nowIso, until: null, kind: 'meal', what: meal.what, note: '', event: true });
  }

  const showerCd = state.soilState === 'dirty' ? 120 : 360;
  if (!working && values.hygiene !== undefined && (values.hygiene < 40 || state.soilState !== 'clean')
    && minSinceStamp(stamps, 'hygiene', t0) >= showerCd
    && minSinceIso(state.lastShowerAt, t0) >= showerCd) {
    const prev = values.hygiene;
    applyHygiene({ values, state, action: 'shower', at: now });
    stamps.push({ k: 'hygiene', l: 'shower', t: nowIso });
    pushRefill(refills, values, prev, 'hygiene', nowIso, 'Showered');
    added.push({ at: nowIso, until: null, kind: 'hygiene', what: 'Took a shower', note: '', event: true });
  }

  // 2. Psychosocial & anti-dependence autonomy (outside working hours).
  if (!working) {
    if (values.fun !== undefined && values.fun < 45 && minSinceStamp(stamps, 'fun', t0) >= 120) {
      const prev = values.fun;
      const gain = applyFunActivity({ values, state, engagement: 'mild', duration: 'medium', inSocialEvent: false, health: entry.health || null, at: now, snapshot });
      if (gain > 0) {
        const what = FUN_ACTIVITIES[Math.floor(rng() * FUN_ACTIVITIES.length) % FUN_ACTIVITIES.length];
        stamps.push({ k: 'fun', l: 'mild medium', t: nowIso, s: nowIso });
        pushRefill(refills, values, prev, 'fun', nowIso, what);
        added.push({ at: nowIso, until: null, kind: 'fun', what, note: '', event: true });
      }
    }

    if (values.social !== undefined && values.social < 45 && (values.solitude ?? 70) > 30
      && minSinceStamp(stamps, 'social', t0) >= 180) {
      const prev = values.social;
      const gain = applySocialActivity({ values, state, mode: 'text', tone: 'warm', duration: 'short', at: now, snapshot });
      if (gain > 0) {
        const what = SOCIAL_ACTIVITIES[Math.floor(rng() * SOCIAL_ACTIVITIES.length) % SOCIAL_ACTIVITIES.length];
        stamps.push({ k: 'social', l: 'text', t: nowIso, s: nowIso });
        pushRefill(refills, values, prev, 'social', nowIso, what);
        added.push({ at: nowIso, until: null, kind: 'social', what, note: '', event: true });
      }
    }

    const recentRest = entry.away && Array.isArray(entry.away.items)
      && entry.away.items.some((x) => x && x.kind === 'rest' && minSinceIso(x.at, t0) < 120);
    if (values.mental !== undefined && values.mental < 45 && (values.solitude ?? 70) >= 40 && !recentRest) {
      const prev = values.mental;
      values.mental = Math.min(100, Math.round((values.mental + 10) * 1e6) / 1e6);
      pushRefill(refills, values, prev, 'mental', nowIso, 'Took a quiet break');
      added.push({ at: nowIso, until: null, kind: 'rest', what: 'Took a quiet break to unwind', note: '', event: true });
    }
  }

  if (!added.length) return { entry, acted: false };

  const prevEpisode = entry.away && !entry.away.toldAt ? entry.away : null;
  const nextAway = {
    from: prevEpisode && prevEpisode.from ? prevEpisode.from : engine.awaySince,
    to: nowIso,
    toldAt: null,
    items: [...(prevEpisode ? prevEpisode.items : []), ...added].slice(-24),
    alsoSent: prevEpisode ? (prevEpisode.alsoSent || []) : [],
  };

  const needs = {};
  for (const id of Object.keys(entry.needs)) {
    const n = entry.needs[id];
    const fresh = refills.filter((r) => r.need === id).map(({ need, ...r }) => r);
    needs[id] = { ...n, recent: [...fresh, ...n.recent].slice(0, 5) };
  }
  const updated = { ...entry, away: nextAway, needs, engine: { ...state, values, at: nowIso, sceneLog: null } };
  const moved = advance(updated, { profile, tz, now, kinId });
  const done = /** @type {any} */ (moved.engine);
  const outLog = {
    checkpoint: checkpointOf(done, moved.health),
    stamps: stamps.sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(-STAMPS_MAX),
    marks: log.marks,
    pending: log.pending,
    activeMeal: log.activeMeal,
    lastReadDiag: log.lastReadDiag,
  };
  return { entry: { ...moved, tellsToday: entry.tellsToday, engine: { ...done, sceneLog: outLog } }, acted: true };
}
