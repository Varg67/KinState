// Template 2 event/sleep parser and label helpers extracted from src/core/events.js.
// Pure: no Node, no clock of its own.
import { EVENT_KINDS } from './state.js';

/** At most this many items of a list are read. */
export const MAX_ITEMS = 12;
const DEFAULT_SLEPT_H = { sleep: 7, nap: 0.5 };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const word = (v) => String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const pick = (v, options, def, synonyms = {}) => {
  const w = word(v);
  if (options.indexOf(w) >= 0) return w;
  return own(synonyms, w) ? synonyms[w] : def;
};
const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN);
const STOP = new Set(['a', 'an', 'the', 'of', 'with', 'and', 'some', 'my', 'cup', 'glass', 'bottle', 'bowl', 'plate', 'piece', 'slice', 'mug', 'can', 'little', 'bit', 'quick', 'big', 'small']);

/** A short name as it is kept and shown: letters, digits and spaces, at most 4 words, 32 characters. */
export function shortName(v) {
  const words = String(typeof v === 'string' ? v : '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  return words.slice(0, 4).join(' ').slice(0, 32).trim();
}

const KIND_SYNONYMS = {
  food: 'meal', snack: 'meal', eat: 'meal', ate: 'meal', eating: 'meal', breakfast: 'meal', lunch: 'meal', dinner: 'meal',
  drank: 'drink', drinking: 'drink', beverage: 'drink',
  toilet: 'bathroom', restroom: 'bathroom', pee: 'bathroom', bladder: 'bathroom',
  shower: 'hygiene', bath: 'hygiene', wash: 'hygiene', washing: 'hygiene',
  workout: 'exercise', gym: 'exercise', training: 'exercise', sport: 'exercise',
  slept: 'sleep', sleeping: 'sleep', napping: 'nap',
  play: 'fun', hobby: 'fun', game: 'fun', leisure: 'fun',
  chat: 'social', talk: 'social', conversation: 'social', company: 'social',
  sex: 'intimacy', masturbation: 'intimacy',
};
const HYGIENE_SYNONYMS = { bath: 'shower', bathed: 'shower', showered: 'shower', quick_shower: 'freshen_up', rinse: 'freshen_up', wash_up: 'freshen_up', washed_up: 'freshen_up', washed_hands: 'wash_hands', handwash: 'wash_hands', sweat: 'sweaty', got_sweaty: 'sweaty', dirt: 'dirty', got_dirty: 'dirty' };
const ENGAGEMENT_SYNONYMS = { engaged: 'loved', fun: 'mild', okay: 'mild', ok: 'mild', bored: 'boring', restless: 'boring' };
const DURATION = ['short', 'medium', 'long'];
const VALID_STATUSES = ['done', 'ongoing', 'going_to', 'started', 'cancelled'];
const STATUS_SYNONYMS = {
  planned: 'going_to', soon: 'going_to', intending: 'going_to', about_to: 'going_to',
  starting: 'started', begun: 'started',
  in_progress: 'ongoing', still_eating: 'ongoing', eating: 'ongoing',
  finished: 'done', completed: 'done',
  canceled: 'cancelled', dropped: 'cancelled', changed_mind: 'cancelled',
};

/**
 * One item of `events` as an event, with defaults for whatever is vague or missing; null when its kind is unknown.
 * `h` (hours ago it ended): a number ≥ 0 in quarter hours, 0 when missing; `name` a short name.
 * `status` is attached only when 'ongoing' | 'going_to' | 'started' | 'cancelled' (omitted when absent or 'done').
 */
export function readEvent(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const said = word(item.kind);
  const kind = EVENT_KINDS.indexOf(said) >= 0 ? said : own(KIND_SYNONYMS, said) ? KIND_SYNONYMS[said] : null;
  if (!kind) return null;
  const n = num(item.h);
  const h = Number.isFinite(n) && n >= 0 ? Math.round(n * 4) / 4 : 0;
  const name = shortName(item.name);
  const stRaw = own(item, 'status') ? word(item.status) : '';
  const stVal = VALID_STATUSES.indexOf(stRaw) >= 0 ? stRaw : own(STATUS_SYNONYMS, stRaw) ? STATUS_SYNONYMS[stRaw] : null;
  const status = stVal && stVal !== 'done' ? stVal : null;
  const withSt = (o) => (status ? { ...o, status } : o);
  const base = { kind, h, name };
  if (kind === 'meal') {
    const portion = pick(item.portion, ['snack', 'light', 'normal', 'heavy'], said === 'snack' ? 'snack' : 'normal', { small: 'light', large: 'heavy', big: 'heavy', regular: 'normal' });
    return withSt({ ...base, portion, profile: pick(item.profile, ['sugary', 'balanced', 'rich'], 'balanced', { sweet: 'sugary', fatty: 'rich', fried: 'rich', healthy: 'balanced' }) });
  }
  if (kind === 'drink') {
    const amount = pick(item.amount, ['sip', 'glass', 'bottle', 'large'], 'glass', { cup: 'glass', mug: 'glass', can: 'bottle', sips: 'sip' });
    let type = pick(item.type, ['regular', 'caffeinated', 'alcoholic'], 'regular', { water: 'regular', coffee: 'caffeinated', tea: 'caffeinated', alcohol: 'alcoholic' });
    let alcohol = pick(item.alcohol, ['none', 'light', 'medium', 'strong'], 'none', { beer: 'light', wine: 'medium', spirits: 'strong' });
    if (alcohol !== 'none' && type !== 'alcoholic') type = 'alcoholic';
    if (type === 'alcoholic' && alcohol === 'none') alcohol = 'light';
    if (type !== 'alcoholic') alcohol = 'none';
    return withSt({ ...base, amount, type, alcohol });
  }
  if (kind === 'bathroom') return withSt({ ...base, name: '' });
  if (kind === 'hygiene') {
    const fromKind = said === 'shower' || said === 'bath' ? 'shower' : 'freshen_up';
    return withSt({ ...base, name: '', action: pick(item.action, ['shower', 'freshen_up', 'wash_hands', 'sweaty', 'dirty'], fromKind, HYGIENE_SYNONYMS) });
  }
  if (kind === 'sleep' || kind === 'nap') {
    const s = num(item.slept_h);
    const slept = Number.isFinite(s) && s > 0 ? Math.min(16, Math.round(s * 4) / 4) : DEFAULT_SLEPT_H[kind];
    return withSt({ ...base, name: '', slept: Math.max(0.25, slept) });
  }
  if (kind === 'exercise') {
    return withSt({
      ...base, name: '',
      intensity: pick(item.intensity, ['light', 'moderate', 'intense'], 'moderate', { easy: 'light', hard: 'intense', vigorous: 'intense' }),
      focus: pick(item.focus, ['cardio', 'general', 'strength'], 'general', { weights: 'strength', running: 'cardio', run: 'cardio' }),
      duration: pick(item.duration, DURATION, 'medium'),
    });
  }
  if (kind === 'fun') {
    // No name: Template 1 keeps no name for fun, so neither does this (review L6).
    return withSt({ ...base, name: '', engagement: pick(item.engagement, ['loved', 'mild', 'boring'], 'mild', ENGAGEMENT_SYNONYMS), duration: pick(item.duration, DURATION, 'short') });
  }
  if (kind === 'social') {
    return withSt({
      ...base, name: '',
      mode: pick(item.mode, ['text', 'call', 'in_person', 'group'], 'in_person', { chat: 'text', texting: 'text', phone: 'call', person: 'in_person' }),
      tone: pick(item.tone, ['warm', 'casual', 'tense'], 'casual'),
      duration: pick(item.duration, DURATION, 'short'),
    });
  }
  // intimacy
  return withSt({ ...base, name: '', solo: pick(item.with, ['partner', 'solo'], said === 'masturbation' ? 'solo' : 'partner', { alone: 'solo', self: 'solo' }) === 'solo' });
}

/**
 * Template 2's keys: `events` (at most MAX_ITEMS items read; unknown kinds dropped) and `sleep_state`.
 */
export function readEvents(v) {
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const list = own(o, 'events') && Array.isArray(o.events) ? o.events.slice(0, MAX_ITEMS) : [];
  const events = list.map(readEvent).filter(Boolean);
  const s = word(own(o, 'sleep_state') ? o.sleep_state : '');
  const near = { sleeping: 'asleep', nap: 'napping', main_sleep: 'asleep' };
  const sleepState = ['awake', 'asleep', 'napping'].indexOf(s) >= 0 ? s : own(near, s) ? near[s] : null;
  return { events, sleepState };
}

/** The label an event is stamped with: its short name, or the option that tells it apart. */
export function labelOf(e) {
  if (e.kind === 'hygiene') return e.action.replace('_', ' ');
  if (e.kind === 'social') return e.mode.replace('_', ' ');
  if (e.kind === 'intimacy') return e.solo ? 'solo' : '';
  if (e.kind === 'fun') return `${e.engagement} ${e.duration}`;
  return e.name || '';
}

const contentWords = (l) => String(l).split(' ').filter((w) => w && !STOP.has(w));
export function sameLabel(a, b) {
  const x = contentWords(a);
  const y = contentWords(b);
  return x.length > 0 && y.length > 0 && x.some((w) => y.indexOf(w) >= 0);
}
