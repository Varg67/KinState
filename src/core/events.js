// Phase 4b: what the Kin did, read from the scene (Template 2's `events` and `sleep_state`), applied to the body at
// the times it states. Pure: no Node, no clock of its own.
//   - Reading: each item is turned into one of the engine's events, with a default for every vague or missing option
//     ("ate something" is a normal balanced meal, a drink with no amount a glass, a quick shower freshen_up).
//   - Deduplication in three layers (FASE4-B2): (1) a chat whose fingerprint did not change brings no event at all;
//     (2) the question lists what is already recorded (the watermark); (3) each applied event leaves a stamp (kind,
//     short label, stated time) kept for the visible chat window, and an event listed again inside its kind's window
//     is dropped. Caps per read and per 24 h stop a Kin that invents events.
//   - Times: an event happened at readAt − h, clamped to the window since the last read. The body at each read is
//     checkpointed; a read with events re-simulates from that checkpoint to now, inserting each event at its time.
//     The replay never runs a day's rollover again (health, cycle, physical and relationships keep what the live runs
//     decided), never tells anything and never touches the notes' records.
//   - Sleep: the scene wins over the engine's own sleep (decision of Calidus, spec section 4.3).
import { simulate, applySceneEvents, applyMealUpgrade, beginSleep, endSleep, isAsleep, cycleOn, MEAL_REFILL, MEAL_INTAKE_PTS } from './engine.js';
import { advance } from './tracker.js';
import { normalizeEngineBody, EVENT_KINDS, STAMPS_MAX } from './state.js';
import { dayKey } from './time.js';
import { CHAT_DAYS } from './constants.js';
import { NOTHING_RECORDED } from './sceneQuestion.js';

const H = 3600e3;
const MIN = 60000;
/** At most this many items of a list are read. */
export const MAX_ITEMS = 12;
/** An event stated as older than this is not new (it is before any window a read covers): dropped. */
export const EVENT_MAX_AGE_H = 6;
/** A checkpoint older than this is not replayed from: the events go at the read's time instead. */
export const REPLAY_MAX_H = 6;
/** Stamps are kept as long as the Kin can see the chat. */
export const STAMP_KEEP_H = CHAT_DAYS * 24;
/** Events in the same quarter hour are one turn (applySceneEvents: one dominant activity, washing last). */
export const BUCKET_MIN = 15;
/** The watermark lists at most this many recorded events (the newest). */
export const WATERMARK_MAX = 10;
/** A nap read as starting now lasts this long, as at the first activation (1.5 h in all, 0.5 h of it assumed done). */
const NAP_LEFT_H = 1;
/** The scene keeps the Kin awake inside its sleep window this long after a read that says so (renewed each read). */
const SCENE_AWAKE_H = 2;
const DEFAULT_SLEPT_H = { sleep: 7, nap: 0.5 };
/** A nap's length in all (engine.js NAP_CEILING_MIN). */
const NAP_CEILING_H = 1.5;
/**
 * A nap starting this soon after the last one ended continues it (review L3): the nap ceiling counts both, and a nap
 * already past the ceiling is not resumed. A new nap needs NAP_REST_H awake after the last one.
 */
const NAP_CHAIN_MIN = 30;
const NAP_REST_H = 2;
/** The scene wakes a collapse from exhaustion at most once in this long (review L4). */
const EXHAUSTION_WAKE_MIN = 60;
/**
 * asleep / napping (and an ongoing sleep or nap in the events) is believed only when the person did not write within
 * this long (review L3), or when the newest message is the Kin's own (it is the one going to sleep, re-review N1).
 */
export const QUIET_H = 0.25;
/**
 * An ongoing sleep the scene states (`asleep`, or a sleep in the events with h 0) holds this long, past the next 2 h
 * check while the Kin sleeps; each read that still says asleep holds it again, even with the chat unchanged
 * (re-review N4). The engine's own rules do not end it before then.
 */
export const SCENE_SLEEP_HOLD_H = 2.25;
/** A stated night resumes after the schedule woke the Kin only if it ends this soon after that wake (re-review N3). */
const RESUME_MAX_H = 4;

/** Sleep and nap share their caps and windows. */
const capKind = (k) => (k === 'nap' ? 'sleep' : k);
/** The most of each kind one read accepts. */
export const PER_READ = { meal: 2, drink: 3, bathroom: 1, hygiene: 2, sleep: 1, exercise: 1, fun: 1, social: 1, intimacy: 1 };
/**
 * The most of each kind in any 24 h (counted from the stamps). For fun and social every application counts, a
 * session's continuations included.
 */
export const PER_DAY = { meal: 6, drink: 12, bathroom: 10, hygiene: 4, sleep: 3, exercise: 2, fun: 12, social: 16, intimacy: 3 };
/**
 * The dedup rules (review M1, M2), by the stated times:
 * - NEAR_MIN: the same kind this close is the same event, whatever its name says (a renamed copy: "pasta", then
 *   "spaghetti", then "a bowl of noodles");
 * - LABEL_MIN: past that and up to this, the same event only when both names are given and share a meaningful word
 *   (an empty name never matches by name; "chicken salad" and "chicken soup" 2.5 h apart are two meals);
 * - WINDOW_MIN: an event stated before the last read with any stamp of its kind this close is the same event (a
 *   stale echo of what the last read already took). Strictly before: with reads 15 min apart, "the last read + 15
 *   min" would be the whole window, and every new meal within 3 h of another would be dropped.
 */
