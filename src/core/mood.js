// Reading the Kin's mood (spec, section 10): one line of JSON with four slots. The mood is a mirror: it is shown to
// the person and never told back to the Kin, so nothing here leads to kin tell. Pure: no Node.
import { MOODS, MOOD_ABOUT } from './needs.js';
import { parseJsonObject } from './json.js';
import { oneLine } from './state.js';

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
 * The mood in an answer: { ok: true, mood: { mood, intensity, about, cause } } or { ok: false, error } (in fixed
 * words: an answer's own words never go into the error).
 * @param {string} text
 */
export function readMood(text) {
  const parsed = parseJsonObject(text);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const v = parsed.value;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'The answer is not a JSON object.' };
  const said = word(v.mood);
  const mood = MOODS.includes(said) ? said : NEAREST[said] || null;
  if (!mood) return { ok: false, error: 'The mood is not one of the list.' };
  const cause = oneLine(typeof v.cause === 'string' ? v.cause : '', 120);
  if (mood === EXAMPLE.mood && word(cause) === EXAMPLE.cause) return { ok: false, error: 'The answer copied the example.' };
  const aboutSaid = word(v.about);
  const about = MOOD_ABOUT.includes(aboutSaid) ? aboutSaid : ABOUT_NEAREST[aboutSaid] || 'nothing in particular';
  const n = Math.round(Number(v.intensity));
  const intensity = mood === 'fine' ? 1 : Number.isFinite(n) ? Math.min(10, Math.max(1, n)) : 5;
  return { ok: true, mood: { mood, intensity, about, cause } };
}
