// Health (spec C2): a rare daily draw of a cold, the flu or an upset stomach; headaches from triggers in the body's
// state; allergy flares only when the profile lists allergies. An illness moves on a monotonic `progress` from 0 to 1
// (start < 0.20 <= peak < 0.70 <= recovery), so its stage never goes back however the recovery speed swings. After a
// cold, flu or stomach bug, the Kin is immune to the daily draw for 14 to 21 days.
// Calibrated in docs/specs-and-audits/audit/agent3/test_subsystems.mjs (testSubsystem2Health): normal immunity gives
// one onset every 65 to 90 days on average; the worst case (weak, sleep debt, bad habits, overtraining) no less
// than one every 30 days. Every draw is deterministic: mulberry32(fnv1a(`${kinId}:${day}:health`)).
// Pure: no Node.
import { dailyRng } from './rng.js';
import { stageOf, illnessDays } from './needs.js';
import { isFit } from './physical.js';

export const INFECTIONS = ['cold', 'flu', 'stomach'];
/** The passive daily chance of an infection before the profile and lifestyle multipliers. */
export const BASE_DAILY_P = 0.016;
export const IMMUNITY_CHANCE = { weak: 1.5, normal: 1.0, strong: 0.6 };
export const IMMUNITY_DUR = { weak: 1.25, normal: 1.0, strong: 0.8 };
export const LIFESTYLE = { sleepDebt: 2.0, badHabits: 1.5, overtraining: 1.4 };
export const LIFESTYLE_CAP = 3.0;
/** Fitness band active or athletic (physical.js): the infection chance ×0.8 (spec C3.2, "Imunidade × 0.8"). */
export const ACTIVE_ROUTINE = 0.8;
/** Which infection the daily draw gives: cold 55 %, stomach 25 %, flu 20 %. */
export const ONSET_MIX = [['cold', 0.55], ['stomach', 0.80], ['flu', 1]];
/** Length in hours: [shortest, spread]; the length is shortest + roll × spread (× IMMUNITY_DUR for infections). */
export const BASE_HOURS = { cold: [72, 48], flu: [120, 48], stomach: [24, 24], headache: [4, 8], allergy: [6, 12] };
export const IMMUNE_DAYS = [14, 8]; // 14 + floor(roll × 8): 14 to 21 days
export const RECOVERY = { care: 1.3, normal: 1.0, abuse: 0.7 };
/** A day with any headache trigger has one chance of a headache: this, +25 % per extra trigger, ×1.4 overtrained. */
export const HEADACHE_P = 0.2;
export const HEADACHE_P_MAX = 0.6;
/** With allergies on the profile: the chance of a flare on a day, at a drawn time between 08:00 and 22:00. */
export const ALLERGY_DAILY_P = 0.03;

const H = 3600e3;
/** Milliseconds since `iso`; NaN (every comparison false) when there is none. */
const since = (iso, atMs) => (iso ? atMs - Date.parse(iso) : NaN);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** "2026-11-30" + n days. */
export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * 864e5);
  const pad = (x) => String(x).padStart(2, '0');
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The day's draws, always taken in the same order so each keeps its meaning. */
export function healthRolls(kinId, day) {
  const r = dailyRng(kinId, day, 'health');
  return {
    infect: r(), pick: r(), length: r(), immune: r(),
    headache: r(), headacheLength: r(),
    allergy: r(), allergyLength: r(), allergyAtMin: 8 * 60 + Math.floor(r() * 14 * 60),
  };
}

/** A new illness at its start. */
export function newIllness(condition, lengthRoll, profile, at) {
  const [min, spread] = BASE_HOURS[condition];
  const dur = INFECTIONS.indexOf(condition) >= 0 ? (IMMUNITY_DUR[profile && profile.immunity] || 1) : 1;
  const baseHours = round((min + lengthRoll * spread) * dur, 4);
  return { condition, stage: 'start', progress: 0, baseHours, onsetAt: at ? at.toISOString() : null, ...illnessDays(0, baseHours) };
}

/** The lifestyle multiplier on the daily chance, capped at ×3. */
export function lifestyleMult(flags = {}) {
  return Math.min(LIFESTYLE_CAP,
    (flags.sleepDebt ? LIFESTYLE.sleepDebt : 1) * (flags.badHabits ? LIFESTYLE.badHabits : 1) * (flags.overtraining ? LIFESTYLE.overtraining : 1));
}

/** pDaily = 0.016 × immunity × min(3, lifestyle) × (0.8 with an active routine). */
export function infectionChance(profile, flags = {}) {
  return BASE_DAILY_P * (IMMUNITY_CHANCE[profile && profile.immunity] || 1) * lifestyleMult(flags) * (flags.activeRoutine ? ACTIVE_ROUTINE : 1);
}

/**
 * The daily draw at the turn of `day`: an infection or nothing. No draw during an infection (cold, flu, stomach) or
 * inside the immunity window; a headache or an allergy flare does not stop it, and an infection drawn replaces it.
 * @returns {object|null} the health after the draw (the same one when there was no draw)
 */
export function dailyHealth({ kinId, day, health, immuneUntil, profile, flags, at }) {
  const current = health || null;
  if (!kinId) return current;
  // The day's rolls are always the same, whatever the state: no run boundary can shift a later draw.
  const r = healthRolls(kinId, day);
  if (current && INFECTIONS.indexOf(current.condition) >= 0) return current;
  if (immuneUntil && day < immuneUntil) return current;
  if (r.infect >= infectionChance(profile, flags)) return current;
  const condition = ONSET_MIX.find(([, upTo]) => r.pick < upTo)[0];
  return newIllness(condition, r.length, profile, at);
}