export const NEAR_MIN = { meal: 60, drink: 30, bathroom: 30, hygiene: 45, sleep: 120, exercise: 120, intimacy: 60 };
export const LABEL_MIN = { meal: 90, drink: 60, bathroom: 30, hygiene: 120, sleep: 120, exercise: 120, intimacy: 60 };
export const WINDOW_MIN = { meal: 180, drink: 60, bathroom: 45, hygiene: 120, sleep: 120, exercise: 180, intimacy: 120 };
/** Fun and social are sessions: listed again within SESSION_GAP_MIN of the last, the same session, up to SESSION_MAX_H. */
const SESSIONS = ['fun', 'social'];
export const SESSION_GAP_MIN = 45;
export const SESSION_MAX_H = 3;
export const ACTIVE_MEAL_WINDOW_MIN = 45;
export const PENDING_MEAL_EXERCISE_MIN = 20;
export const PENDING_OTHER_MIN = 15;
const PORTION_RANK = { snack: 1, light: 2, normal: 3, heavy: 4 };

/** The engine fields a day's rollover owns: never replayed (the replay keeps what the live runs decided). */
const LEDGER = ['dailyIntake', 'dayTrackedMin', 'lastBalanceStep', 'dayExercise'];
/** The body fields a checkpoint holds and a replay recomputes: the engine body without the ledger and the notes. */
const FAST = Object.keys(normalizeEngineBody({})).filter((k) => LEDGER.indexOf(k) < 0 && k !== 'alcoholTold');

// ------------------------------------------------------------ reading an answer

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
 * @returns {null|{ kind: string, h: number, name: string, status?: string } & Object<string, any>}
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
 * Template 2's Phase 4b keys: `events` (at most MAX_ITEMS items read; unknown kinds dropped; not a list: none) and
 * `sleep_state` ('awake' | 'asleep' | 'napping', or null when missing or unreadable: then the engine keeps its own).
 * @param {any} v the parsed answer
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

// ------------------------------------------------------------ the log: checkpoint and stamps

/** The label an event is stamped with: its short name, or the option that tells it apart. */
export function labelOf(e) {
  if (e.kind === 'hygiene') return e.action.replace('_', ' ');
  if (e.kind === 'social') return e.mode.replace('_', ' ');
  if (e.kind === 'intimacy') return e.solo ? 'solo' : '';
  if (e.kind === 'fun') return `${e.engagement} ${e.duration}`;
  return e.name || '';
}

/** The content words of a label. Two labels match only when both have some and they share one. */
const contentWords = (l) => String(l).split(' ').filter((w) => w && !STOP.has(w));
function sameLabel(a, b) {
  const x = contentWords(a);
  const y = contentWords(b);
  return x.length > 0 && y.length > 0 && x.some((w) => y.indexOf(w) >= 0);
}

/** The log as the run believes it at `now`: stamps from the future or past the chat window dropped. */
export function saneLog(raw, now) {
  const t = now.getTime();
  const log = raw && typeof raw === 'object' ? raw : {};
  const stamps = (Array.isArray(log.stamps) ? log.stamps : [])
    .filter((s) => { const x = Date.parse(s.t); return x <= t + 5 * MIN && x >= t - STAMP_KEEP_H * H; });
  const pending = (Array.isArray(log.pending) ? log.pending : [])
    .filter((p) => {
      if (!p || typeof p !== 'object') return false;
      const seen = Date.parse(p.firstSeenAt || p.confirmAt);
      return Number.isFinite(seen) && seen <= t + 5 * MIN && t - seen <= EVENT_MAX_AGE_H * H;
    })
    .slice(-8);
  const am = log.activeMeal;
  const amAt = am && am.lastAt ? Date.parse(am.lastAt) : NaN;
  const activeMeal = Number.isFinite(amAt) && amAt <= t + 5 * MIN && t - amAt <= ACTIVE_MEAL_WINDOW_MIN * MIN ? am : null;
  return {
    checkpoint: log.checkpoint || null,
    stamps,
    marks: Array.isArray(log.marks) ? log.marks : [],
    pending,
    activeMeal,
    lastReadDiag: log.lastReadDiag || null,
  };
}

/** Concise summary of deferred pending intents for Template 2 (`{{pending}}`). */
export function pendingSummary(sceneLog, now) {
  const list = saneLog(sceneLog, now).pending;
  if (!list.length) return NOTHING_RECORDED;
  const t0 = now.getTime();
  return list.map((p) => {
    const mins = Math.max(1, Math.round((t0 - Date.parse(p.firstSeenAt || p.lastSeenAt)) / MIN));
    return `${p.kind}${p.label ? ` ${p.label}` : ''} (${mins}m ago)`;
  }).join(', ');
}

/** A checkpoint usable at `now`: not in the future, at most REPLAY_MAX_H old, with every need's value. */
export function usableCheckpoint(cp, now, ids) {
  if (!cp || typeof cp.at !== 'string' || !cp.values) return false;
  const at = Date.parse(cp.at);
  if (!Number.isFinite(at) || at > now.getTime() || now.getTime() - at > REPLAY_MAX_H * H) return false;
  return ids.every((id) => Number.isFinite(cp.values[id]));
}

/**
 * The checkpoint of an engine at its own time: the values, the fast body fields (state.js keeps it compact) and the
 * health then (the replay follows it, and the changes recorded after it, review M4).
 */
export function checkpointOf(engine, health = null) {
  const body = {};
  for (const k of FAST) body[k] = engine[k];
  return { at: engine.at, values: { ...engine.values }, body, health: health || null };
}

/**
 * The stamps of what the first activation already read (the last food, drink, toilet, shower, the end of the last
 * sleep), so the first scene read does not count them again.
 * @param {Object<string, any>} facts Template 1's facts @param {Date} at when they were read
 */
