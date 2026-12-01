// The scene read's cadence (Phase 4a, spec section 4.3): the engine runs at every 15-minute start with no credits,
// and the Kin is read (one kin ask, Template 2) only when a read is due. Pure: no Node, no clock of its own.
//   - The newest chat message is fingerprinted: Template 2's `last_msg` ({ by, tail }) is normalized and hashed
//     (FNV-1a, 32 bits) at once; only the 8-hex hash is kept (engine.lastTurnHash). The tail's words are dropped.
//   - A read that shows a live chat (afterRead) makes the next read come in 15 min. Otherwise an idle ladder: 30, 60,
//     then 90 min. While the Kin is asleep in the engine, a light check every 2 h; a live chat seen at one reads every
//     15 min again until it goes idle (the first start after waking reads). None while the person paused it.
//   - Update status (a manual read) always reads, and never steps the ladder.
import { fnv1a } from './rng.js';
import { dayKey } from './time.js';

const MIN = 60000;
/** Minutes to the next read: index 0 is an active chat, then the idle steps (the cap while the Kin is awake). */
export const LADDER_MIN = [15, 30, 60, 90];
export const MAX_IDLE_STEP = LADDER_MIN.length - 1;
/** Minutes between the light checks while the Kin is asleep (about four a night). */
export const SLEEP_CHECK_MIN = 120;
/** A start this early is still the start the read was planned for (the cron's own jitter). */
export const EARLY_MIN = 2;
/** The newest message's last words that are hashed: the Kin is asked for 6; a miscount of one or two still matches. */
export const TAIL_WORDS = 5;
export const SCENE_MODES = ['active', 'idle', 'asleep', 'paused'];

/** Hashes remembered: one seen among them again is not a new message (a Kin flipping between two tails). */
export const RING = 3;
/** The person's last message this recent (last_from_person, hours) makes a read a sign of a live chat. */
export const RECENT_H = 1;
/** Reads in a row a live chat is believed on last_from_person alone (the tail never changing): 3 h at 15 min. */
export const CONTACT_RUN_MAX = 12;
/**
 * Reads in a row with the person's last message recent, past which even a changing chat steps the idle ladder: 8 h
 * of a live chat at 15 min. A Kin stuck on "just now" with a tail that changes at every read would otherwise be read
 * 96 times a day; an honest chat that long is still read, at the ladder's spacing (the contact is judged by the
 * conversation's credit anyway, relationships.js).
 */
export const LIVE_RUN_MAX = 32;
/** An uncorroborated change (or an unusable last_msg) weighs this much; each corroborated or unchanged read takes 1 off. */
export const DRIFT_STEP = 2;
export const DRIFT_MAX = 8;
/** Reads in a row with no usable answer before the correction is no longer sent (it is one more ask each time). */
export const CORRECTIONS_UNTIL = 2;
export const OWED_KEYS = ['body', 'relationships'];

/**
 * @typedef {{ lastReadAt: string|null, nextReadAt: string|null, idleSteps: number, mode: 'active'|'idle'|'asleep'|'paused',
 *   readsToday: number, readsDay: string|null, ring: string[], driftRun: number, contactRun: number, liveRun: number, badRun: number,
 *   owed: string[] }} Scene
 */

/** @returns {Scene} */
export const emptyScene = () => ({
  lastReadAt: null, nextReadAt: null, idleSteps: 0, mode: 'active', readsToday: 0, readsDay: null,
  ring: [], driftRun: 0, contactRun: 0, liveRun: 0, badRun: 0, owed: [],
});

const WHO = { person: 'person', user: 'person', 'the person': 'person', you: 'person', kin: 'kin', me: 'kin', i: 'kin', myself: 'kin' };

/**
 * The words of a tail as they are hashed: accents dropped, lower case, letters and digits only (any other character
 * is a space), the last TAIL_WORDS words. Punctuation, case and spacing variants of one message give the same words.
 */
