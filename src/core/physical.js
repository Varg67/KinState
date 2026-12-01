// Physical / Fitness (spec C3): two slow axes and two short states.
//   fitness F (0–100) → a band (sedentary < 25 ≤ normal < 55 ≤ active < 80 ≤ athletic) that scales Hunger, Energy and
//     Thirst and lowers the infection chance; it rises with workouts and decays by itself.
//   body: adiposity A and muscle M (0–100), fed each day by the day's energy balance (the 5 steps of Hunger) and the
//     day's training, and pulled back every day toward the profile's shape (the set-point); the shape seen is read
//     from (A, M) with a ±2.5 hysteresis, so it never flickers at a boundary.
//   stiff: more than 60 h without moving (paused while ill, pregnant or after giving birth); sore: the day after an
//     intense workout of a sedentary or normal Kin, for 30 h.
// Calibrated in docs/specs-and-audits/audit/agent3/test_subsystems.mjs (testSubsystem3Physical): 3–4 weeks of
// training → active and lean, 8–11 weeks → athletic and athletic_muscular; a recurring surplus without training →
// curvy_soft then plus_size; a recurring deficit → slender in about 26 days; back to the set-point when it stops.
//
// Until the chat is read (Phase 4), a Kin is presumed to keep the routine of its profile's activity level off screen (spec C3.4):
// a fixed weekly plan per band, rotated per Kin, so the band holds on its own (see PRESUMED_PLAN). A workout read
// from a scene replaces that day's presumed session. A day with no meal recorded is a neutral day for the body.
// Everything runs once a day at the rollover (engine.js, newDay), after health and the cycle; nothing here draws.
// Pure: no Node.
import { fnv1a } from './rng.js';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;
const H = 3600e3;

export const FRAMES = ['narrow', 'medium', 'broad'];
export const BODY_SHAPES = ['slender', 'lean', 'average', 'curvy_soft', 'athletic_muscular', 'stocky', 'plus_size'];
export const ACTIVITY_LEVELS = ['sedentary', 'normal', 'active', 'athletic'];
export const FITNESS_BANDS = ['sedentary', 'normal', 'active', 'athletic'];

/** Where each shape sits on (A, M): the profile's shape is the set-point the body is pulled back to. */
export const SHAPE_ANCHORS = {
  slender: { A: 18, M: 22 },
  lean: { A: 24, M: 58 },
  athletic_muscular: { A: 32, M: 82 },
  average: { A: 46, M: 40 },
  stocky: { A: 60, M: 74 },
  curvy_soft: { A: 66, M: 32 },
  plus_size: { A: 85, M: 30 },
};
/** The daily pull toward the set-point: A += 0.022 × (anchor − A), M += 0.018 × (anchor − M). */
export const PULL_A = 0.022;
export const PULL_M = 0.018;
/** A new shape is taken only when no point within ±2.5 on either axis still reads as the old one. */
export const SHAPE_HYSTERESIS = 2.5;
/** The fitness band changes only once F is this far inside the new band (no flicker of notes and multipliers). */
export const BAND_HYSTERESIS = 2;

/** The fitness bands' effects on the needs (spec C3.2): through rateOf, so they show in the factor list. */
export const FITNESS_MULT = {
  sedentary: { hunger: 0.9, energy: 1.1 },
  normal: {},
  active: { hunger: 1.15, energy: 0.9, thirst: 1.1 },
  athletic: { hunger: 1.3, energy: 0.85, thirst: 1.2 },
};
/** Active and athletic bands lower the daily infection chance ×0.8 (health.js ACTIVE_ROUTINE): the one source of it. */
export const FIT_BANDS = ['active', 'athletic'];
export const FRAME_MUSCLE_MULT = { narrow: 0.9, medium: 1.0, broad: 1.15 };

