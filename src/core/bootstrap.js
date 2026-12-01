// The first activation (Template 1 JSON v2): one out-of-character JSON directive read per top-level key so a single
// slipped field is asked again alone (fallback 70 / "healthy"). Converts validated facts into the 10 starting values,
// initial health, refill history and initial engine state. Pure: no Node.
import { clampValue, uiVal } from './needs.js';
import { parseJsonObject } from './json.js';
import { oneLine, normalizeProfile } from './state.js';
import { BOOTSTRAP_KEYS } from './prompts.js';
import {
  MEAL_REFILL, DRINK_VOLUMES, DRINK_BLADDER, CAFFEINE_BASE, CAFFEINE_DOSE_EQUIV,
  STANDARD_DRINKS, APPETITE_MULT, ALCOHOL_TOLERANCE_MULT, HYDRATION_MULT,
} from './engine.js';

// ------------------------------------------------------------ reading the JSON answer

const MAX_HOURS = 14 * 24;
const WORD_NUMBERS = { zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

const isObj = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** "3", "2.5", "0,5", "about 3 hours", "2-3", "half an hour", "30 min", "just now" -> hours; null when unreadable. */
export function parseHours(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= MAX_HOURS ? round(value, 2) : null;
  }
  const s = String(value ?? '').toLowerCase().replace(/,(\d)/g, '.$1').trim();
  // Remove range separators from the sign check so "2 - 3" stays a valid range.
  const signed = s.replace(/(\d)\s*[-–]\s*(?=\d)/g, '$1 to ');
  if (!s || /[-−]\s*(?:\d|\.\d)/.test(signed)) return null;
  if (/\b(just now|right now|now)\b/.test(s) && !/\d/.test(s)) return 0;
  if (/\bhalf an? hour\b|\bhalf hour\b/.test(s)) return 0.5;
  const minutes = /(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b/.exec(s);
  const range = /(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/.exec(s);
  const fraction = /\b(\d+)\s*\/\s*(\d+)\b/.exec(s);
  const number = /(\d+(?:\.\d+)?)/.exec(s);
  const word = new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join('|')})\\b\\s*(?:hours?|h)\\b`).exec(s);
  let h = null;
  if (minutes && !/\bh(ours?)?\b/.test(s)) h = Number(minutes[1]) / 60;
  else if (range) h = (Number(range[1]) + Number(range[2])) / 2;
  else if (fraction && Number(fraction[2])) h = Number(fraction[1]) / Number(fraction[2]);
  else if (number) h = Number(number[1]);
  else if (word) h = WORD_NUMBERS[word[1]];
  if (h === null || !Number.isFinite(h) || h < 0 || h > MAX_HOURS) return null;
  return round(h, 2);
}

/** Picks one canonical option word (synonyms converted; two options echoed back returns null). */
function pickOption(value, options) {
  if (value === null || value === undefined || typeof value === 'object' || typeof value === 'boolean') return null;
  const s = ` ${String(value).toLowerCase().replace(/[^a-z0-9_ ]+/g, ' ')} `;
  const hits = Object.entries(options).filter(([, words]) => words.some((w) => s.includes(` ${w} `))).map(([o]) => o);
  return hits.length === 1 ? hits[0] : null;
}

const FULL_PORTIONS = { light: ['light', 'small'], normal: ['normal', 'regular', 'medium', 'usual'], heavy: ['heavy', 'big', 'large', 'seconds'] };
const PORTIONS = { snack: ['snack', 'bite', 'bites', 'piece of fruit'], ...FULL_PORTIONS };
const FOOD_PROFILES = { sugary: ['sugary', 'sweet', 'sweets', 'pastry', 'candy'], balanced: ['balanced', 'healthy', 'normal', 'regular'], rich: ['rich', 'heavy', 'fried', 'fatty', 'creamy', 'fast food', 'greasy'] };
const AMOUNTS = { sip: ['sip', 'sips', 'few sips'], glass: ['glass', 'cup', 'mug', 'can', 'shot'], bottle: ['bottle', '500 ml', '500ml', 'pint'], large: ['large', 'liter', 'litre', '1 l', '1l', 'carafe', 'pitcher'] };
const TYPES = {
  regular: ['regular', 'water', 'juice', 'milk', 'decaf', 'herbal tea', 'herbal', 'lemonade', 'smoothie'],
  caffeinated: ['caffeinated', 'coffee', 'tea', 'cola', 'coke', 'espresso', 'latte', 'energy drink', 'matcha'],
  alcoholic: ['alcoholic', 'alcohol', 'beer', 'wine', 'spirits', 'whiskey', 'whisky', 'vodka', 'rum', 'gin', 'cocktail', 'sake', 'cider'],
};
const ALCOHOL_STRENGTHS = {
  none: ['none', 'no', 'zero'],
  light: ['light', 'beer', 'cider', 'spritz', 'seltzer'],
  medium: ['medium', 'wine', 'prosecco', 'champagne', 'sake'],
  strong: ['strong', 'spirits', 'whiskey', 'whisky', 'vodka', 'rum', 'gin', 'tequila', 'cocktail', 'shot'],
};
const SLEEP_STATES = {
  awake: ['awake', 'up'],
  main_sleep: ['main_sleep', 'main sleep', 'sleeping', 'asleep', 'still sleeping'],
  napping: ['napping', 'nap'],
};
const QUALITIES = { poor: ['poor', 'bad', 'restless', 'interrupted', 'light'], okay: ['okay', 'ok', 'fine', 'usual', 'normal', 'good', 'decent'], great: ['great', 'excellent', 'restful', 'deep', 'amazing'] };
const SINCE = {
  resting: ['resting', 'mostly resting', 'rested', 'relaxing'],
  ordinary: ['ordinary', 'ordinary activity', 'normal', 'usual', 'regular'],
  sweaty: ['sweaty', 'got sweaty', 'sweat', 'sweated', 'workout', 'gym', 'exercise'],
  dirty: ['dirty', 'mud', 'grime', 'mess', 'messy', 'filthy'],
};
const SOCIAL_STATES = { alone: ['alone', 'solo', 'by myself'], interacting: ['interacting', 'together', 'talking', 'chatting', 'with someone'] };
const SOCIAL_MODES = { none: ['none'], text: ['text', 'message', 'messaging', 'chat'], call: ['call', 'phone', 'video', 'voice'], in_person: ['in_person', 'in person', 'face to face', 'live'], group: ['group', 'party', 'crowd'] };
const SOCIAL_TONES = { none: ['none'], warm: ['warm', 'genuine', 'close', 'affectionate', 'friendly'], casual: ['casual', 'light', 'normal', 'pleasant', 'neutral'], tense: ['tense', 'draining', 'argument', 'conflict', 'awkward', 'fighting'] };
const FUN_OPTIONS = { engaged: ['engaged', 'absorbed', 'fun', 'entertained', 'great'], okay: ['okay', 'ok', 'fine', 'normal', 'content'], restless: ['restless', 'understimulated', 'fidgety'], bored: ['bored', 'dull', 'nothing to do'] };
const MENTAL_OPTIONS = { fresh: ['fresh', 'sharp', 'clear', 'alert', 'focused'], okay: ['okay', 'ok', 'fine', 'normal', 'steady'], foggy: ['foggy', 'tired', 'scattered', 'unfocused'], drained: ['drained', 'fried', 'exhausted', 'overwhelmed', 'spent'] };
const DESIRES = { none: ['none', 'no', 'absent', 'nothing', 'zero'], low: ['low', 'faint', 'slight', 'mild'], moderate: ['moderate', 'medium', 'noticeable'], high: ['high', 'strong', 'intense'] };
const HEALTH_OPTIONS = { healthy: ['healthy', 'fine', 'none', 'well', 'normal'], cold: ['cold', 'sniffles'], flu: ['flu', 'fever'], stomach: ['stomach', 'nausea', 'upset stomach'], headache: ['headache', 'migraine'], allergy: ['allergy', 'allergies', 'allergic'] };

function drinkType(rawType, rawName) {
  if (/\bdecaf\b|\bherbal\b/i.test(`${rawType ?? ''} ${rawName ?? ''}`)) return 'regular';
  return pickOption(rawType, TYPES) || pickOption(rawName, TYPES);
}

function cleanName(v) {
  const s = oneLine(String(v ?? '').replace(/_{2,}/g, ''), 40);
  return /^(none|nothing|n\/?a|unknown|-+|\?+)$/i.test(s) ? '' : s;
}

const word = (v) => String(v ?? '').trim().toLowerCase();

const KEY_READERS = {
  full_meal(v) {
    if (!isObj(v)) return null;
    const h = parseHours(v.h);
    const portion = pickOption(v.portion, FULL_PORTIONS);
    return h === null || !portion ? null : { h, portion };
  },
  food(v) {
    if (!isObj(v)) return null;
    const h = parseHours(v.h);
    const portion = pickOption(v.portion, PORTIONS);
    if (h === null || !portion) return null;
    const profile = pickOption(v.profile, FOOD_PROFILES) || 'balanced';
    return { name: cleanName(v.name), h, portion, profile };
  },
  drink(v) {
    if (!isObj(v)) return null;
    const h = parseHours(v.h);
    const amount = pickOption(v.amount, AMOUNTS);
    if (h === null || !amount) return null;
    const name = cleanName(v.name);
    const type = drinkType(v.type, name) || 'regular';
    let alcohol = 'none';
    if (type === 'alcoholic') {
      const picked = pickOption(v.alcohol, ALCOHOL_STRENGTHS);
      const fromName = pickOption(name, ALCOHOL_STRENGTHS);
      alcohol = (picked && picked !== 'none' ? picked : null) || (fromName && fromName !== 'none' ? fromName : null) || 'light';
    }
    return { name, h, amount, type, alcohol };
  },
  sleep(v) {
    if (!isObj(v)) return null;
    const state = pickOption(v.state, SLEEP_STATES);
    const slept_h = parseHours(v.slept_h);
    if (!state || slept_h === null) return null;
    const ended_h = state === 'main_sleep' ? 0 : parseHours(v.ended_h);
    if (ended_h === null) return null;
    const quality = pickOption(v.quality, QUALITIES) || 'okay';
    const napsRaw = state === 'main_sleep' ? 0 : (/\b(no|none)\b/i.test(String(v.naps_h ?? '')) ? 0 : (parseHours(v.naps_h) ?? 0));
    return { state, slept_h, ended_h, quality, naps_h: Math.min(napsRaw, ended_h) };
  },
  bathroom_h(v) {
    return parseHours(isObj(v) ? v.h : v);
  },
  hygiene(v) {
    if (!isObj(v)) return null;
    const shower_h = parseHours(v.shower_h ?? v.h);
    const since = pickOption(v.since, SINCE);
    return shower_h === null || !since ? null : { shower_h, since };
  },
  social(v) {
    if (!isObj(v)) return null;
    const state = pickOption(v.state, SOCIAL_STATES);
    const h = parseHours(v.h);
    if (!state || h === null) return null;
    if (state === 'alone') return { state: 'alone', h, mode: 'none', tone: 'none' };
    const pickedMode = pickOption(v.mode, SOCIAL_MODES);
    const pickedTone = pickOption(v.tone, SOCIAL_TONES);
    return {
      state: 'interacting',
      h,
      mode: pickedMode && pickedMode !== 'none' ? pickedMode : 'in_person',
      tone: pickedTone && pickedTone !== 'none' ? pickedTone : 'casual',
    };
  },
  fun(v) { return pickOption(v, FUN_OPTIONS); },
  mental(v) { return pickOption(v, MENTAL_OPTIONS); },
  desire(v) { return pickOption(v, DESIRES); },
  health(v, { allergies }) {
    const h = pickOption(v, HEALTH_OPTIONS);
    if (!h) return null;
    return h === 'allergy' && !allergies ? 'healthy' : h;
  },
};

function shiftFact(key, fact, shiftH) {
  if (!shiftH) return fact;
  const back = (x) => Math.max(0, round(x - shiftH, 2));
  if (key === 'bathroom_h') return back(fact);
  if (key === 'full_meal' || key === 'food' || key === 'drink') return { ...fact, h: back(fact.h) };
  if (key === 'hygiene') return { ...fact, shower_h: back(fact.shower_h) };
  if (key === 'sleep') {
    if (fact.state === 'main_sleep') return { ...fact, slept_h: Math.max(0, round(fact.slept_h - shiftH, 2)) };
    const ended = back(fact.ended_h);
    return { ...fact, ended_h: ended, naps_h: Math.min(fact.naps_h, ended) };
  }
  if (key === 'social') return { ...fact, h: back(fact.h) };
  return fact;
}

/**
 * Parses and validates a Template 1 JSON v2 reply key-by-key.
 * Rejects copied example ("pear slices" + "barley tea") and non-JSON replies with fixed-word errors only.
 * @param {string} text
 * @param {{ keys?: string[], allergies?: boolean, shiftH?: number }} [options]
 * @returns {{ ok: true, facts: Object<string, any> } | { ok: false, error: string }}
 */
export function readBootstrap(text, { keys = BOOTSTRAP_KEYS, allergies = true, shiftH = 0 } = {}) {
  const parsed = parseJsonObject(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const v = parsed.value;
  if (!isObj(v)) return { ok: false, error: 'The answer is not a JSON object.' };
  if (isObj(v.food) && isObj(v.drink) && word(v.food.name) === 'pear slices' && word(v.drink.name) === 'barley tea') {
    return { ok: false, error: 'The answer copied the example.' };
  }
  const facts = {};
  for (const key of keys) {
    const reader = KEY_READERS[key];
    if (!reader || !(key in v)) continue;
    const f = reader(v[key], { allergies });
    if (f !== null) facts[key] = shiftFact(key, f, shiftH);
  }
  if (!Object.keys(facts).length) return { ok: false, error: 'None of the expected JSON keys could be read.' };
  return { ok: true, facts };
}

/** Convenience wrapper returning `{ [key]: fact }` ({} when unreadable). */
export function readAnswer(text, options = {}) {
  const r = readBootstrap(text, options);
  return r.ok ? r.facts : {};
}

// ------------------------------------------------------------ from facts to starting values

const SLEEP_QUALITY = { poor: 0.7, okay: 1, great: 1.15 };
const ACTIVITY = { resting: 0.8, ordinary: 1, sweaty: 1, dirty: 1 };
const PERS_SOCIAL = { introvert: 0.6, neutral: 1.0, extrovert: 1.3 };
const PERS_SOLITUDE = { introvert: 1.5, neutral: 1.0, extrovert: 0.5 };
const MODE_SOCIAL = { text: 0.7, call: 1.0, in_person: 1.0, group: 1.0 };
const TONE_SOCIAL = { warm: 1.2, casual: 0.7, tense: 0.2 };
const MODE_SOLITUDE = { text: 0.4, call: 1.0, in_person: 1.0, group: 1.6 };
const PROF_MULT = { sugary: 1.2, balanced: 1.0, rich: 0.9 };
const PROF_DUR = { sugary: 2, balanced: 0, rich: 3 };
const FUN_START = { engaged: 85, okay: 62, restless: 36, bored: 16 };
const MENTAL_START = { fresh: 85, okay: 62, foggy: 36, drained: 16 };
const DESIRE_START = { none: 100, low: 65, moderate: 40, high: 25 };
const CONDITION_DAYS = { cold: 4, flu: 6, stomach: 2, allergy: 1, headache: 1 };

const ATE_AT = 30;
const DRANK_AT = 40;
const BED_AT = 20;
export const NOT_READ_START = 70;

/** Awake and asleep hours inside the interval [fromAgo, toAgo] hours before `at`. */
function splitInterval(fromAgo, toAgo, sleep) {
  const span = Math.max(0, toAgo - fromAgo);
  if (!sleep || span === 0) return { awake: span, asleep: 0 };
  const sFrom = sleep.state === 'main_sleep' ? 0 : sleep.ended_h;
  const sTo = sFrom + sleep.slept_h;
  const asleep = Math.max(0, Math.min(toAgo, sTo) - Math.max(fromAgo, sFrom));
  return { awake: Math.max(0, span - asleep), asleep };
}

function split(h, sleep) {
  return splitInterval(0, h, sleep);
}

function lostInterval(rate, asleepMult, fromAgo, toAgo, sleep) {
  const { awake, asleep } = splitInterval(fromAgo, toAgo, sleep);
  return rate * awake + rate * asleepMult * asleep;
}

function lost(rate, asleepMult, h, sleep) {
  return lostInterval(rate, asleepMult, 0, h, sleep);
}

const start = (v) => uiVal(v);
const hoursText = (h) => (h === 0 ? 'just now' : `${h} h ago`);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Computes starting values for all 10 needs, refill history, initial health, and initial engine state.
 * @param {Object<string, any>} facts
 * @param {Date} at
 * @param {import('./state.js').Profile} [rawProfile]
 */
export function startingValues(facts, at, rawProfile) {
  const profile = normalizeProfile(rawProfile);
  const answers = {};
  const recent = [];
  const ago = (h) => new Date(at.getTime() - h * 3600e3).toISOString();
  const ahead = (h) => new Date(at.getTime() + h * 3600e3).toISOString();
  const add = (need, h, what, delta) => recent.push({ need, at: ago(h), what, where: 'before tracking', delta: Math.round(delta) });

  const sleep = facts.sleep || null;
  const drink = facts.drink || null;
  /** @type {Partial<import('./state.js').Engine>} */
  const body = {};

  // 1. Hunger (full_meal + food chronological simulation with capped 2h/3h profile windows: Fix H-3)
  if (facts.full_meal || facts.food) {
    const fm = facts.full_meal || null;
    const fd = facts.food || null;
    const baseRate = clamp(10 * (APPETITE_MULT[profile.appetite] ?? 1.0), 5, 16);
    const decaySpan = (vStart, totalAgo, endAgo, prof) => {
      const span = Math.max(0, totalAgo - endAgo);
      const m = PROF_MULT[prof] ?? 1.0;
      const dur = PROF_DUR[prof] ?? 0;
      const hProf = Math.min(span, dur);
      const profEndAgo = totalAgo - hProf;
      const lossProf = lostInterval(baseRate * m, 0.5, profEndAgo, totalAgo, sleep);
      const lossRest = lostInterval(baseRate, 0.5, endAgo, profEndAgo, sleep);
      return clamp(vStart - lossProf - lossRest, 0, 100);
    };

    let hungerVal;
    let lastMealH;
    let lastName = '';
    let activeProf = 'balanced';
    let activeProfH = 999;

    if (fm && fd && fd.portion === 'snack' && fd.h < fm.h) {
      // Valid snack eaten AFTER full_meal
      const vAtSnack = decaySpan(clamp(ATE_AT + MEAL_REFILL[fm.portion], 0, 100), fm.h, fd.h, 'balanced');
      hungerVal = decaySpan(clamp(vAtSnack + MEAL_REFILL.snack, 0, 100), fd.h, 0, fd.profile);
      lastMealH = fd.h;
      lastName = fd.name;
      activeProf = fd.profile;
      activeProfH = fd.h;
      add('hunger', fd.h, `${cap(fd.name) || 'A snack'} · snack`, MEAL_REFILL.snack);
      add('hunger', fm.h, `Full meal · ${fm.portion}`, MEAL_REFILL[fm.portion]);
      answers.hunger = {
        answer: `${cap(fd.name) || 'Snack'} · ${hoursText(fd.h)} (meal ${hoursText(fm.h)}, ${fm.portion})`,
        start: start(hungerVal),
      };
    } else {
      const meal = (fd && (!fm || (fd.portion !== 'snack' && fd.h < fm.h))) ? fd : (fm || fd);
      const prof = (fd && meal === fd) || (fd && fm && fd.portion !== 'snack' && Math.abs(fd.h - fm.h) <= 0.5) ? fd.profile : 'balanced';
      const displayName = fd && (meal === fd || (fd.portion !== 'snack' && Math.abs(fd.h - meal.h) <= 0.5)) ? fd.name : '';
      hungerVal = decaySpan(clamp(ATE_AT + MEAL_REFILL[meal.portion], 0, 100), meal.h, 0, prof);
      lastMealH = meal.h;
      lastName = displayName;
      activeProf = prof;
      activeProfH = meal.h;
      add('hunger', meal.h, `${cap(displayName) || 'Something to eat'} · ${meal.portion}`, MEAL_REFILL[meal.portion]);
      answers.hunger = {
        answer: `${cap(displayName) || 'Meal'} · ${hoursText(meal.h)} · ${meal.portion}`,
        start: start(hungerVal),
      };
    }

    body.lastMealAt = ago(lastMealH);
    body.lastFood = lastName;
    const dur = PROF_DUR[activeProf] || 0;
    if (dur > 0 && activeProfH < dur) {
      body.mealProfile = /** @type {any} */ (activeProf);
      body.mealProfileUntil = ahead(dur - activeProfH);
    } else {
      body.mealProfile = 'balanced';
    }
    if (answers.hunger.start < 30) body.starvingSince = at.toISOString();
  }

  // 2. Thirst + initial Alcohol & Caffeine
  if (drink) {
    const hydMult = drink.type === 'regular' ? 1.0 : drink.type === 'caffeinated' ? 0.8 : (drink.alcohol === 'strong' ? 0 : 0.3);
    const gain = DRINK_VOLUMES[drink.amount] * hydMult;
    const thirstRate = clamp(7 * (HYDRATION_MULT[profile.hydration] ?? 1.0), 4, 14); // the drinking habit, as Hunger uses the appetite
    const thirstVal = DRANK_AT + gain - lost(thirstRate, 0.33, drink.h, sleep);
    answers.thirst = {
      answer: `${cap(drink.name) || 'A drink'} · ${hoursText(drink.h)} · ${drink.amount} · ${drink.type}`,
      start: start(thirstVal),
    };
    add('thirst', drink.h, `${cap(drink.name) || 'A drink'} · ${drink.amount}, ${drink.type}`, gain);
    body.lastDrinkAt = ago(drink.h);
    body.lastDrink = drink.name;
    if (answers.thirst.start < 30) body.dehydratedSince = at.toISOString();

    if (drink.type === 'caffeinated') {
      body.caffeineAt = ago(drink.h);
      const afterSleep = !sleep || (sleep.state !== 'main_sleep' && drink.h <= sleep.ended_h);
      if (afterSleep) {
        body.caffeineDosesSinceSleep = CAFFEINE_DOSE_EQUIV[drink.amount] || 1;
        const fullLoan = round((CAFFEINE_BASE[drink.amount] || 10) * 0.5, 4);
        if (drink.h < 4) {
          body.caffeineLoan = fullLoan;
          body.caffeineCrashAt = ahead(4 - drink.h);
        } else if (drink.h < 5.5) {
          body.caffeineLoan = round(fullLoan * ((5.5 - drink.h) / 1.5), 4);
          body.caffeineCrashAt = at.toISOString();
        }
      }
    } else if (drink.type === 'alcoholic') {
      const strengthKey = STANDARD_DRINKS[drink.alcohol] ? drink.alcohol : 'light';
      const std = STANDARD_DRINKS[strengthKey][drink.amount];
      const tolMult = ALCOHOL_TOLERANCE_MULT[profile.alcoholTolerance] ?? 1.0;
      const rawUnits = round(std * tolMult, 4);
      const currentUnits = Math.max(0, round(rawUnits - 0.9 * drink.h, 4));
      body.alcoholAt = ago(drink.h);
      body.alcoholUnits = currentUnits;
      body.alcoholPeakUnits = rawUnits;
      if (drink.h < 2.5) body.alcoholDehydrateUntil = ahead(2.5 - drink.h);
    }
  }

  // 3. Energy (awake | main_sleep | napping)
  if (sleep) {
    const qMult = SLEEP_QUALITY[sleep.quality] || 1;
    const night = Math.min(100, BED_AT + sleep.slept_h * 10 * qMult);
    if (sleep.state === 'main_sleep') {
      answers.energy = {
        start: start(night),
        answer: `Asleep · ${sleep.slept_h} h so far · ${sleep.quality}`,
      };
      add('energy', 0, `Sleeping · ${sleep.slept_h} h so far (${sleep.quality})`, night - BED_AT);
      body.asleep = true;
      body.sleepSource = 'scene';
      body.sleepSince = ago(sleep.slept_h);
      body.sleepQuality = clamp(qMult, 0.6, 1.15);
      body.sleepStartEnergy = BED_AT;
    } else if (sleep.state === 'napping') {
      const awakeH = Math.max(0, sleep.ended_h - sleep.naps_h);
      const val = clamp(night - 5 * awakeH + 10 * sleep.naps_h, 0, 100);
      answers.energy = {
        start: start(val),
        answer: `Napping · slept ${sleep.slept_h} h earlier · ${sleep.naps_h} h naps`,
      };
      add('energy', sleep.ended_h, `Slept ${sleep.slept_h} h · ${sleep.quality}`, night - BED_AT);
      body.asleep = true;
      body.sleepSource = 'scene';
      const napSoFar = Math.min(1.5, sleep.naps_h || 0.5);
      // The nap as long as it really is (naps_h counts naps since the main sleep, read as this one): past the ceiling
      // it is counted as sleep on waking and pushes the next bedtime back.
      body.sleepSince = ago(sleep.naps_h || 0.5);
      // A nap lasts about 1.5 h in all (at least 15 more minutes), not until Energy is full.
      body.sceneWakeAt = new Date(at.getTime() + Math.max(0.25, 1.5 - napSoFar) * 3600e3).toISOString();
      body.sleepQuality = 1;
      body.sleepStartEnergy = val;
      body.lastSleepHours = sleep.slept_h;
      body.lastNightSleepHours = sleep.slept_h;
      body.lastSleepQuality = clamp(qMult, 0.6, 1.15);
      // The awake clock from the end of the main sleep: waking from this nap takes twice its length off it.
      body.awakeSince = ago(sleep.ended_h);
    } else {
      const awakeH = Math.max(0, sleep.ended_h - sleep.naps_h);
      const coffee = drink && drink.type === 'caffeinated' && drink.h <= sleep.ended_h ? (CAFFEINE_BASE[drink.amount] || 10) : 0;
      const val = Math.min(100, night - 5 * awakeH + 10 * sleep.naps_h) + coffee;
      const naps = sleep.naps_h ? `${sleep.naps_h} h of naps` : 'no naps';
      answers.energy = {
        start: start(val),
        answer: `Slept ${sleep.slept_h} h · ended ${hoursText(sleep.ended_h)} · ${sleep.quality} · ${naps}`,
      };
      add('energy', sleep.ended_h, `Slept ${sleep.slept_h} h · ${sleep.quality}`, night - BED_AT);
      if (coffee) add('energy', drink.h, `${cap(drink.name) || 'A caffeinated drink'} · caffeine`, coffee);
      body.asleep = false;
      body.awakeOverride = true;
      body.awakeOverrideUntil = new Date(at.getTime() + 2 * 3600e3).toISOString();
      body.lastSleepHours = sleep.slept_h;
      body.lastNightSleepHours = sleep.slept_h;
      body.lastSleepQuality = clamp(qMult, 0.6, 1.15);
      body.awakeSince = ago(Math.max(0, sleep.ended_h - 2 * sleep.naps_h));
      if (answers.energy.start === 0) body.zeroEnergySince = at.toISOString();
    }
  }

  // 4. Bladder (12 / h awake, 0.3 asleep)
  if (facts.bathroom_h !== undefined) {
    const h = facts.bathroom_h;
    const diuretic = drink && (drink.type === 'caffeinated' || drink.type === 'alcoholic') ? 1.5 : 1.0;
    const after = drink && drink.h < h ? DRINK_BLADDER[drink.amount] * diuretic : 0;
    answers.bladder = {
      answer: `Bathroom ${hoursText(h)}${after ? ' · a drink since' : ''}`,
      start: start(100 - lost(12, 0.3, h, sleep) - after),
    };
    add('bladder', h, 'Went to the bathroom', 0);
  }

  // 5. Hygiene (soilState: 'clean' | 'sweaty' | 'dirty')
  if (facts.hygiene) {
    const f = facts.hygiene;
    const { awake, asleep } = split(f.shower_h, sleep);
    const penalty = f.since === 'sweaty' ? 20 : f.since === 'dirty' ? 22 : 0;
    const words = { resting: 'mostly resting', ordinary: 'ordinary activity', sweaty: 'got sweaty', dirty: 'got dirty' }[f.since];
    answers.hygiene = {
      answer: `Shower ${hoursText(f.shower_h)} · ${words}`,
      start: start(100 - 3 * ACTIVITY[f.since] * awake - 1.5 * asleep - penalty),
    };
    add('hygiene', f.shower_h, 'Shower', 0);
    body.lastShowerAt = ago(f.shower_h);
    body.soilState = f.since === 'dirty' ? 'dirty' : f.since === 'sweaty' ? 'sweaty' : 'clean';
    body.soilSince = body.soilState === 'clean' ? null : at.toISOString();
  }

  // 6. Fun
  if (facts.fun) {
    answers.fun = { answer: cap(facts.fun), start: FUN_START[facts.fun] };
    if (answers.fun.start < 15) body.lowFunSince = at.toISOString();
  }

  // 7 & 8. Social & Solitude (derived together from facts.social + profile.personality: Fix SO-1 & SL-1)
  if (facts.social) {
    const soc = facts.social;
    if (soc.state === 'interacting') {
      const base = soc.h < 0.5 ? 10 : soc.h < 2 ? 20 : 40;
      const gain = base * (MODE_SOCIAL[soc.mode] ?? 1) * (TONE_SOCIAL[soc.tone] ?? 1);
      const modeWords = soc.mode.replace('_', ' ');
      answers.social = {
        answer: `Interacting · ${soc.h} h (${modeWords}, ${soc.tone})`,
        start: start(55 + gain),
      };
      add('social', 0, `Interaction (${modeWords}, ${soc.tone})`, gain);

      const drainRate = clamp(
        8 * (MODE_SOLITUDE[soc.mode] ?? 1) * (PERS_SOLITUDE[profile.personality] ?? 1) * (soc.tone === 'tense' ? 1.5 : 1.0),
        2,
        20,
      );
      answers.solitude = {
        answer: `In ${modeWords} interaction for ${soc.h} h`,
        start: start(85 - drainRate * soc.h),
      };
      body.lastSocialAt = at.toISOString();
      body.inSocialSince = ago(soc.h);
      body.lastChatActivityAt = at.toISOString();
      body.socialMode = soc.mode;
      body.socialTone = soc.tone;
    } else {
      const rate = clamp(4 * (PERS_SOCIAL[profile.personality] ?? 1), 1.5, 7);
      const { awake, asleep } = split(soc.h, sleep);
      answers.social = {
        answer: `Alone · last interaction ${hoursText(soc.h)}`,
        start: start(65 - rate * awake),
      };
      answers.solitude = {
        answer: `Alone for ${soc.h} h`,
        start: start(Math.min(100, 60 + 12 * awake + 10 * asleep)),
      };
      body.lastSocialAt = ago(soc.h);
      body.socialMode = 'none';
      body.socialTone = 'none';
    }
    if (answers.social.start < 15) body.lowSocialSince = at.toISOString();
    if (answers.solitude.start < 15) body.lowSolitudeSince = at.toISOString();
  }

  // 9. Mental
  if (facts.mental) {
    answers.mental = { answer: cap(facts.mental), start: MENTAL_START[facts.mental] };
    body.cognitiveMode = 'ordinary';
    if (answers.mental.start < 15) body.lowMentalSince = at.toISOString();
  }

  // 10. Desire
  if (facts.desire) {
    answers.desire = { answer: cap(facts.desire), start: DESIRE_START[facts.desire] };
    if (answers.desire.start < 15) body.highDesireSince = at.toISOString();
  }

  // Initial Health
  const cond = facts.health && facts.health !== 'healthy' ? facts.health : null;
  const health = cond && (cond !== 'allergy' || Boolean(profile.allergies))
    ? { condition: cond, day: 1, days: CONDITION_DAYS[cond] || 3, stage: 'peak' }
    : null;

  return { answers, recent, health, body };
}