export function stampsFromBootstrap(facts, at) {
  const out = [];
  const f = facts || {};
  const ago = (h) => (Number.isFinite(Number(h)) && Number(h) >= 0 ? new Date(at.getTime() - Number(h) * H).toISOString() : null);
  const add = (k, l, t) => { if (t) out.push({ k, l, t }); };
  if (f.food) add('meal', shortName(f.food.name), ago(f.food.h));
  if (f.full_meal && (!f.food || f.full_meal.h !== f.food.h)) add('meal', '', ago(f.full_meal.h));
  if (f.drink) add('drink', shortName(f.drink.name), ago(f.drink.h));
  if (f.bathroom_h !== undefined) add('bathroom', '', ago(f.bathroom_h));
  if (f.hygiene) add('hygiene', 'shower', ago(f.hygiene.shower_h));
  if (f.sleep && f.sleep.state === 'awake') add('sleep', '', ago(f.sleep.ended_h));
  return out.sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(-STAMPS_MAX);
}

const hoursText = (ms) => String(Math.round(ms / H * 2) / 2);

/**
 * The watermark for the question: the newest recorded events in the chat window, "kind label hours" each (hours ago,
 * to the half hour), or NOTHING_RECORDED.
 */
export function watermark(log, now) {
  const stamps = saneLog(log, now).stamps.slice().sort((a, b) => Date.parse(b.t) - Date.parse(a.t)).slice(0, WATERMARK_MAX);
  if (!stamps.length) return NOTHING_RECORDED;
  return stamps.map((s) => `${s.k}${s.l ? ` ${s.l}` : ''} ${hoursText(Math.max(0, now.getTime() - Date.parse(s.t)))}h`).join('; ');
}

/**
 * The hours the question asks about: since the checkpoint (the last read), or since the last read's time, at least a
 * quarter hour, at most EVENT_MAX_AGE_H; 2 when nothing is known.
 * @param {{ sceneLog?: any, scene?: any }} engine @param {Date} now
 */
export function sinceHours(engine, now) {
  const cp = engine && engine.sceneLog && engine.sceneLog.checkpoint;
  const from = cp ? Date.parse(cp.at) : engine && engine.scene && engine.scene.lastReadAt ? Date.parse(engine.scene.lastReadAt) : NaN;
  const h = Number.isFinite(from) && from <= now.getTime() ? (now.getTime() - from) / H : 2;
  return Math.min(EVENT_MAX_AGE_H, Math.max(0.25, Math.ceil(h * 4) / 4));
}

// ------------------------------------------------------------ screening: dedup and caps

const dayCount = (stamps, k, t) => stamps
  .filter((x) => capKind(x.k) === k && Date.parse(x.t) > t - 24 * H && Date.parse(x.t) <= t + 24 * H)
  .reduce((n, x) => n + (x.n || 1), 0);

/**
 * Which events of a read are applied, and when. `same` (the fingerprint did not change): none (layer 1). Each event's
 * stated time is `now − h` (for a sleep or nap, its end); older than EVENT_MAX_AGE_H: dropped. Then, oldest first,
 * against the stamps (layer 3): the time-first rules NEAR_MIN, LABEL_MIN and WINDOW_MIN make it a duplicate; a fun or
 * social session listed again within SESSION_GAP_MIN of the last is its continuation (applied; the stamp moves on and
 * counts it; past SESSION_MAX_H from the session's start it is dropped); a kind past its cap for the read or for the
 * 24 h before it is dropped. Applied at the stated time clamped to [floor, now] (an event stated before the last read
 * that is not a duplicate is new: it is applied at the last read).
 * @param {{ events: ReturnType<typeof readEvent>[], stamps: Array<{ k: string, l: string, t: string, s?: string, n?: number, p?: string }>, now: Date, floor: number, same: boolean }} r
 */
export function screenEvents({ events, stamps, now, floor, same }) {
  const t0 = now.getTime();
  const out = { accepted: [], stamps: stamps.slice(), dropped: { same: 0, old: 0, duplicate: 0, cap: 0 } };
  if (same) { out.dropped.same = events.length; return out; }
  const list = events.map((e, i) => ({ e, i, t: Math.round((t0 - e.h * H) / MIN) * MIN })).sort((a, b) => a.t - b.t || a.i - b.i);
  const perRead = {};
  for (const { e, t } of list) {
    const k = capKind(e.kind);
    const label = labelOf(e);
    if (t < t0 - EVENT_MAX_AGE_H * H) { out.dropped.old += 1; continue; }
    // A sleep or nap that ended before the last read: that time is already simulated, by the engine's own sleep.
    if (k === 'sleep' && t < floor) { out.dropped.old += 1; continue; }
    const mine = out.stamps.filter((x) => capKind(x.k) === k);
    const gap = (x) => Math.abs(Date.parse(x.t) - t) / MIN;
    let session = null;
    if (SESSIONS.indexOf(k) >= 0) {
      session = mine.filter((x) => gap(x) <= SESSION_GAP_MIN).sort((x, y) => Date.parse(y.t) - Date.parse(x.t))[0] || null;
      if (session && t - Date.parse(session.s || session.t) > SESSION_MAX_H * H) { out.dropped.cap += 1; continue; }
    } else {
      const snackThenLunch = (x) => k === 'meal' && x.p === 'snack' && e.portion !== 'snack' && !sameLabel(x.l, label) && gap(x) >= 25;
      const dup = mine.some((x) => !snackThenLunch(x) && (gap(x) <= NEAR_MIN[k] || (gap(x) <= LABEL_MIN[k] && sameLabel(x.l, label))))
        || (t < floor && mine.some((x) => !snackThenLunch(x) && gap(x) <= WINDOW_MIN[k]));
      if (dup) { out.dropped.duplicate += 1; continue; }
    }
    if ((perRead[k] || 0) >= PER_READ[k] || dayCount(out.stamps, k, t) >= PER_DAY[k]) { out.dropped.cap += 1; continue; }
    if (session) {
      const latest = new Date(Math.max(Date.parse(session.t), t)).toISOString();
      out.stamps = out.stamps.map((x) => (x === session ? { ...x, l: label, t: latest, s: x.s || x.t, n: (x.n || 1) + 1 } : x));
    } else {
      const st = { k: e.kind, l: label, t: new Date(t).toISOString(), ...(SESSIONS.indexOf(k) >= 0 ? { s: new Date(t).toISOString() } : {}) };
      if (e.kind === 'meal' && e.portion === 'snack') st.p = 'snack';
      out.stamps.push(st);
    }
    perRead[k] = (perRead[k] || 0) + 1;
    out.accepted.push({ ...e, stated: t, at: Math.min(t0, Math.max(floor, t)) });
  }
  out.stamps = out.stamps.sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(-STAMPS_MAX);
  return out;
}

