// Reading the Kin's mood (spec, section 10): one line of JSON with four slots. The mood is a mirror: it is shown to
// the person and never told back to the Kin, so nothing here leads to kin tell. Pure: no Node.
import { MOODS, MOOD_ABOUT } from './needs.js';
import { parseJsonObject } from './json.js';
import { oneLine } from './state.js';
import { CHAT_DAYS } from './constants.js';
import { turnHashOf, turnByOf } from './scene.js';
import { readEvents, MAX_ITEMS } from './events.js';

/** The Kin sees this many hours of chat: an answer past it is read as the edge (a lower bound on the absence). */
export const CONTACT_MAX_H = CHAT_DAYS * 24;

/**
 * The `last_from_person` slot: { hours } (0 to under 48, to the half hour), { none: true } when no message from the
 * person is visible or the answer is 48 h or more (the edge of the visible chat: a lower bound on the absence, never
 * a message), or null when it is missing or unreadable (contact unknown: it never cools anything). Never part of the
 * mood: it is a contact time, kept apart from what the person is shown as the Kin's mood.
 */
export function readContact(v) {
  if (!v || typeof v !== 'object' || !Object.prototype.hasOwnProperty.call(v, 'last_from_person')) return null;
  const x = v.last_from_person;
  if (typeof x === 'string' && /^\s*none\s*$/i.test(x)) return { none: true };
  const n = typeof x === 'number' ? x : typeof x === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(x) ? Number(x) : NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  const hours = Math.round(n * 2) / 2;
  return hours >= CONTACT_MAX_H ? { none: true } : { hours };
}

/**
 * The contact entry from a reading at `at`: when the person last wrote (`none`: at the edge of the visible chat) and
 * when it was read. Null when unknown.
 * @param {{ hours?: number, none?: boolean }|null} c @param {Date} at
 * @returns {{ lastAt: string, readAt: string, none: boolean }|null}
 */
export function contactAt(c, at) {
  if (!c) return null;
  const h = c.none ? CONTACT_MAX_H : c.hours;
  return { lastAt: new Date(at.getTime() - h * 3600e3).toISOString(), readAt: at.toISOString(), none: Boolean(c.none) };
}

/** Moods outside the list, turned into the nearest one (spec, section 10.4). */
const NEAREST = {
  annoyed: 'irritated', frustrated: 'irritated', grumpy: 'irritated', cranky: 'irritated',
  nervous: 'anxious', worried: 'anxious', stressed: 'tense', restless: 'tense', 'on edge': 'tense',
  calm: 'content', relaxed: 'content', peaceful: 'content', satisfied: 'content', cozy: 'content',
  cheerful: 'happy', joyful: 'happy', glad: 'happy', excited: 'energized', motivated: 'inspired', creative: 'inspired',
  upset: 'sad', down: 'sad', melancholic: 'sad', heartbroken: 'sad', lonesome: 'lonely',
  afraid: 'scared', frightened: 'scared', ashamed: 'embarrassed', awkward: 'embarrassed', loving: 'affectionate',
  tender: 'affectionate', romantic: 'flirty', mischievous: 'playful', silly: 'playful', proud: 'confident',
  confused: 'dazed', sleepy: 'dazed', tired: 'dazed', drowsy: 'dazed', neutral: 'fine', okay: 'fine', ok: 'fine',
  furious: 'angry', mad: 'angry', envious: 'jealous', remorseful: 'guilty', 'ill at ease': 'uncomfortable',
};
const ABOUT_NEAREST = { me: 'myself', 'my health': 'my body', user: 'the person', you: 'the person', 'someone': 'someone else', nothing: 'nothing in particular', 'something that happened': 'a situation' };

/** The example in the question: an answer that gives it back is a copy, not a reading. */
const EXAMPLE = { mood: 'focused', cause: 'finishing a painting before the deadline' };

const word = (v) => String(v ?? '').trim().toLowerCase().replace(/[.!]+$/, '');

/**
 * The mood in an answer: { ok: true, mood: { mood, intensity, about, cause }, contact } or { ok: false, error } (in
 * fixed words: an answer's own words never go into the error). `contact` is readContact's, apart from the mood.
 * @param {string} text
 */
function readMoodObj(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'The answer is not a JSON object.' };
  const said = word(v.mood);
  const nearest = (map, k) => (Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null);
  const mood = MOODS.includes(said) ? said : nearest(NEAREST, said);
  if (!mood) return { ok: false, error: 'The mood is not one of the list.' };
  const cause = oneLine(typeof v.cause === 'string' ? v.cause : '', 120);
  if (mood === EXAMPLE.mood && word(cause) === EXAMPLE.cause) return { ok: false, error: 'The answer copied the example.' };
  const aboutSaid = word(v.about);
  const about = MOOD_ABOUT.includes(aboutSaid) ? aboutSaid : nearest(ABOUT_NEAREST, aboutSaid) || 'nothing in particular';
  const n = Math.round(Number(v.intensity));
  const intensity = mood === 'fine' ? 1 : Number.isFinite(n) ? Math.min(10, Math.max(1, n)) : 5;
  return { ok: true, mood: { mood, intensity, about, cause }, contact: readContact(v) };
}

/**
 * The mood in an answer: { ok: true, mood: { mood, intensity, about, cause }, contact } or { ok: false, error } (in
 * fixed words: an answer's own words never go into the error). `contact` is readContact's, apart from the mood.
 * @param {string} text
 */
export function readMood(text) {
  const parsed = parseJsonObject(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  return readMoodObj(parsed.value);
}

/**
 * Template 2's answer (the scene read): single JSON parse returning mood, contact, `turn`, `turnBy`, `events`,
 * `sleepState`, and `unknownCount`.
 * @param {string} text
 */
export function readScene(text) {
  const parsed = parseJsonObject(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const v = parsed.value;
  const read = readMoodObj(v);
  if (!read.ok) return read;
  const { events, sleepState } = readEvents(v);
  const rawList = v && typeof v === 'object' && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, 'events') && Array.isArray(v.events) ? v.events : null;
  const rawCount = rawList ? Math.min(rawList.length, MAX_ITEMS) : 0;
  const unknownCount = Math.max(0, rawCount - events.length);
  const by = turnByOf(v);
  return { ...read, turn: turnHashOf(v), lastBy: by, turnBy: by, events, sleepState, unknownCount };
}