/** What a session adds to the day's demand in the energy balance (Hunger points). A walk burns nothing counted. */
export const WORKOUT_BURN = { walk: 0, light: 0.8, moderate: 1.6, intense: 2.6 };
/**
 * Raw fitness gain of a session, before saturation: gain = min(4, raw × (1 − 0.5 (F/100)²)). `walk` is not in the
 * audit's model: it is the everyday movement of the presumed routine (worth two thirds of a light workout), so a
 * daily walk holds the fitness near 40, in the middle of normal.
 */
export const FITNESS_GAIN = { walk: 0.6, light: 0.9, moderate: 2.0, intense: 3.2 };
/** A walk keeps a normal fitness but builds nothing from the top of normal up: an athlete who only walks detrains. */
export const WALK_GAIN_BELOW = 55;
export const FITNESS_GAIN_MAX = 4.0;
/** Daily decay of F: 0.55 above 20, 0.05 × (F − 15) below (it settles near 15); 0.15 on a day ill. */
export const FITNESS_DECAY = 0.55;
export const FITNESS_DECAY_SICK = 0.15;
/** Adiposity's daily change by the day's balance step (−2..2): [no strength training, strength training]. */
export const DIET_DELTA_A = { '-2': [-0.85, -0.85], '-1': [-0.40, -0.40], 0: [0, -0.18], 1: [0.40, 0.12], 2: [0.85, 0.50] };
/** How much of a strength session's muscle gain the day's nutrition allows. */
export const NUTRITION_MULT = { '-2': 0.2, '-1': 0.65, 0: 1.0, 1: 1.2, 2: 1.2 };
/** Muscle gain of a strength session (× nutrition × frame × (1 − 0.45 (M/100)²)). */
export const STRENGTH_M = { light: 0.5, moderate: 1.3, intense: 2.2 };
/** Muscle gain of any other session while M is under 58 (× (1 − M/62)). */
export const OTHER_M = { light: 0.5, moderate: 0.5, intense: 0.9 };
export const OTHER_M_BELOW = 58;
/**
 * The model's own thresholds on the day's net balance (intake − demand, in Hunger points): ≤ −3.0 → −2, ≤ −1.2 → −1,
 * < 1.2 → 0, < 3.0 → +1, else +2. The engine's `lastBalanceStep` (±1.5 / ±3.5, used by health and the cycle) is a
 * coarser reading of the same net; the body uses these, as the audit calibrated them.
 */
export function modelStep(net) {
  if (!Number.isFinite(net)) return 0;
  if (net <= -3.0) return -2;
  if (net <= -1.2) return -1;
  if (net < 1.2) return 0;
  if (net < 3.0) return 1;
  return 2;
}

/** Where the profile's activity level puts F at the start: the presumed routine's own resting point in each band. */
export const ACTIVITY_SEED_F = { sedentary: 15, normal: 40, active: 66, athletic: 92 };
/**
 * The presumed routine (spec C3.4, until Phase 4 reads workouts from the chat): one slot per day of a 7-day week,
 * rotated per Kin (fnv1a(kinId) mod 7) so Kins do not all train on the same days. Each plan holds F inside its band
 * on its own (sedentary ≈ 15, normal ≈ 40, active ≈ 66, athletic ≈ 93); no two rest days follow each other, so a
 * Kin that moves never gets stiff. A sedentary Kin does nothing and becomes stiff; after 2 full days stiff it takes
 * one walk (STIFF_WALK_AFTER_H), so with no chat it cycles ~60 h fine, ~2–2.5 days stiff, a walk (F stays near 17).
 */
export const PRESUMED_PLAN = {
  sedentary: ['rest', 'rest', 'rest', 'rest', 'rest', 'rest', 'rest'],
  normal: ['walk', 'walk', 'walk', 'walk', 'walk', 'walk', 'walk'],
  active: ['moderate', 'walk', 'light', 'rest', 'moderate', 'walk', 'rest'],
  athletic: ['intense', 'light', 'light', 'rest', 'light', 'light', 'rest'],
};
/** Shapes whose presumed sessions are strength training (the rest train cardio / general). */
export const STRENGTH_SHAPES = ['athletic_muscular', 'stocky'];