// ------------------------------------------------------------ applying: the replay

/** The engine's event for one read event (applySceneEvents' shape). */
function engineEvent(e) {
  if (e.kind === 'meal') return { kind: 'meal', portion: e.portion, mealProfile: e.profile, food: e.name };
  if (e.kind === 'drink') return { kind: 'drink', amount: e.amount, type: e.type, alcohol: e.alcohol, drink: e.name };
  if (e.kind === 'bathroom') return { kind: 'bathroom' };
  if (e.kind === 'hygiene') return { kind: 'hygiene', action: e.action };
  if (e.kind === 'exercise') return { kind: 'exercise', intensity: e.intensity, focus: e.focus };
  if (e.kind === 'fun') return { kind: 'fun', engagement: e.engagement, duration: e.duration };
  if (e.kind === 'social') return { kind: 'social', mode: e.mode, tone: e.tone, duration: e.duration };
  return { kind: 'intimacy', solo: e.solo };
}

const MAIN_NEED = { meal: 'hunger', drink: 'thirst', bathroom: 'bladder', hygiene: 'hygiene', exercise: 'energy', fun: 'fun', social: 'social', intimacy: 'desire' };
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** What the screen's "Last refills" shows for an event (the short name, never the chat's words). */
function refillText(e) {
  if (e.kind === 'meal') return `${cap(e.name) || 'A meal'} · ${e.portion === 'snack' ? 'snack' : `${e.portion} meal`}`;
  if (e.kind === 'drink') return `${cap(e.name) || 'A drink'} · ${e.amount}`;
  if (e.kind === 'bathroom') return 'Used the toilet';
  if (e.kind === 'hygiene') return ({ shower: 'Showered', freshen_up: 'Freshened up', wash_hands: 'Washed hands', sweaty: 'Got sweaty', dirty: 'Got dirty' })[e.action];
  if (e.kind === 'exercise') return `${cap(e.intensity)} workout`;
  if (e.kind === 'fun') return `Something fun · ${e.engagement}, ${e.duration}`;
  if (e.kind === 'social') return `Time with someone · ${e.mode.replace('_', ' ')}`;
  return e.solo ? 'Solo relief' : 'Intimacy';
}

/**
 * The timeline of a read: groups of events by quarter hour (applied together, at the group's earliest time), sleep
 * starts and wakes. A sleep or nap's start is clamped to the window; a finished one wakes at its end.
 */
function actionsOf(accepted, floor, now) {
  const t0 = now.getTime();
  const actions = [];
  const groups = new Map();
  for (const e of accepted) {
    if (e.kind === 'sleep' || e.kind === 'nap') {
      const end = e.at;
      const start = Math.max(floor, Math.min(end, e.stated - e.slept * H));
      const ongoing = end >= t0;
      const wakeAt = e.kind === 'nap' && ongoing ? start + Math.max(e.slept + 0.25, 1.5) * H : e.kind === 'nap' ? end : null;
      // A finished sleep with nothing of it left in the window (it ends where the window starts) changes nothing.
      if (!ongoing && end <= start) continue;
      actions.push({ at: start, seq: 1, type: 'sleep', nap: e.kind === 'nap', wakeAt, end: ongoing ? null : end, ongoing, claimed: e.stated - e.slept * H });
      if (!ongoing) actions.push({ at: end, seq: 0, type: 'wake' });
      continue;
    }
    const b = Math.floor(e.at / (BUCKET_MIN * MIN));
    if (!groups.has(b)) groups.set(b, { at: e.at, seq: 2, type: 'events', events: [] });
    const g = groups.get(b);
    g.at = Math.min(g.at, e.at);
    g.events.push(e);
  }
  for (const g of groups.values()) actions.push(g);
  return actions.sort((a, b) => a.at - b.at || a.seq - b.seq);
}

const samePendingTarget = (p, kind, label) => p.kind === kind && (!label || !p.label || p.label === label || sameLabel(p.label, label));

/**
 * Separates pending intentions ('going_to'/'started') and cancellations ('cancelled') from immediately applicable
 * ('done'/'ongoing') events, and clears matching pending items once completed or ongoing.
 */
function resolvePending(events, existing, now) {
  const t0 = now.getTime();
  const nowIso = now.toISOString();
  let pending = existing.slice();
  const remaining = [];
  let queuedCount = 0;
  let cancelledCount = 0;
  for (const e of events) {
    const label = labelOf(e);
    if (e.status === 'cancelled') {
      pending = pending.filter((p) => !samePendingTarget(p, e.kind, label));
      cancelledCount += 1;
      continue;
    }
    if (e.status === 'going_to' || e.status === 'started') {
      const delayMin = e.kind === 'meal' || e.kind === 'exercise' ? PENDING_MEAL_EXERCISE_MIN : PENDING_OTHER_MIN;
      const idx = pending.findIndex((p) => samePendingTarget(p, e.kind, label));
      const prev = idx >= 0 ? pending[idx] : null;
      const firstSeenAt = prev ? prev.firstSeenAt : nowIso;
      const confirmAt = prev ? prev.confirmAt : new Date(t0 + delayMin * MIN).toISOString();
      const { status: _drop, ...clean } = e;
      const cleanEv = { ...clean, h: 0 };
      const item = {
        id: `${e.kind}:${label || (prev ? prev.label : '')}`,
        kind: e.kind,
        label: label || (prev ? prev.label : ''),
        event: cleanEv,
        firstSeenAt,
        lastSeenAt: nowIso,
        confirmAt,
      };
      if (idx >= 0) pending[idx] = item;
      else pending.push(item);
      queuedCount += 1;
      continue;
    }
    pending = pending.filter((p) => !samePendingTarget(p, e.kind, label));
    remaining.push(e);
  }
  return { nextPending: pending.slice(-8), remaining, queuedCount, cancelledCount };
}