export function tailWords(tail) {
  const plain = String(tail).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const words = plain.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
  return words.slice(-TAIL_WORDS).join(' ');
}

/**
 * The newest message's fingerprint from Template 2's `last_msg`: an 8-hex FNV-1a hash of "by:words", or null when the
 * slot is missing or unusable (garbled). The text itself never leaves this function.
 * @param {any} v the parsed answer
 * @returns {string|null}
 */
export function turnHashOf(v) {
  const m = v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, 'last_msg') ? v.last_msg : null;
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.tail !== 'string') return null;
  const said = typeof m.by === 'string' ? m.by.trim().toLowerCase() : '';
  const by = Object.prototype.hasOwnProperty.call(WHO, said) ? WHO[said] : null;
  const words = tailWords(m.tail);
  if (!by || !words) return null;
  return fnv1a(`${by}:${words}`).toString(16).padStart(8, '0');
}

/** Who wrote the newest message per Template 2's `last_msg` ('person' | 'kin'), or null when unusable. */
export function turnByOf(v) {
  const m = v && typeof v === 'object' && Object.prototype.hasOwnProperty.call(v, 'last_msg') ? v.last_msg : null;
  if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.by !== 'string') return null;
  const said = m.by.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(WHO, said) ? WHO[said] : null;
}

/** The quarter-hour slot a start belongs to (a start up to EARLY_MIN early is the next slot's). */
const slotOf = (now) => Math.floor((now.getTime() + EARLY_MIN * MIN) / (15 * MIN)) * 15 * MIN;
const ms = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN);

/**
 * The cadence record as the run may believe it at `now`: a read or a planned read further ahead than the ladder
 * allows (a damaged file, a clock that once jumped forward) is forgotten (the next start reads), counts out of range
 * are clamped. Forward-only: nothing here moves a time ahead.
 * @param {Partial<Scene>|null} raw @param {Date} now @returns {Scene}
 */
export function saneScene(raw, now, tz = 'UTC') {
  const s = { ...emptyScene(), ...(raw || {}) };
  const t = now.getTime();
  const count = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v)) || 0));
  if (!(ms(s.lastReadAt) <= t)) s.lastReadAt = null;
  if (!(ms(s.nextReadAt) <= t + (Math.max(LADDER_MIN[MAX_IDLE_STEP], SLEEP_CHECK_MIN) + EARLY_MIN) * MIN)) s.nextReadAt = null;
  s.idleSteps = count(s.idleSteps, MAX_IDLE_STEP);
  s.driftRun = count(s.driftRun, DRIFT_MAX);
  s.contactRun = count(s.contactRun, 1e6);
  s.liveRun = count(s.liveRun, 1e6);
  s.badRun = count(s.badRun, 1e6);
  s.readsToday = count(s.readsToday, 1e6);
  // A count dated after today (a damaged file, a clock that once jumped forward) would never restart: dropped.
  if (s.readsDay && s.readsDay > dayKey(now, tz)) { s.readsDay = null; s.readsToday = 0; }
  s.ring = Array.isArray(s.ring) ? s.ring.filter((h) => typeof h === 'string' && /^[0-9a-f]{8}$/.test(h)).slice(0, RING) : [];
  s.owed = Array.isArray(s.owed) ? OWED_KEYS.filter((k) => s.owed.indexOf(k) >= 0) : [];
  if (SCENE_MODES.indexOf(s.mode) < 0) s.mode = s.idleSteps ? 'idle' : 'active';
  return s;
}

/** The day's read count moved to `now`'s day. */
function onDay(s, now, tz) {
  const today = dayKey(now, tz);
  return s.readsDay === today ? s : { ...s, readsDay: today, readsToday: 0 };
}