/** Stiff after this long without a walk or a workout. */
export const STIFF_AFTER_H = 60;
/**
 * A sedentary Kin stiff for this long (2 full days) and free gets one presumed walk that day (spec C3.4: "stiff há
 * dias e livres" go out for a walk): it clears the stiffness and the 60 h clock starts again.
 */
export const STIFF_WALK_AFTER_H = 48;
/** Sore from 12 h after an intense workout (the next day), for 30 h. */
export const SORE_DELAY_H = 12;
export const SORE_HOURS = 30;
/** A long-term change (shape or band) is told for 24 h after the day it shows, then left to lapse. */
export const TREND_NOTE_H = 24;

const INTENSITY_RANK = { light: 1, moderate: 2, intense: 3 };

// ------------------------------------------------------------ reading

/** The band F is in, without hysteresis. */
export function fitnessBand(F) {
  if (F < 25) return 'sedentary';
  if (F < 55) return 'normal';
  if (F < 80) return 'active';
  return 'athletic';
}
const BAND_FROM = { sedentary: 0, normal: 25, active: 55, athletic: 80 };
const BAND_TO = { sedentary: 25, normal: 55, active: 80, athletic: Infinity };

/** The band with hysteresis: leaves `current` only once F is BAND_HYSTERESIS points inside another band. */
export function bandWithHysteresis(F, current) {
  const raw = fitnessBand(F);
  if (!own(BAND_FROM, current) || raw === current) return raw;
  return F >= BAND_FROM[current] - BAND_HYSTERESIS && F < BAND_TO[current] + BAND_HYSTERESIS ? current : raw;
}

/**
 * Whether the body is held by the cycle for Physical (C12.2 rule 1): a pregnancy the Kin has been told of, or the
 * weeks after giving birth. An untold pregnancy changes nothing here, as in the cycle: the Kin must not be able to
 * tell from its body notes (a stiffness that stops) that it conceived.
 */
export const bodyHeld = (cs) => Boolean(cs && (cs.postpartumUntil || (cs.pregnancy && cs.pregnancy.told)));

/** The band a physical state is in (null without one). */
export const bandOf = (phys) => (phys && own(BAND_FROM, phys.band) ? phys.band : null);
/** Whether the band lowers the infection chance (×0.8): active or athletic. */
export const isFit = (phys) => FIT_BANDS.indexOf(bandOf(phys)) >= 0;

/** The band's multiplier on one need's rate, and its label for the factor list; null when ×1. */
export function fitnessMult(phys, id) {
  const band = bandOf(phys);
  if (!band || !own(FITNESS_MULT[band], id)) return null;
  return { mult: FITNESS_MULT[band][id], label: `Fitness: ${band}` };
}

export function classifyRawShape(A, M) {
  if (A >= 78) return 'plus_size';
  if (A >= 48 && M >= 62) return 'stocky';
  if (A >= 58) return 'curvy_soft';
  if (A < 48 && M >= 72) return 'athletic_muscular';
  if (A < 46 && M >= 52) return 'lean';
  if (A < 32 && M < 52) return 'slender';
  return 'average';
}

export function resolveShapeWithHysteresis(A, M, currentShape) {
  const candidate = classifyRawShape(A, M);
  if (candidate === currentShape) return currentShape;
  const d = SHAPE_HYSTERESIS;
  const offsets = [[d, 0], [-d, 0], [0, d], [0, -d]];
  const stillTouchesOld = offsets.some(([da, dm]) => classifyRawShape(clamp(A + da, 0, 100), clamp(M + dm, 0, 100)) === currentShape);
  return stillTouchesOld ? currentShape : candidate;
}

// ------------------------------------------------------------ seeding

/**
 * @typedef {{ A: number, M: number, F: number, band: string, shape: string, seedShape: string, seedActivity: string,
 *   movedAt: string|null, trend: { shape: { dir: string, at: string }|null, band: { dir: string, at: string }|null } }} Physical
 */