/**
 * Splits incoming meals against an active ongoing meal (< 45m window) into incremental portion upgrades, silent no-ops,
 * and brand-new events for `screenEvents`. Respects snack-then-lunch (>= 25m apart, different name, not ongoing).
 */
function coalesceMeals(events, activeMeal, stamps, now) {
  let am = activeMeal ? { ...activeMeal } : null;
  let nextStamps = stamps.slice();
  const upgrades = [];
  const toScreen = [];
  let noops = 0;
  const t0 = now.getTime();
  const nowIso = now.toISOString();
  for (const e of events) {
    if (e.kind !== 'meal' || !am) { toScreen.push(e); continue; }
    const label = labelOf(e);
    const gapMin = Math.abs(t0 - Date.parse(am.lastAt)) / MIN;
    const snackThenLunch = am.appliedPortion === 'snack' && e.status !== 'ongoing' && e.portion !== 'snack' && !sameLabel(am.label, label) && gapMin >= 25;
    const matchesActive = gapMin <= ACTIVE_MEAL_WINDOW_MIN && !snackThenLunch
      && (e.status === 'ongoing' || sameLabel(am.label, label) || (!label && !am.label) || PORTION_RANK[e.portion] > PORTION_RANK[am.appliedPortion]);
    if (!matchesActive) { toScreen.push(e); continue; }
    const newRank = PORTION_RANK[e.portion] || 3;
    const oldRank = PORTION_RANK[am.appliedPortion] || 1;
    if (newRank > oldRank) {
      const toPts = (MEAL_INTAKE_PTS[e.portion] || 0) + (e.profile === 'sugary' || e.profile === 'rich' ? 0.5 : 0);
      upgrades.push({
        at: t0,
        seq: 2,
        type: 'meal_upgrade',
        fromPortion: am.appliedPortion,
        toPortion: e.portion,
        fromPts: am.appliedPts,
        toPts,
        event: e,
      });
      am = {
        ...am,
        lastAt: nowIso,
        label: label || am.label,
        appliedPortion: e.portion,
        appliedPts: toPts,
        food: e.name || am.food,
      };
      // Update latest meal stamp in-place rather than pushing a second stamp.
      for (let i = nextStamps.length - 1; i >= 0; i -= 1) {
        if (nextStamps[i].k === 'meal') {
          const st = { ...nextStamps[i], t: nowIso, l: am.label };
          if (e.portion !== 'snack') delete st.p;
          nextStamps[i] = st;
          break;
        }
      }
    } else {
      noops += 1;
      if (e.status === 'ongoing') am = { ...am, lastAt: nowIso };
    }
  }
  return { toScreen, upgrades, noops, activeMeal: am, stamps: nextStamps };
}

/**
 * Auto-confirms deferred pending intentions ('going_to' / 'started') once their 15-20m timer elapses without
 * cancellation, applying them through applySceneEvents and syncing `needs` via `advance`.
 * @param {import('./state.js').Entry} entry
 * @param {{ profile: import('./state.js').Profile, tz: string, now: Date, kinId?: string|null }} opts
 * @returns {{ entry: import('./state.js').Entry, confirmed: number }}
 */
export function flushPendingIntents(entry, { profile, tz, now, kinId = null }) {
  if (!entry || entry.phase !== 'tracking' || !entry.engine) return { entry, confirmed: 0 };
  const engine = /** @type {any} */ (entry.engine);
  const t0 = now.getTime();
  const nowIso = now.toISOString();
  const rawPending = engine.sceneLog && Array.isArray(engine.sceneLog.pending) ? engine.sceneLog.pending : [];
  const log = saneLog(engine.sceneLog, now);
  const due = [];
  const kept = [];
  for (const p of log.pending) {
    if (Date.parse(p.confirmAt) <= t0 && t0 - Date.parse(p.firstSeenAt || p.lastSeenAt) <= EVENT_MAX_AGE_H * H) due.push(p);
    else kept.push(p);
  }
  if (!due.length) {
    if (log.pending.length === rawPending.length) return { entry, confirmed: 0 };
    const nextLog = { ...(engine.sceneLog || { checkpoint: null, stamps: log.stamps, marks: log.marks }), pending: kept };
    return { entry: { ...entry, engine: { ...engine, sceneLog: nextLog } }, confirmed: 0 };
  }

  let state = { ...engine };
  const values = { ...state.values };
  const stamps = log.stamps.slice();
  let activeMeal = log.activeMeal;
  const refills = [];
  const toApply = [];
  let applied = 0;

  for (const p of due) {
    const ev = readEvent(p.event);
    if (!ev || ev.kind === 'sleep' || ev.kind === 'nap') continue;
    const k = capKind(ev.kind);
    if (dayCount(stamps, k, t0) >= PER_DAY[k]) continue;
    const recentSame = stamps.some((s) => capKind(s.k) === k && Math.abs(t0 - Date.parse(s.t)) / MIN <= 15);
    if (recentSame) continue;
    const label = labelOf(ev);
    const st = { k: ev.kind, l: label, t: nowIso };
    if (ev.kind === 'meal' && ev.portion === 'snack') st.p = 'snack';
    stamps.push(st);
    toApply.push(ev);
    if (ev.kind === 'meal') {
      const pts = (MEAL_INTAKE_PTS[ev.portion] || 0) + (ev.profile === 'sugary' || ev.profile === 'rich' ? 0.5 : 0);
      activeMeal = { startedAt: nowIso, lastAt: nowIso, label, appliedPortion: ev.portion, appliedPts: pts, food: ev.name || '' };
    }
  }

  if (toApply.length) {
    const before = { ...values };
    applySceneEvents({ values, state, profile, health: entry.health || null, events: toApply.map(engineEvent), at: now, kinId: null, tz });
    for (const ev of toApply) {
      const need = MAIN_NEED[ev.kind];
      if (values[need] !== undefined) {
        refills.push({ need, at: nowIso, what: refillText(ev), where: 'in the chat', delta: Math.round(values[need] - before[need]) });
      }
      applied += 1;
    }
  }

  const needs = {};
  for (const id of Object.keys(entry.needs)) {
    const n = entry.needs[id];
    const fresh = refills.filter((r) => r.need === id).map(({ need, ...r }) => r);
    needs[id] = { ...n, recent: [...fresh, ...n.recent].slice(0, 5) };
  }
  const updated = { ...entry, needs, engine: { ...state, values, at: nowIso, sceneLog: null } };
  const moved = advance(updated, { profile, tz, now, kinId });
  const done = /** @type {any} */ (moved.engine);
  const outLog = {
    checkpoint: checkpointOf(done, moved.health),
    stamps: stamps.sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(-STAMPS_MAX),
    marks: log.marks,
    pending: kept,
    activeMeal,
    lastReadDiag: log.lastReadDiag,
  };
  return { entry: { ...moved, tellsToday: entry.tellsToday, engine: { ...done, sceneLog: outLog } }, confirmed: applied };
}