/**
 * Whether this start reads the Kin. Paused (by the person): no read, and the next start after that reads at once.
 * Asleep (the engine), a light check every SLEEP_CHECK_MIN: falling asleep plans the first one that long after the
 * last read; a live
 * chat seen at a check (mode 'active') is read every 15 min as when awake, until it goes idle (afterRead). The first
 * start after waking reads. Otherwise a manual read always reads; a scheduled one when the planned read is due.
 * Phase 4b: a live conversation at night wakes the Kin (events.js, applySceneRead: the scene's sleep_state wins over
 * the engine's sleep); this cadence only follows engine.asleep, so the first start after that wake reads as waking.
 * @param {Scene} s @param {{ now: Date, tz: string, asleep: boolean, paused: boolean, manual: boolean }} at
 * @returns {{ read: boolean, scene: Scene }}
 */
export function planRead(s, { now, tz, asleep, paused, manual }) {
  const scene = onDay(s, now, tz);
  if (paused) return { read: false, scene: { ...scene, mode: 'paused', nextReadAt: null } };
  const dueAt = (x) => !x.nextReadAt || now.getTime() >= ms(x.nextReadAt) - EARLY_MIN * MIN;
  if (asleep && scene.mode !== 'active') {
    // Falling asleep (or a record from before the light checks): the first check SLEEP_CHECK_MIN after the last read
    // (at once if that is past), or SLEEP_CHECK_MIN ahead when there was none.
    const from = ms(scene.lastReadAt);
    const first = (Number.isFinite(from) ? slotOf(new Date(from)) : slotOf(now)) + SLEEP_CHECK_MIN * MIN;
    const asleepScene = scene.mode === 'asleep' && scene.nextReadAt ? scene : { ...scene, mode: /** @type {'asleep'} */ ('asleep'), nextReadAt: new Date(first).toISOString() };
    return { read: manual || dueAt(asleepScene), scene: asleepScene };
  }
  const waking = !asleep && (scene.mode === 'asleep' || scene.mode === 'paused');
  const due = manual || waking || dueAt(scene);
  const mode = waking ? (scene.idleSteps ? 'idle' : 'active') : scene.mode;
  return { read: due, scene: { ...scene, mode } };
}

/**
 * The cadence after a read. A read is a sign of a live chat (the next read in 15 min) when the person's last message
 * is recent (`hours` ≤ RECENT_H) and either the chat's fingerprint is new (not among the last RING) or the fingerprint
 * stood still for fewer than CONTACT_RUN_MAX reads (a Kin whose tail never changes, a catchphrase: believed for 3 h,
 * then it must change), for at most LIVE_RUN_MAX reads in a row. Otherwise one idle step further (30, 60, 90 min). So:
 * - an honest live chat (new fingerprint, the person writing) reads every 15 min;
 * - a Kin whose tail drifts or flips (new or recently seen fingerprints, the person not writing) backs off;
 * - an unusable `last_msg` or an uncorroborated change (`hours` unknown) counts as a change only when the drift
 *   counter is at 0, then adds DRIFT_STEP; each corroborated or unchanged read takes one off (a Kin garbling every
 *   other answer backs off too);
 * - Update status keeps the step and the planned read unless the chat is live;
 * - asleep (`asleep`, the engine): a live chat whose fingerprint changed reads every 15 min as when awake; anything
 *   else (an unchanged or unusable fingerprint included) goes back to the light check, SLEEP_CHECK_MIN ahead (the
 *   idle ladder is kept for the morning).
 * `hours`: last_from_person (a number, Infinity for "none", null unknown).
 * `failure` when there was no usable answer: 'answer' (the Kin gave none: steps the ladder, so a Kin that never
 * answers in JSON cannot cost an ask and a correction every 15 min), else (Kindroid, time) the same step again.
 * Returns the new record, the fingerprint to keep, and whether this one was seen before (`same`: no new message per
 * the fingerprint; contact weighs it against last_from_person, relationships.js).
 * @param {Scene} s
 * @param {{ now: Date, hash: string|null, hours?: number|null, last?: string|null, manual: boolean, answered: boolean,
 *   failure?: string|null, asks: number, asleep?: boolean }} r
 * @returns {{ scene: Scene, lastTurnHash: string|null, same: boolean }}
 */
