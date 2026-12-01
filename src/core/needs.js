// The ten needs, their bands and the words the screen shows. Pure: no page, no Node.
// Every need runs from 0 to 100, and 0 is always the urgent end (Desire too: 100 is "satisfied").

/**
 * @typedef {'ok'|'mild'|'moderate'|'strong'} Band
 * @typedef {'Fine'|'Buzzed'|'Tipsy'|'Drunk'|'Very drunk'|'Hungover'} AlcoholState
 * @typedef {{ id: string, label: string, icon: string, facts: [string, string, string] }} Need
 */

/** In the order the screen shows them. `facts`: what the mild, moderate and strong bands say. */
/** @type {Need[]} */
export const NEEDS = [
  { id: 'hunger', label: 'Hunger', icon: 'hunger', facts: ['Hungry', 'Starving', 'Sick with hunger'] },
  { id: 'thirst', label: 'Thirst', icon: 'thirst', facts: ['Thirsty', 'Very thirsty', 'Dizzy with thirst'] },
  { id: 'energy', label: 'Energy', icon: 'energy', facts: ['Tired', 'Exhausted', 'Falling asleep'] },
  { id: 'bladder', label: 'Bladder', icon: 'bladder', facts: ['Needs the bathroom', 'Needs to go badly', 'At the limit'] },
  { id: 'hygiene', label: 'Hygiene', icon: 'hygiene', facts: ['Needs a shower', 'Feeling dirty', 'Smelly'] },
  { id: 'fun', label: 'Fun', icon: 'fun', facts: ['Needs a distraction', "Restless, hasn't done anything fun in a while", 'Seriously bored, craving something engaging'] },
  { id: 'social', label: 'Social', icon: 'social', facts: ['Wants company', 'Craving warm, genuine company', 'Feeling isolated'] },
  { id: 'solitude', label: 'Solitude', icon: 'solitude', facts: ['Could use some quiet space', 'Socially drained, needs alone time', 'Overstimulated, really needs to be alone'] },
  { id: 'mental', label: 'Mental', icon: 'mental', facts: ['Head feels a bit tired, could use a short break', 'Mentally drained, hard to concentrate', "Mentally fried, can't focus or process much right now"] },
  { id: 'desire', label: 'Desire', icon: 'desire', facts: ['Desire a bit high', 'High desire', 'Very high desire'] },
];

export const NEED_IDS = NEEDS.map((n) => n.id);

/** @param {string} id */
export const needOf = (id) => NEEDS.find((n) => n.id === id) || null;

/** The bands, from the top of the bar down: `from` is the lowest value in the band. */
export const BANDS = [
  { band: 'ok', from: 50, to: 100 },
  { band: 'mild', from: 30, to: 49 },
  { band: 'moderate', from: 15, to: 29 },
  { band: 'strong', from: 0, to: 14 },
];

/** A value kept between 0 and 100 (anything that is not a number is 0). */
export function clampValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, n));
}

/** Whole-number 0–100 value, shared by the screen, bands, notes and cross-need thresholds so they never disagree. */
export function uiVal(v) {
  return Math.round(clampValue(v));
}

/** The band of a value: 50 and up is fine, 30 to 49 mild, 15 to 29 moderate, below 15 strong. */
/** @returns {Band} */
export function bandOf(value) {
  const v = uiVal(value);
  if (v >= 50) return 'ok';
  if (v >= 30) return 'mild';
  if (v >= 15) return 'moderate';
  return 'strong';
}

const BAND_RANK = { ok: 0, mild: 1, moderate: 2, strong: 3 };

/**
 * The band with a deadband on the way back up: it falls at once (49 / 29 / 14) but rises only `deadband` points past
 * the edge (strong to moderate at 18, moderate to mild at 33, mild to ok at 53), so a value wobbling around an edge
 * does not flip what the Kin is told on every check.
 * @param {number} value @param {Band} [prevBand] @param {number} [deadband]
 * @returns {Band}
 */
export function bandWithHysteresis(value, prevBand = 'ok', deadband = 3) {
  const v = uiVal(value);
  const raw = bandOf(v);
  if (!(prevBand in BAND_RANK) || BAND_RANK[raw] >= BAND_RANK[prevBand]) return raw;
  let b = prevBand;
  if (b === 'strong' && v >= 15 + deadband) b = 'moderate';
  if (b === 'moderate' && v >= 30 + deadband) b = 'mild';
  if (b === 'mild' && v >= 50 + deadband) b = 'ok';
  return b;
}