/**
 * The physical state for the profile: the first one from the profile's shape and activity level; after that, editing
 * the shape puts the body back on the new shape's anchor, and editing the activity level puts F at that level's
 * seed. Each is re-seeded on its own, so editing one keeps the other. The run never writes the profile.
 * @returns {Physical}
 */
export function seedPhysical(phys, profile, at) {
  const shape = own(SHAPE_ANCHORS, profile.bodyShape) ? profile.bodyShape : 'average';
  const level = own(ACTIVITY_SEED_F, profile.activityLevel) ? profile.activityLevel : 'normal';
  let p = phys;
  if (!p) {
    const F = ACTIVITY_SEED_F[level];
    return { ...SHAPE_ANCHORS[shape], F, band: fitnessBand(F), shape, seedShape: shape, seedActivity: level, movedAt: at.toISOString(), trend: { shape: null, band: null } };
  }
  if (p.seedShape !== shape) p = { ...p, ...SHAPE_ANCHORS[shape], shape, seedShape: shape, trend: { ...p.trend, shape: null } };
  if (p.seedActivity !== level) {
    const F = ACTIVITY_SEED_F[level];
    p = { ...p, F, band: fitnessBand(F), seedActivity: level, trend: { ...p.trend, band: null } };
  }
  return p;
}

// ------------------------------------------------------------ the day's session

/** The day number of "2026-11-30" (days since 1970-01-01). */
function dayNumber(day) {
  const [y, m, d] = day.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
}

/** The presumed slot of `day` in the Kin's weekly plan for an activity level (the profile's): 'rest' | 'walk' | 'light' | 'moderate' | 'intense'. */
export function presumedSlot(band, kinId, day) {
  const plan = own(PRESUMED_PLAN, band) ? PRESUMED_PLAN[band] : PRESUMED_PLAN.normal;
  return plan[(dayNumber(day) + (fnv1a(`${kinId}:physical`) % 7)) % 7];
}

/**
 * The session the day counts: a workout read from a scene (the hardest of the day, with its own focus) replaces the
 * presumed one. The presumed plan is the PROFILE's activity level (`seedActivity`), not the band now: after real
 * training stops, the Kin detrains back to its profile's band, as the model does. Ill (an infection at the end of the
 * day), pregnant (told) or after giving birth, nothing is presumed. A sedentary Kin that has been stiff for 2 full
 * days by the end of the day (`movedMs`: its last movement, `endMs`: the day's end) gets one walk.
 * @returns {{ kind: string, focus: string, real: boolean }|null}
 */
export function daySession({ real, phys, profile, kinId, day, sick = false, held = false, movedMs = NaN, endMs = NaN }) {
  if (real && own(INTENSITY_RANK, real.intensity)) return { kind: real.intensity, focus: real.strength ? 'strength' : 'general', real: true };
  if (!phys || !kinId || sick || held) return null;
  const level = own(PRESUMED_PLAN, phys.seedActivity) ? phys.seedActivity : 'normal';
  const slot = presumedSlot(level, kinId, day);
  if (slot === 'rest') {
    const stiffLong = level === 'sedentary' && endMs - movedMs >= (STIFF_AFTER_H + STIFF_WALK_AFTER_H) * H;
    return stiffLong ? { kind: 'walk', focus: 'general', real: false } : null;
  }
  const focus = slot !== 'walk' && STRENGTH_SHAPES.indexOf(profile.bodyShape) >= 0 ? 'strength' : 'general';
  return { kind: slot, focus, real: false };
}

/**
 * A workout read from a scene, kept for the day's accounting: the hardest of the day, with that workout's focus (a
 * light strength session and an intense run are an intense non-strength day, not an intense strength one). Between
 * two equally hard ones, strength if either was.
 */