/**
 * A read's events and sleep state applied to an entry already brought to `now` (advance). With a usable checkpoint
 * the body is re-simulated from it to now with each event at its time; without one (the first read, a damaged, future
 * or too old checkpoint) every event goes at `now`.
 * - The replay follows the health as it was (the checkpoint's, then each change the live runs recorded, review M4);
 *   the rollover's ledger, health itself, the cycle, physical and the relationships stay as the live runs left them;
 *   the notes' records and tellsToday are not touched. An event's intake always counts in the open day's ledger: one
 *   from a day already closed is carried into today's (review L1).
 * - Sleep: a stated sleep the engine already had keeps its start and ends at the stated time (the schedule cannot
 *   wake it earlier, review M3); a nap right after the last one continues it (review L3).
 * - Then the sleep state now (the scene wins): awake wakes the Kin when the chat is live (`live`), a collapse from
 *   exhaustion at most once an hour (review L4); asleep or napping starts the sleep or nap when the person has not
 *   written within the last quarter hour (`quiet`).
 * Finally the entry is brought up to date (needs, rates, next changes) and the checkpoint moves to now.
 * @param {import('./state.js').Entry} entry
 * @param {{ read: ReturnType<typeof readEvents>, same: boolean, live: boolean, quiet?: boolean, now: Date, profile: import('./state.js').Profile, tz: string, kinId?: string|null }} r
 * @returns {{ entry: import('./state.js').Entry, applied: number, dropped: number, slept: string|null }}
 */
