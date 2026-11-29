// The first activation (spec, section 5): one question in lines, one line per need, answered out of the story's flow
// with `kin ask`; then each line is read into facts (what was eaten, how many hours ago, which portion) and the facts
// into the value each need starts at (spec, section 6: "Conversão"). A line that cannot be read is asked again, alone,
// once; if it still cannot be read, the need starts at 70. Fun is never asked: it starts at 70. Pure: no Node.
import { clampValue } from './needs.js';
import { oneLine } from './state.js';

// ------------------------------------------------------------ reading the answer

const MAX_HOURS = 14 * 24;
const WORD_NUMBERS = { zero: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

/** "3", "2.5", "0,5", "about 3 hours", "2-3", "half an hour", "30 min", "just now" -> hours; null when it says no number. */
export function parseHours(value) {
  const s = String(value ?? '').toLowerCase().replace(/,(\d)/g, '.$1').trim();
  if (!s) return null;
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
  return Math.round(h * 100) / 100;
}

/**
 * One option from a value: the word itself or a synonym (spec, section 5.3: synonyms are converted, not refused).
 * A value that names two options (the list echoed back) says nothing.
 * @param {string} value
 * @param {Object<string, string[]>} options option -> its words (the option first), checked in this order
 */
function pickOption(value, options) {
  const s = ` ${String(value ?? '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `;
  const hits = Object.entries(options).filter(([, words]) => words.some((w) => s.includes(` ${w} `))).map(([o]) => o);
  return hits.length === 1 ? hits[0] : null;
}

const PORTIONS = { snack: ['snack', 'bite', 'bites', 'piece of fruit'], light: ['light', 'small'], normal: ['normal', 'regular', 'medium', 'usual'], heavy: ['heavy', 'big', 'large', 'seconds'] };
const AMOUNTS = { sip: ['sip', 'sips', 'few sips'], glass: ['glass', 'cup', 'mug', 'can'], bottle: ['bottle', '500 ml', '500ml'], large: ['large', 'liter', 'litre', '1 l'] };
// Decaf before coffee: "decaf coffee" is regular. Tea is caffeinated unless it says herbal.
const TYPES = { regular: ['regular', 'water', 'juice', 'milk', 'decaf', 'herbal tea', 'lemonade', 'smoothie'], caffeinated: ['caffeinated', 'coffee', 'tea', 'cola', 'coke', 'espresso', 'latte', 'energy drink', 'matcha'], alcoholic: ['alcoholic', 'alcohol', 'beer', 'wine', 'spirits', 'whiskey', 'whisky', 'vodka', 'rum', 'gin', 'cocktail', 'sake', 'cider'] };
const QUALITIES = { poor: ['poor', 'bad', 'restless', 'interrupted', 'light'], okay: ['okay', 'ok', 'fine', 'usual', 'normal', 'good', 'decent'], great: ['great', 'excellent', 'restful', 'deep', 'amazing'] };
const SINCE = { resting: ['mostly resting', 'resting', 'rested', 'relaxing'], ordinary: ['ordinary activity', 'ordinary', 'normal', 'usual', 'regular'], sweaty: ['got sweaty', 'sweaty', 'sweat', 'sweated', 'workout', 'gym', 'exercise'] };
const SPENT = { short: ['short', 'brief', 'quick'], medium: ['medium', 'moderate'], long: ['long', 'all day'] };
const DESIRES = { none: ['none', 'no', 'absent', 'nothing', 'zero'], low: ['low', 'faint', 'slight', 'mild'], moderate: ['moderate', 'medium', 'noticeable'], high: ['high', 'strong', 'intense'] };

/** Option values that still need the type: "decaf coffee" says regular, "herbal tea" says regular. */
function drinkType(...values) {
  if (values.some((v) => /\bdecaf\b|\bherbal\b/i.test(String(v ?? '')))) return 'regular';
  for (const v of values) {
    const t = pickOption(v, TYPES);
    if (t) return t;
  }
  return null;
}

const LABELS = {
  hunger: /^last (food|meal)\b/,
  thirst: /^last drink\b/,
  energy: /^main sleep\b/,
  bladder: /^last (bathroom|toilet|restroom)\b/,
  hygiene: /^last (shower|bath)\b/,
  social: /^last social\b/,
  desire: /^(current )?sexual desire\b/,
};

/** The answer's lines, without markdown, bullets or numbering ("**Last drink:** …" is "Last drink: …"). */
function cleanLines(text) {
  return String(text ?? '').split(/\r?\n/).map((l) => l.replace(/[*_`#>]+/g, '').replace(/^\s*(?:[-•–]|\d+[.)])\s*/, '').trim()).filter(Boolean);
}

/** A line's fields by label: "Hours ago: 3 | Portion: normal" -> [{ label: "hours ago", value: "3" }, …]. */
function fieldsOf(line) {
  return line.split('|').map((part) => {
    const i = part.indexOf(':');
    return i < 0 ? { label: '', value: part.trim() } : { label: part.slice(0, i).trim().toLowerCase(), value: part.slice(i + 1).trim() };
  });
}
const field = (fields, re) => (fields.find((f) => re.test(f.label)) || { value: '' }).value;
const name = (v) => {
  const s = oneLine(String(v ?? '').replace(/_{2,}/g, ''), 40);
  return /^(none|nothing|n\/?a|unknown|-+|\?+)$/i.test(s) ? '' : s;
};

/** Each need's facts, from its line; a line that is missing or lacks what counts is not there (null). */
const READERS = {
  hunger(f, line) {
    const hoursAgo = parseHours(field(f, /^hours? ago/)) ?? parseHours(/(\d[\d.,]*\s*(?:h|hours?)\b)/i.exec(line)?.[1]);
    const portion = pickOption(field(f, /^portion/), PORTIONS);
    return hoursAgo === null || !portion ? null : { food: name(f[0].value), hoursAgo, portion };
  },
  thirst(f, line) {
    const drink = name(f[0].value);
    const hoursAgo = parseHours(field(f, /^hours? ago/)) ?? parseHours(/(\d[\d.,]*\s*(?:h|hours?)\b)/i.exec(line)?.[1]);
    const amount = pickOption(field(f, /^amount/), AMOUNTS);
    const type = drinkType(field(f, /^type/), drink) || 'regular';
    return hoursAgo === null || !amount ? null : { drink, hoursAgo, amount, type };
  },
  energy(f) {
    const slept = parseHours(f[0].value);
    const ended = field(f, /^main sleep ended|^ended/);
    const still = /\bstill\b|\bsleeping\b|\basleep\b/i.test(ended) && !/\d/.test(ended);
    const endedAgo = still ? 0 : parseHours(ended);
    const quality = pickOption(field(f, /quality/), QUALITIES) || 'okay';
    const naps = /\b(no|none)\b/i.test(field(f, /^naps?/)) ? 0 : parseHours(field(f, /^naps?/)) ?? 0;
    return slept === null || endedAgo === null ? null : { slept, endedAgo, still, quality, naps: Math.min(naps, endedAgo) };
  },
  bladder(f) {
    const hoursAgo = parseHours(f[0].value);
    return hoursAgo === null ? null : { hoursAgo };
  },
  hygiene(f) {
    const hoursAgo = parseHours(f[0].value);
    const since = pickOption(field(f, /^since/), SINCE) || (/\bsweat/i.test(field(f, /^since/)) ? 'sweaty' : 'ordinary');
    return hoursAgo === null ? null : { hoursAgo, since };
  },
  social(f) {
    const hoursAgo = parseHours(f[0].value);
    const said = field(f, /^time spent|^spent/);
    const length = parseHours(said); // "1 hour" or "45 min" instead of an option: the option it falls in
    const spent = pickOption(said, SPENT) || (length === null ? null : length < 0.5 ? 'short' : length < 2 ? 'medium' : 'long');
    return hoursAgo === null || !spent ? null : { hoursAgo, spent };
  },
  desire(f) {
    const level = pickOption(f[0].value, DESIRES);
    return level ? { level } : null;
  },
};

/**
 * The facts of each asked need found in an answer: { need: facts } for the lines that were read. Roleplay before or
 * after the lines is fine: the lines are found by their labels. `shiftH`: the answer came this many hours after the
 * first ask, so its "hours ago" are moved back to that moment (an event after it counts as at it).
 * @param {string} text
 * @param {{ needs: string[], shiftH?: number }} options
 * @returns {Object<string, object>}
 */
export function readAnswer(text, { needs, shiftH = 0 }) {
  const out = {};
  const lines = cleanLines(text);
  for (const id of needs) {
    const line = lines.find((l) => LABELS[id] && LABELS[id].test(l.toLowerCase()));
    if (!line) continue;
    const facts = READERS[id](fieldsOf(line), line);
    if (facts) out[id] = shiftH ? shift(id, facts, shiftH) : facts;
  }
  return out;
}

function shift(id, facts, h) {
  const back = (x) => Math.max(0, Math.round((x - h) * 100) / 100);
  if (id === 'energy') return facts.still ? { ...facts, slept: Math.max(0, facts.slept - h) } : { ...facts, endedAgo: back(facts.endedAgo), naps: Math.min(facts.naps, back(facts.endedAgo)) };
  if ('hoursAgo' in facts) return { ...facts, hoursAgo: back(facts.hoursAgo) };
  return facts;
}

// ------------------------------------------------------------ from facts to starting values (spec, section 6)

const REFILL = { snack: 20, light: 40, normal: 60, heavy: 80 };
const DRINK = { sip: 10, glass: 30, bottle: 60, large: 100 };
const HYDRATION = { regular: 1, caffeinated: 0.8, alcoholic: 0.5 };
const DRINK_BLADDER = { sip: 3, glass: 10, bottle: 20, large: 35 };
const BLADDER_TYPE = { regular: 1, caffeinated: 1.5, alcoholic: 1.5 };
const SLEEP_QUALITY = { poor: 0.7, okay: 1, great: 1.15 };
const ACTIVITY = { resting: 0.8, ordinary: 1, sweaty: 1 };
const SOCIAL = { short: 10, medium: 20, long: 40 };
const DESIRE_START = { none: 100, low: 65, moderate: 40, high: 25 };
const CAFFEINE_ENERGY = 10;
const SWEAT_HYGIENE = 20;
/** What the conversions assume (spec, section 6): one eats at Hunger 30, drinks at Thirst 40, goes to bed at Energy 20. */
const ATE_AT = 30; const DRANK_AT = 40; const BED_AT = 20; const SOCIAL_BASE = 40;
export const NOT_READ_START = 70;

/** Awake and asleep hours in the last `h` hours, from the main sleep the Kin gave (none known: all awake). */
function split(h, sleep) {
  if (!sleep) return { awake: h, asleep: 0 };
  const from = sleep.still ? 0 : sleep.endedAgo;
  const to = from + sleep.slept;
  const asleep = Math.max(0, Math.min(h, to) - Math.max(0, from));
  return { awake: h - asleep, asleep };
}
/** What a need lost in the last `h` hours at its base rates, asleep hours at the sleep rate (spec, section 6). */
function lost(rate, asleepMult, h, sleep) {
  const { awake, asleep } = split(h, sleep);
  return rate * awake + rate * asleepMult * asleep;
}
const start = (v) => Math.round(clampValue(v));
const hoursText = (h) => (h === 0 ? 'just now' : `${h} h ago`);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * The starting value of each need read, with the words the screen shows and what refilled it (for the need detail),
 * from all the facts known so far. `at` is when the first question was answered: "hours ago" count from it.
 * @param {Object<string, any>} facts
 * @param {Date} at
 * @returns {{ answers: Object<string, { answer: string, start: number }>, recent: { need: string, at: string, what: string, where: string, delta: number }[],
 *   body: { caffeineAt: string|null, alcoholAt: string|null } }}
 */
export function startingValues(facts, at) {
  const answers = {};
  const recent = [];
  const ago = (h) => new Date(at.getTime() - h * 3600e3).toISOString();
  const add = (need, h, what, delta) => recent.push({ need, at: ago(h), what, where: 'before tracking', delta: Math.round(delta) });
  const sleep = facts.energy || null;
  const drink = facts.thirst || null;

  if (facts.hunger) {
    const f = facts.hunger;
    answers.hunger = { answer: `${cap(f.food) || 'Something'} · ${hoursText(f.hoursAgo)} · ${f.portion}`, start: start(ATE_AT + REFILL[f.portion] - lost(10, 0.5, f.hoursAgo, sleep)) };
    add('hunger', f.hoursAgo, `${cap(f.food) || 'Something to eat'} · ${f.portion}`, REFILL[f.portion]);
  }
  if (drink) {
    const gain = DRINK[drink.amount] * HYDRATION[drink.type];
    answers.thirst = { answer: `${cap(drink.drink) || 'A drink'} · ${hoursText(drink.hoursAgo)} · ${drink.amount} · ${drink.type}`, start: start(DRANK_AT + gain - lost(9, 0.33, drink.hoursAgo, sleep)) };
    add('thirst', drink.hoursAgo, `${cap(drink.drink) || 'A drink'} · ${drink.amount}, ${drink.type}`, gain);
  }
  if (sleep) {
    const night = Math.min(100, BED_AT + sleep.slept * 10 * SLEEP_QUALITY[sleep.quality]);
    const awakeSince = sleep.still ? 0 : sleep.endedAgo - sleep.naps;
    const coffee = drink && drink.type === 'caffeinated' && !sleep.still && drink.hoursAgo <= sleep.endedAgo ? CAFFEINE_ENERGY : 0;
    const value = Math.min(100, night - 5 * awakeSince + 10 * sleep.naps) + coffee;
    const naps = sleep.naps ? `${sleep.naps} h of naps` : 'no naps';
    answers.energy = { start: start(value), answer: sleep.still ? `Asleep · ${sleep.slept} h so far · ${sleep.quality}` : `Slept ${sleep.slept} h · ended ${hoursText(sleep.endedAgo)} · ${sleep.quality} · ${naps}` };
    add('energy', sleep.still ? 0 : sleep.endedAgo, `Slept ${sleep.slept} h · ${sleep.quality}`, night - BED_AT);
    if (coffee) add('energy', drink.hoursAgo, `${cap(drink.drink) || 'A caffeinated drink'} · caffeine`, coffee);
  }
  if (facts.bladder) {
    const h = facts.bladder.hoursAgo;
    const after = drink && drink.hoursAgo < h ? DRINK_BLADDER[drink.amount] * BLADDER_TYPE[drink.type] : 0;
    answers.bladder = { answer: `Bathroom ${hoursText(h)}${after ? ' · a drink since' : ''}`, start: start(100 - lost(15, 0.3, h, sleep) - after) };
    add('bladder', h, 'Went to the bathroom', 0);
  }
  if (facts.hygiene) {
    const f = facts.hygiene;
    const { awake, asleep } = split(f.hoursAgo, sleep);
    const words = { resting: 'mostly resting', ordinary: 'ordinary activity', sweaty: 'got sweaty' }[f.since];
    answers.hygiene = { answer: `Shower ${hoursText(f.hoursAgo)} · ${words}`, start: start(100 - 3 * ACTIVITY[f.since] * awake - 1.5 * asleep - (f.since === 'sweaty' ? SWEAT_HYGIENE : 0)) };
    add('hygiene', f.hoursAgo, 'Shower', 0);
  }
  if (facts.social) {
    const f = facts.social;
    answers.social = { answer: f.hoursAgo === 0 ? `Ongoing · ${f.spent}` : `Ended ${hoursText(f.hoursAgo)} · ${f.spent}`, start: start(SOCIAL_BASE + SOCIAL[f.spent] - lost(4, 0, f.hoursAgo, sleep)) };
    add('social', f.hoursAgo, `Time with someone else · ${f.spent}`, SOCIAL[f.spent]);
  }
  if (facts.desire) answers.desire = { answer: cap(facts.desire.level), start: DESIRE_START[facts.desire.level] };

  return {
    answers,
    recent,
    body: {
      caffeineAt: drink && drink.type === 'caffeinated' ? ago(drink.hoursAgo) : null,
      alcoholAt: drink && drink.type === 'alcoholic' ? ago(drink.hoursAgo) : null,
    },
  };
}