export function addDayExercise(dayExercise, intensity, focus) {
  if (!own(INTENSITY_RANK, intensity)) return dayExercise || null;
  const prev = dayExercise && own(INTENSITY_RANK, dayExercise.intensity) ? dayExercise : null;
  const strength = focus === 'strength';
  if (!prev || INTENSITY_RANK[intensity] > INTENSITY_RANK[prev.intensity]) return { intensity, strength };
  if (INTENSITY_RANK[intensity] === INTENSITY_RANK[prev.intensity]) return { intensity, strength: prev.strength || strength };
  return prev;
}

// ------------------------------------------------------------ the daily step (the audit's model)

/**
 * One day of the model. `step` is the day's balance step (−2..2; 0 for a day without meals recorded), `session` the
 * day's session or null, `sick` an infection that day. Pregnant (told) or after giving birth (`held`), the day does
 * nothing at all, as in the audit's model (C12.2 rule 1): A, M, F, band and shape stay as they are, whatever was
 * trained, so nothing can ratchet through a pregnancy. Pure.
 * @returns {Physical}
 */
export function stepPhysical(phys, { profile = {}, session = null, step = 0, sick = false, held = false }) {
  if (held) return { ...phys };
  const s = own(DIET_DELTA_A, step) ? step : 0;
  const kind = session && own(FITNESS_GAIN, session.kind) ? session.kind : null;
  const workout = kind && kind !== 'walk' ? kind : null;
  const strength = Boolean(workout && session.focus === 'strength');
  const anchor = own(SHAPE_ANCHORS, phys.seedShape) ? SHAPE_ANCHORS[phys.seedShape] : SHAPE_ANCHORS.average;
  let { A, M, F } = phys;

  const walkCounts = kind !== 'walk' || F < WALK_GAIN_BELOW;
  const gainF = kind && walkCounts ? Math.min(FITNESS_GAIN_MAX, FITNESS_GAIN[kind] * (1 - 0.5 * (F / 100) ** 2)) : 0;
  const decayF = sick ? FITNESS_DECAY_SICK : F > 20 ? FITNESS_DECAY : 0.05 * (F - 15);
  F = clamp(F + gainF - decayF, 0, 100);

  A = clamp(A + DIET_DELTA_A[s][strength ? 1 : 0] + PULL_A * (anchor.A - A), 0, 100);
  let gainM = 0;
  if (strength) {
    const frame = own(FRAME_MUSCLE_MULT, profile.frame) ? FRAME_MUSCLE_MULT[profile.frame] : 1;
    gainM = STRENGTH_M[workout] * NUTRITION_MULT[s] * frame * (1 - 0.45 * (M / 100) ** 2);
  } else if (workout && M < OTHER_M_BELOW) {
    gainM = OTHER_M[workout] * (1 - M / 62);
  }
  M = clamp(M + gainM + PULL_M * (anchor.M - M), 0, 100);
  return {
    ...phys,
    A: round(A, 6), M: round(M, 6), F: round(F, 6),
    band: bandWithHysteresis(F, phys.band),
    shape: resolveShapeWithHysteresis(A, M, phys.shape),
  };
}

/** Which way a shape change goes, in the note's terms: looser / tighter (fat), toned / less_toned (muscle). */
export function shapeDirection(from, to) {
  if (!own(SHAPE_ANCHORS, from) || !own(SHAPE_ANCHORS, to)) return null;
  const a = SHAPE_ANCHORS[from];
  const b = SHAPE_ANCHORS[to];
  const dA = b.A - a.A;
  const dM = b.M - a.M;
  if (Math.abs(dM) > Math.abs(dA)) return dM > 0 ? 'toned' : 'less_toned';
  return dA < 0 ? 'looser' : 'tighter';
}

const BAND_RANK = { sedentary: 0, normal: 1, active: 2, athletic: 3 };

/**
 * The rollover's physical work for the day that ended, at `at` (the start of the new day): the day's session (real
 * or presumed, from daySession), the model's step, the movement clock and the long-term changes. Mutates `state`
 * (`physical`, `dayExercise`). `net` is the day's intake − demand (null for a partial day) and `intake` the day's meal
 * points: a day with no meal recorded counts as balanced. The step is the model's own (modelStep).
 */
