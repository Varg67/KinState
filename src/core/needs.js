// The eight needs, their bands and the words the screen shows (spec, sections 3 and 6). Pure: no page, no Node.
// Every need runs from 0 to 100, and 0 is always the urgent end (Desire too: 100 is "satisfied").

/**
 * @typedef {'ok'|'mild'|'moderate'|'strong'} Band
 * @typedef {{ id: string, label: string, icon: string, facts: [string, string, string] }} Need
 */

/** In the order the screen shows them (The Sims' order, then Desire). `facts`: what the mild, moderate and strong bands say. */
/** @type {Need[]} */
export const NEEDS = [
  { id: 'hunger', label: 'Hunger', icon: 'hunger', facts: ['Hungry', 'Starving', 'Sick with hunger'] },
  { id: 'thirst', label: 'Thirst', icon: 'thirst', facts: ['Thirsty', 'Very thirsty', 'Dizzy with thirst'] },
  { id: 'energy', label: 'Energy', icon: 'energy', facts: ['Tired', 'Exhausted', 'Falling asleep'] },
  { id: 'bladder', label: 'Bladder', icon: 'bladder', facts: ['Needs the bathroom', 'Needs to go badly', 'At the limit'] },
  { id: 'hygiene', label: 'Hygiene', icon: 'hygiene', facts: ['Needs a shower', 'Feeling dirty', 'Smelly'] },
  { id: 'fun', label: 'Fun', icon: 'fun', facts: ['Needs a distraction', 'Long without fun', 'Days with nothing to do'] },
  { id: 'social', label: 'Social', icon: 'social', facts: ['Wants company', 'Misses people', 'Isolated'] },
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

/** The band of a value: 50 and up is fine, 30 to 49 mild, 15 to 29 moderate, below 15 strong. */
/** @returns {Band} */
export function bandOf(value) {
  const v = Math.round(clampValue(value));
  if (v >= 50) return 'ok';
  if (v >= 30) return 'mild';
  if (v >= 15) return 'moderate';
  return 'strong';
}

/** What a need's band says ("Fine" for the top band, never sent to the Kin). */
export function factOf(needId, value) {
  const need = needOf(needId);
  const band = bandOf(value);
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
  const v = Math.round(clampValue(value));
  return { full: Math.floor(v / 10), part: v % 10 };
}

// ------------------------------------------------------------ health, cycle and mood words

export const CONDITIONS = { cold: 'A cold', flu: 'The flu', stomach: 'An upset stomach', allergy: 'An allergy attack' };
export const STAGES = { start: 'Starting', peak: 'At its peak', recovery: 'Getting better' };
export const CYCLE_PHASES = { period: 'Period', fertile: 'Fertile window', pms: 'PMS', none: '' };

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