/** What a need's band says ("Fine" for the top band, never sent to the Kin). `band` defaults to the value's own. */
export function factOf(needId, value, band = bandOf(value)) {
  const need = needOf(needId);
  if (!need || band === 'ok') return 'Fine';
  return need.facts[{ mild: 0, moderate: 1, strong: 2 }[band]];
}

/** The words of each band for one need, top to bottom (the detail's legend). */
export function bandWords(needId) {
  const need = needOf(needId);
  return BANDS.map((b, i) => ({ ...b, text: i === 0 ? 'Fine' : (need ? need.facts[i - 1] : '') }));
}

/**
 * The bar of ten squares, one per ten points: how many are full, and how much of the next one (in tenths, 0 to 9).
 * 34 is three full squares and the fourth filled to 40%.
 */
export function squaresOf(value) {
  const v = uiVal(value);
  return { full: Math.floor(v / 10), part: v % 10 };
}

// ------------------------------------------------------------ alcohol, health, cycle and mood words

/** Factual alcohol descriptions for the [body] note (silent when sober and not hungover). */
export const ALCOHOL_NOTES = {
  Buzzed: 'slightly buzzed (warm, relaxed)',
  Tipsy: 'tipsy (lightheaded, looser focus)',
  Drunk: 'drunk (coordination and focus are impaired)',
  'Very drunk': 'very drunk (dizzy, sluggish, hard to keep up)',
  Hungover: 'hungover (headache, dry mouth, sluggish after drinking last night)',
};

/**
 * Canonical alcohol state: 'Fine' (< 0.8u and not hungover), 'Buzzed', 'Tipsy', 'Drunk', 'Very drunk', or 'Hungover'.
 * Hangover only activates once alcoholUnits has cleared below 0.8u, so it is never simultaneous with intoxication.
 * @returns {AlcoholState}
 */
export function alcoholStateOf(alcoholUnits = 0, hungover = false) {
  const u = Number(alcoholUnits) || 0;
  if (u >= 5.5) return 'Very drunk';
  if (u >= 3.5) return 'Drunk';
  if (u >= 2.0) return 'Tipsy';
  if (u >= 0.8) return 'Buzzed';
  return hungover ? 'Hungover' : 'Fine';
}

export const CONDITIONS = {
  cold: 'A cold',
  flu: 'The flu',
  stomach: 'An upset stomach',
  allergy: 'An allergy attack',
  headache: 'A bad headache',
};
/** Whether `c` is one of the conditions (own keys only: 'constructor' or '__proto__' are not illnesses). */
export function isCondition(c) {
  return typeof c === 'string' && Object.prototype.hasOwnProperty.call(CONDITIONS, c);
}
export const STAGES = { start: 'Starting', peak: 'At its peak', recovery: 'Getting better' };
/** Where an illness's progress (0 to 1) enters each stage; the stage follows progress, so it never goes back. */
export const STAGE_FROM = { start: 0, peak: 0.2, recovery: 0.7 };
export function stageOf(progress) {
  return progress >= STAGE_FROM.recovery ? 'recovery' : progress >= STAGE_FROM.peak ? 'peak' : 'start';
}
/** "Day N of M" of an illness, from its progress and its length in hours (an illness of hours is day 1 of 1). */
export function illnessDays(progress, baseHours) {
  const days = Math.max(1, Math.round(baseHours / 24));
  return { day: Math.min(days, Math.floor((progress * baseHours) / 24) + 1), days };
}
/** The cycle's phases as status.json keeps them (cycle.js works them out), with the screen's words. */
export const CYCLE_PHASES = { period: 'Period', fertile: 'Fertile window', pms: 'PMS', none: '', late: 'Period late', pregnant: 'Pregnant', labor: 'Labor', postpartum: 'Postpartum' };

/** The mood list asked to the Kin (spec, section 10): The Sims 4's emotions and a few more. */
export const MOODS = ['fine', 'happy', 'content', 'playful', 'flirty', 'affectionate', 'confident', 'focused', 'inspired', 'energized', 'relieved', 'bored', 'tense', 'anxious', 'sad', 'lonely', 'irritated', 'angry', 'jealous', 'embarrassed', 'guilty', 'scared', 'uncomfortable', 'dazed'];
export const MOOD_ABOUT = ['myself', 'my body', 'the person', 'someone else', 'a situation', 'nothing in particular'];

/** "Irritated, about someone else"; the person is "you" on the screen. */
export function moodLine(mood) {
  if (!mood) return '';
  const word = mood.mood.charAt(0).toUpperCase() + mood.mood.slice(1);
  if (!mood.about || mood.about === 'nothing in particular') return word;
  const about = { myself: 'themself', 'my body': 'the body', 'the person': 'you' }[mood.about] || mood.about;
  return `${word}, about ${about}`;
}