export function afterRead(s, { now, hash, hours = null, last = null, manual, answered, failure = null, asks, asleep = false }) {
  const scene = { ...s, readsToday: s.readsToday + Math.max(0, asks) };
  const at = (steps) => new Date(slotOf(now) + LADDER_MIN[steps] * MIN).toISOString();
  const sleepCheck = () => new Date(slotOf(now) + SLEEP_CHECK_MIN * MIN).toISOString();
  const wake = (x) => ({ ...x, idleSteps: 0, mode: /** @type {'active'} */ ('active'), nextReadAt: at(0) });
  const idle = (x) => {
    if (manual && x.nextReadAt) return x; // Update status: the ladder and its planned read stay as they were
    if (asleep) return { ...x, mode: /** @type {'asleep'} */ ('asleep'), nextReadAt: sleepCheck() };
    const steps = Math.min(MAX_IDLE_STEP, x.idleSteps + 1);
    return { ...x, idleSteps: steps, mode: /** @type {'idle'} */ ('idle'), nextReadAt: at(steps) };
  };
  // The ring always holds the stored fingerprint first (a record from before the ring had only lastTurnHash).
  const ring = last && scene.ring.indexOf(last) < 0 ? [last, ...scene.ring].slice(0, RING) : scene.ring;
  if (!answered) {
    if (failure === 'answer') return { scene: idle({ ...scene, ring, badRun: scene.badRun + 1 }), lastTurnHash: last, same: false };
    const again = asleep && scene.mode === 'asleep' ? sleepCheck() : at(scene.idleSteps);
    return { scene: { ...scene, ring, nextReadAt: manual && scene.nextReadAt ? scene.nextReadAt : again }, lastTurnHash: last, same: false };
  }
  const read = { ...scene, ring, badRun: 0, lastReadAt: now.toISOString() };
  const known = hash !== null;
  const same = known && ring.indexOf(hash) >= 0;
  const fresh = known && !same;
  const recent = typeof hours === 'number' && hours <= RECENT_H;
  const nextRing = known ? [hash, ...ring.filter((h) => h !== hash)].slice(0, RING) : ring;
  const keep = known ? hash : last;
  const less = Math.max(0, read.driftRun - 1);
  const live = recent ? read.liveRun + 1 : 0;
  // Asleep, only a chat that changed (a fingerprint not among the last RING) turns a light check into a live read.
  const active = (x) => (asleep && !fresh ? idle(x) : wake(x));
  let next;
  if (recent && live > LIVE_RUN_MAX) next = idle({ ...read, contactRun: read.contactRun + (fresh ? 0 : 1), liveRun: live, driftRun: less });
  else if (recent && fresh) next = active({ ...read, contactRun: 0, liveRun: live, driftRun: less });
  else if (recent) {
    const run = read.contactRun + 1;
    next = run <= CONTACT_RUN_MAX ? active({ ...read, contactRun: run, liveRun: live, driftRun: less }) : idle({ ...read, contactRun: run, liveRun: live, driftRun: less });
  } else if (same) {
    next = idle({ ...read, contactRun: 0, liveRun: 0, driftRun: less });
  } else if (hours === null) {
    // A change nothing corroborates (last_from_person unknown), or no usable fingerprint: once, then it must earn it.
    const drift = Math.min(DRIFT_MAX, read.driftRun + DRIFT_STEP);
    next = read.driftRun === 0 ? active({ ...read, contactRun: 0, liveRun: 0, driftRun: drift }) : idle({ ...read, contactRun: 0, liveRun: 0, driftRun: drift });
  } else {
    // The person's last message is old (or none): a new fingerprint is the Kin's own message, or a drifting tail.
    next = idle({ ...read, contactRun: 0, liveRun: 0, driftRun: fresh || !known ? Math.min(DRIFT_MAX, read.driftRun + DRIFT_STEP) : less });
  }
  return { scene: { ...next, ring: nextRing }, lastTurnHash: keep, same };
}