/** The first day the daily draw comes back after a cure on `cureDay`. */
export function immuneUntilAfter(kinId, cureDay) {
  const [min, spread] = IMMUNE_DAYS;
  return addDays(cureDay, min + Math.floor(healthRolls(kinId, cureDay).immune * spread));
}

/**
 * How fast the illness moves now: ×1.3 with care (asleep, or resting with Thirst at 50 or more), ×0.7 when the body
 * is abused (drunk, at zero Energy, awake 20 h or more, a moderate or intense workout in the last 3 h of the illness).
 * Abuse wins over care.
 */
export function recoverySpeed({ asleep, state = {}, values = {}, health, atMs }) {
  const ex = state.lastExercise;
  const workedOut = Boolean(ex && ex.intensity !== 'light' && since(ex.at, atMs) <= 3 * H
    && (!health || !health.onsetAt || Date.parse(ex.at) >= Date.parse(health.onsetAt)));
  const abuse = (state.alcoholUnits || 0) >= 0.8 || Boolean(state.zeroEnergySince)
    || (!asleep && since(state.awakeSince, atMs) >= 20 * H) || workedOut;
  if (abuse) return RECOVERY.abuse;
  const resting = state.cognitiveMode === 'quiet_rest' && (values.thirst === undefined || values.thirst >= 50);
  return asleep || resting ? RECOVERY.care : RECOVERY.normal;
}

/** Moves an illness on by `hours` at `speed`. A health without a length (an old static record) does not move. */
export function advanceHealth(health, hours, speed) {
  if (!health || !Number.isFinite(health.baseHours) || health.baseHours <= 0) return { health, cured: false };
  const progress = (health.progress || 0) + (hours * speed) / health.baseHours;
  if (progress >= 1) return { health: null, cured: true };
  return { health: { ...health, progress, stage: stageOf(progress), ...illnessDays(progress, health.baseHours) }, cured: false };
}

/**
 * The lifestyle flags of the day that just ended, from what the engine already keeps. Value-based signals that the
 * app cannot explain yet (the needs only go down while the chat is not read) are left out; see the spec, section 7.
 *   sleepDebt     last night's main sleep under 6 h (lastNightSleepHours: a daytime collapse or a nap is not it)
 *   badHabits     the day's balance a strong surplus, or a strong deficit with meals actually recorded; or heavy
 *                 drinking (3.5 units or more at the peak, or a hangover in the last 24 h)
 *   overtraining  an intense workout started with Energy under 25 in the last 72 h
 *   activeRoutine the fitness band is active or athletic (Physical, the one source of the ×0.8: a single workout no
 *                 longer counts on its own, so the two are never applied together)
 */
export function lifestyleFlags({ state = {}, atMs, balance = null, intake = 0 }) {
  const heavyDrinking = (state.alcoholPeakUnits || 0) >= 3.5 || (state.alcoholUnits || 0) >= 3.5
    || since(state.hungoverUntil, atMs) <= 24 * H;
  return {
    sleepDebt: state.lastNightSleepHours != null && state.lastNightSleepHours < 6,
    badHabits: balance === 'strong_surplus' || (balance === 'strong_deficit' && intake > 0) || heavyDrinking,
    overtraining: since(state.overtrainedAt, atMs) <= 72 * H,
    activeRoutine: isFit(state.physical),
  };
}

/**
 * Headache triggers active now (awake only): dehydration (Thirst under 30 for 3 h, with a drink seen in the last
 * 24 h, so a Thirst that only fell because the chat is not read does not count), sleep debt (main sleep under 5 h last night),
 * intense mental strain (a scene of intense strain, or focused work with Mental under 15 for 1 h: a low Mental alone
 * is chronic while the chat is not read, and would give a headache every few days) and a caffeine crash under way.
 */
export function headacheTriggers({ asleep, state = {}, atMs }) {
  if (asleep) return 0;
  let n = 0;
  if (since(state.dehydratedSince, atMs) >= 3 * H && since(state.lastDrinkAt, atMs) <= 24 * H) n += 1;
  if (state.lastNightSleepHours != null && state.lastNightSleepHours < 5) n += 1;
  if (state.cognitiveMode === 'intense_strain' || (state.cognitiveMode === 'focused_work' && since(state.lowMentalSince, atMs) >= H)) n += 1;
  if ((state.caffeineLoan || 0) > 0 && state.caffeineCrashAt && atMs >= Date.parse(state.caffeineCrashAt)) n += 1;
  return n;
}

export function headacheChance(triggers, overtraining = false) {
  if (!triggers) return 0;
  return Math.min(HEADACHE_P_MAX, HEADACHE_P * (1 + 0.25 * (triggers - 1)) * (overtraining ? LIFESTYLE.overtraining : 1));
}

/** The day's one headache check, at the first moment a trigger is on. */
export function maybeHeadache({ rolls, triggers, overtraining, profile, at }) {
  return rolls.headache < headacheChance(triggers, overtraining) ? newIllness('headache', rolls.headacheLength, profile, at) : null;
}

/** The day's one allergy check, at the drawn time; only with allergies on the profile. */
export function maybeAllergy({ rolls, profile, at }) {
  if (!profile || !profile.allergies) return null;
  return rolls.allergy < ALLERGY_DAILY_P ? newIllness('allergy', rolls.allergyLength, profile, at) : null;
}