export function dailyPhysical({ state, profile, at, net = null, intake = 0, session, sick = false, held = false }) {
  const phys = state.physical;
  state.dayExercise = null;
  if (!phys) return;
  const step = intake > 0 && net !== null ? modelStep(net) : 0;
  const next = stepPhysical(phys, { profile, session, step, sick, held });
  const iso = at.toISOString();
  // The stiff clock: a presumed walk or workout counts at the end of its day; a day ill, pregnant or after giving
  // birth restarts it (no stiffness is told for those days). A real workout counts at its own time (lastExercise).
  if ((session && !session.real) || sick || held) next.movedAt = iso;
  const trend = { ...(next.trend || { shape: null, band: null }) };
  if (next.shape !== phys.shape) trend.shape = { dir: shapeDirection(phys.shape, next.shape), at: iso };
  if (next.band !== phys.band) trend.band = { dir: BAND_RANK[next.band] > BAND_RANK[phys.band] ? 'fitter' : 'less_fit', at: iso };
  next.trend = trend;
  state.physical = next;
}

// ------------------------------------------------------------ short states

const ms = (iso) => (iso ? Date.parse(iso) : NaN);

/** The last movement: the presumed clock or the last workout read from a scene, whichever is later. */
export function lastMovedMs(state) {
  const p = state.physical;
  const a = ms(p && p.movedAt);
  const b = ms(state.lastExercise && state.lastExercise.at);
  if (!Number.isFinite(a)) return b;
  if (!Number.isFinite(b)) return a;
  return Math.max(a, b);
}

/** Stiff: more than 60 h without a walk or a workout, and neither ill nor pregnant / after giving birth now. */
export function isStiff(state, atMs, { ill = false, held = false } = {}) {
  if (!state.physical || ill || held) return false;
  const moved = lastMovedMs(state);
  return Number.isFinite(moved) && atMs - moved > STIFF_AFTER_H * H;
}

/** Sore: inside the window an intense workout of a sedentary or normal Kin opened. */
export function isSore(state, atMs) {
  const from = ms(state.soreFrom);
  const until = ms(state.soreUntil);
  return Number.isFinite(from) && Number.isFinite(until) && atMs >= from && atMs < until;
}

/** The sore window an intense workout opens now, for a Kin whose band is sedentary or normal; null otherwise. */
export function soreWindow(phys, intensity, at) {
  if (intensity !== 'intense') return null;
  const band = bandOf(phys) || 'normal';
  if (FIT_BANDS.indexOf(band) >= 0) return null;
  const from = at.getTime() + SORE_DELAY_H * H;
  return { soreFrom: new Date(from).toISOString(), soreUntil: new Date(from + SORE_HOURS * H).toISOString() };
}

/** The long-term changes still within their 24 h, oldest kind first: shape, then band. */
export function activeTrends(phys, atMs) {
  const out = [];
  const t = phys && phys.trend;
  if (!t) return out;
  for (const k of ['shape', 'band']) {
    const x = t[k];
    if (x && x.dir && atMs >= Date.parse(x.at) && atMs - Date.parse(x.at) < TREND_NOTE_H * H) out.push(x.dir);
  }
  return out;
}

/**
 * The physical part of the status entry, for the screen and the note.
 * @returns {{ band: string, fitness: number, shape: string, setPoint: string, stiff: boolean, sore: boolean, trend: string[] }|null}
 */
export function physicalEntry(state, atMs, { ill = false, held = false } = {}) {
  const p = state.physical;
  if (!p) return null;
  return {
    band: p.band,
    fitness: Math.round(p.F),
    shape: p.shape,
    setPoint: p.seedShape,
    stiff: isStiff(state, atMs, { ill, held }),
    sore: isSore(state, atMs),
    trend: activeTrends(p, atMs),
  };
}