export function applySceneRead(entry, { read, same, live, quiet = true, now, profile, tz, kinId = null }) {
  const engine = /** @type {any} */ (entry.engine);
  const t0 = now.getTime();
  const nowIso = now.toISOString();
  const ids = Object.keys(engine.values);
  const log = saneLog(engine.sceneLog, now);
  const cp = usableCheckpoint(log.checkpoint, now, ids) ? log.checkpoint : null;
  const floor = cp ? Date.parse(cp.at) : t0;
  // Not quiet (the person just wrote and the newest message is theirs): an ongoing sleep or nap is not believed,
  // stated as sleep_state or in the events alike (re-review N1).
  const ongoingSleep = (e) => (e.kind === 'sleep' || e.kind === 'nap') && e.h === 0;
  const visible = quiet ? read.events : read.events.filter((e) => !ongoingSleep(e));
  const pendingRes = same
    ? { nextPending: log.pending, remaining: visible, queuedCount: 0, cancelledCount: 0 }
    : resolvePending(visible, log.pending, now);
  const coalesced = same
    ? { toScreen: pendingRes.remaining, upgrades: [], noops: 0, activeMeal: log.activeMeal, stamps: log.stamps }
    : coalesceMeals(pendingRes.remaining, log.activeMeal, log.stamps, now);
  const screened = screenEvents({ events: coalesced.toScreen, stamps: coalesced.stamps, now, floor, same });
  let nextActiveMeal = coalesced.activeMeal;
  for (const acc of screened.accepted) {
    if (acc.kind === 'meal') {
      const pts = (MEAL_INTAKE_PTS[acc.portion] || 0) + (acc.profile === 'sugary' || acc.profile === 'rich' ? 0.5 : 0);
      nextActiveMeal = {
        startedAt: new Date(acc.at).toISOString(),
        lastAt: nowIso,
        label: labelOf(acc),
        appliedPortion: acc.portion,
        appliedPts: pts,
        food: acc.name || '',
      };
    }
  }
  const appliedCount = screened.accepted.length + coalesced.upgrades.length;
  const dropped = Object.values(screened.dropped).reduce((a, b) => a + b, 0) + (read.events.length - visible.length) + coalesced.noops;
  const diagReason = same ? 'same_turn'
    : !read.events.length ? 'no_events'
      : appliedCount > 0 && pendingRes.queuedCount > 0 ? 'mixed'
        : appliedCount > 0 ? 'applied'
          : pendingRes.queuedCount > 0 ? 'pending'
            : pendingRes.cancelledCount > 0 ? 'cancelled'
              : 'deduped';
  const lastReadDiag = {
    at: nowIso,
    turnChanged: !same,
    rawCount: read.events.length,
    appliedCount,
    droppedCount: dropped + pendingRes.cancelledCount,
    pendingCount: pendingRes.nextPending.length,
    reason: diagReason,
  };
  const actions = [...actionsOf(screened.accepted, floor, now), ...coalesced.upgrades].sort((a, b) => a.at - b.at || a.seq - b.seq);
  let sleepState = same ? null : read.sleepState;
  if ((sleepState === 'asleep' || sleepState === 'napping') && !quiet) sleepState = null;
  // The chat unchanged and the Kin still asleep in a sleep the scene holds: held again (re-review N4).
  const holdAgain = same && read.sleepState === 'asleep' && engine.asleep && Boolean(engine.sceneMainUntil);
  const wantsChange = holdAgain || (sleepState && (sleepState === 'awake' ? live && (engine.asleep || isAsleep(now, profile, tz)) : !engine.asleep));
  const nowHealth = entry.health || null;
  if (!actions.length && !wantsChange) {
    const quietEngine = {
      ...engine,
      sceneLog: {
        checkpoint: checkpointOf(engine, nowHealth),
        stamps: screened.stamps,
        marks: [],
        pending: pendingRes.nextPending,
        activeMeal: nextActiveMeal,
        lastReadDiag,
      },
    };
    return { entry: { ...entry, engine: quietEngine }, applied: 0, dropped, slept: null };
  }

  // The body from the checkpoint (fast fields and exact values), everything else as the live runs left it.
  const replay = Boolean(cp) && actions.some((a) => a.at < t0);
  const body = replay ? normalizeEngineBody(cp.body) : {};
  /** @type {any} */
  let state = { ...engine };
  if (replay) for (const k of FAST) state[k] = body[k];
  let values = { ...(replay ? cp.values : engine.values) };
  // The health along the window: the checkpoint's, then each recorded change at its time.
  let health = replay ? (cp.health || null) : nowHealth;
  if (replay) {
    for (const m of log.marks) {
      const at = Date.parse(m.at);
      if (at > floor && at < t0) actions.push({ at, seq: -1, type: 'health', health: m.health || null });
    }
    actions.sort((a, b) => a.at - b.at || a.seq - b.seq);
  }
  const today = engine.day || dayKey(now, tz);
  const simEvents = [];
  const refills = [];
  const phaseAt = (t) => { const c = cycleOn(new Date(t), profile, tz, state.cycleState || null); return c ? c.fx : null; };
  let t = replay ? floor : t0;
  const runTo = (to) => {
    if (to <= t) return;
    // kinId null and the health frozen as it was: no draws; state.day stays today, so no rollover runs again.
    const r = simulate({ values, state: { ...state, day: today }, from: new Date(t), to: new Date(to), profile, tz, health, kinId: null, frozenHealth: true });
    values = r.values; state = r.state; simEvents.push(...r.events); t = to;
  };
  const sleepNow = (at, nap, wakeAt, mainEnd = null, claimed = null) => {
    if (state.asleep) {
      // Already asleep (the schedule, a collapse): the scene's stated end holds, not the schedule's.
      if (!nap && mainEnd) state.sceneMainUntil = new Date(mainEnd).toISOString();
      return false;
    }
    // A stated night that the engine ended earlier (the schedule woke the Kin before the last read): the night goes
    // on from where it was, to the stated end. The awake time before the window cannot be undone (it is before the
    // checkpoint), but the night counts as one sleep and the Kin is asleep until then.
    const awake = state.awakeSince ? Date.parse(state.awakeSince) : NaN;
    const resumes = !nap && mainEnd && claimed !== null && Number.isFinite(awake) && claimed <= awake && awake <= at && state.lastSleepHours;
    if (resumes && mainEnd - awake > RESUME_MAX_H * H) {
      // The schedule's wake is long past (re-review N3): the claim cannot turn hours the engine had awake into sleep.
      // It is a nap at most: the last NAP_CEILING_H before its end, inside the window.
      return { napFrom: Math.max(at, Math.min(mainEnd, t0) - NAP_CEILING_H * H) };
    }
    if (resumes) {
      const nightStart = awake - state.lastSleepHours * H;
      state.sleepSource = 'schedule';
      state.awakeOverride = false;
      state.awakeOverrideUntil = null;
      beginSleep(state, values, at, { health, phase: phaseAt(at), profile });
      state.sleepSince = new Date(nightStart).toISOString();
      state.sceneWakeAt = null;
      state.sceneMainUntil = new Date(mainEnd).toISOString();
      return true;
    }
    const sinceNap = nap && state.lastNapEndAt && Date.parse(state.lastNapEndAt) <= at ? at - Date.parse(state.lastNapEndAt) : Infinity;
    const chained = sinceNap <= NAP_CHAIN_MIN * MIN;
    if (nap && !chained && sinceNap < NAP_REST_H * H) return false; // too soon for another nap
    if (chained && Date.parse(state.lastNapSince || state.lastNapEndAt) + NAP_CEILING_H * H <= at) return false; // the nap is over
    state.sleepSource = !nap && isAsleep(new Date(at), profile, tz) ? 'schedule' : 'scene';
    state.awakeOverride = false;
    state.awakeOverrideUntil = null;
    beginSleep(state, values, at, { health, phase: phaseAt(at), profile });
    if (chained) {
      // The same nap, resumed: it counts from its first start (the ceiling and the bedtime delay see all of it), and
      // a nap already past its 1.5 h gets only a quarter hour more.
      state.sleepSince = state.lastNapSince || state.sleepSince;
      wakeAt = Math.max(wakeAt, at + 15 * MIN);
      wakeAt = Math.min(wakeAt, Math.max(at + 15 * MIN, Date.parse(state.sleepSince) + NAP_CEILING_H * H));
    }
    state.sceneWakeAt = nap ? new Date(wakeAt).toISOString() : null;
    state.sceneMainUntil = !nap && mainEnd ? new Date(mainEnd).toISOString() : null;
    return true;
  };
  const wakeNow = (at, fromScene = false) => {
    let woke = false;
    if (state.asleep) {
      const collapse = state.sleepSource === 'exhaustion';
      if (fromScene && collapse && state.exhaustionWokeAt && at - Date.parse(state.exhaustionWokeAt) < EXHAUSTION_WAKE_MIN * MIN) return false;
      endSleep(state, values, at, simEvents);
      if (collapse && fromScene) state.exhaustionWokeAt = new Date(at).toISOString();
      woke = true;
    }
    // Awake inside the profile's sleep window: held for SCENE_AWAKE_H (the schedule's sleep comes back after it,
    // unless the next read says awake again).
    if (isAsleep(new Date(at), profile, tz)) {
      state.awakeOverride = true;
      state.awakeOverrideUntil = new Date(at + SCENE_AWAKE_H * H).toISOString();
    }
    return woke;
  };
  for (let i = 0; i < actions.length; i += 1) {
    const a = actions[i];
    runTo(a.at);
    if (a.type === 'health') health = a.health;
    else if (a.type === 'sleep') {
      const r = sleepNow(a.at, a.nap, a.wakeAt, a.ongoing && !a.nap ? t0 + SCENE_SLEEP_HOLD_H * H : a.end, a.claimed);
      if (r && r.napFrom !== undefined) {
        // Re-planned as a nap: inserted at its time among what is left.
        const nap = { at: r.napFrom, seq: 1, type: 'sleep', nap: true, wakeAt: a.end || r.napFrom + NAP_CEILING_H * H, end: null, ongoing: false, claimed: null };
        const rest = actions.slice(i + 1).concat([nap]).sort((x, y) => x.at - y.at || x.seq - y.seq);
        actions.splice(i + 1, actions.length, ...rest);
      }
    }
    else if (a.type === 'wake') wakeNow(a.at);
    else if (a.type === 'meal_upgrade') {
      const beforeH = values.hunger;
      const gain = applyMealUpgrade({
        values, state, fromPortion: a.fromPortion, toPortion: a.toPortion, fromPts: a.fromPts, toPts: a.toPts,
        mealProfile: a.event.profile, food: a.event.name, health, at: new Date(a.at),
      });
      if (values.hunger !== undefined && (gain > 0 || values.hunger > beforeH)) {
        refills.push({ need: 'hunger', at: new Date(a.at).toISOString(), what: refillText(a.event), where: 'in the chat', delta: Math.round(values.hunger - beforeH) });
      }
    } else {
      // A turn's intake goes into the open day's ledger, whatever day it was stated on (review L1: a dinner at 23:30
      // read at 00:30 would otherwise count in no day).
      const before = { ...values };
      applySceneEvents({ values, state, profile, health, events: a.events.map(engineEvent), at: new Date(a.at), kinId: null, tz });
      for (const e of a.events) {
        const need = MAIN_NEED[e.kind];
        if (values[need] === undefined) continue;
        refills.push({ need, at: new Date(a.at).toISOString(), what: refillText(e), where: 'in the chat', delta: Math.round(values[need] - before[need]) });
      }
    }
  }
  runTo(t0);
  health = nowHealth;

  // The sleep state now: the scene wins.
  let slept = null;
  if (sleepState === 'awake' && live) { if (wakeNow(t0, true)) slept = 'woke'; }
  else if (sleepState === 'asleep' && sleepNow(t0, false, null, t0 + SCENE_SLEEP_HOLD_H * H) === true) slept = 'asleep';
  else if (holdAgain && state.asleep && state.sceneMainUntil) state.sceneMainUntil = new Date(t0 + SCENE_SLEEP_HOLD_H * H).toISOString();
  else if (sleepState === 'napping' && sleepNow(t0, true, t0 + NAP_LEFT_H * H) === true) slept = 'napping';

  for (const id of Object.keys(values)) values[id] = Math.round(values[id] * 1e6) / 1e6;
  const next = { ...engine };
  for (const k of FAST) next[k] = state[k];
  next.dailyIntake = state.dailyIntake;
  next.dayExercise = state.dayExercise;
  next.dayTrackedMin = engine.dayTrackedMin;
  next.lastBalanceStep = engine.lastBalanceStep;
  next.values = values;
  next.day = engine.day;
  next.at = now.toISOString();

  // "Last refills": the events read, and what the replay re-simulated (wakes) in place of what the live runs said.
  const needs = {};
  for (const id of Object.keys(entry.needs)) {
    const n = entry.needs[id];
    const kept = replay ? n.recent.filter((r) => !r.at || Date.parse(r.at) < floor) : n.recent;
    const fresh = [...refills, ...simEvents].filter((r) => r.need === id).map(({ need, ...r }) => r);
    needs[id] = { ...n, recent: [...fresh, ...kept].sort((a, b) => Date.parse(b.at || '') - Date.parse(a.at || '')).slice(0, 5) };
  }
  const moved = advance({ ...entry, needs, engine: { ...next, sceneLog: null } }, { profile, tz, now, kinId });
  const done = /** @type {any} */ (moved.engine);
  const out = {
    ...moved,
    tellsToday: entry.tellsToday,
    engine: {
      ...done,
      sceneLog: {
        checkpoint: checkpointOf(done, moved.health),
        stamps: screened.stamps,
        marks: [],
        pending: pendingRes.nextPending,
        activeMeal: nextActiveMeal,
        lastReadDiag,
      },
    },
  };
  return { entry: out, applied: appliedCount, dropped, slept };
}
