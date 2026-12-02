// Template 2, the periodic scene read (Phase 4a; events added in Phase 4b): one kin ask when a read is due
// (scene.js). It asks the mood (a mirror: shown to the person, never told back), when the person last wrote
// (relationships.js), the newest message's fingerprint (`last_msg`: hashed at once by the run, its words never kept),
// and, from Phase 4b, the Kin's sleep state and what it did since the last read (`events`, read in events.js), with
// what is already recorded so it is not listed again. Run only: the screen never shows this question.
import { cleanWho } from './prompts.js';

const SCENE_HEAD = `[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in (except "tail", copied as written).
Task: you are {{name}}. Report your own mood right now, as of your last message in the recent chat, where the chat stands, and what you did.
Your mood can be about anything in your life: yourself, your body, someone else, something that happened, or nothing in particular. It does not have to be about the person. Be honest: a quiet or negative mood is a correct answer; never make it more cheerful than it is.
Format: minified JSON only, on one line; no code fence or comment.`;

const SCENE_KEYS = [
  '"mood": exactly one of: fine, happy, content, playful, flirty, affectionate, confident, focused, inspired, energized, relieved, bored, tense, anxious, sad, lonely, irritated, angry, jealous, embarrassed, guilty, scared, uncomfortable, dazed.',
  '"intensity": a whole number from 1 (barely there) to 10 (overwhelming). For "fine", use 1.',
  '"about": exactly one of: myself, my body, the person, someone else, a situation, nothing in particular.',
  '"cause": what it is about, in your own words, at most 10 words.',
  '"last_from_person": hours since the person\'s last message in the chat you can see, a number rounded to 0.5 (0 = just now), or "none" if you see no message from the person.',
  '"last_msg": the newest message in the chat, whoever wrote it: {"by": "person" or "kin" (you), "tail": its last 6 words, copied exactly as written}.',
];

/** Phase 4b: the sleep state and the events (what the Kin did since the last read), with their option words. */
const SCENE_EVENT_KEYS = [
  '"sleep_state": you as of the newest message: "awake", "asleep" or "napping".',
  '"events": a list of what YOU did in the last {{since}} hours: eating, drinking, toilet, washing, sleep, exercise, fun, time with someone, intimacy. Only your own actions, never the person\'s; include what you say happened off-screen. [] if nothing. One item per action, h = hours ago it ended (a bare number in 0.25 steps; 0 = now or still going). Items, with exact option words:',
  '{"kind":"meal","h":<h>,"name":"<max 4 words>","portion":"snack"|"light"|"normal"|"heavy","profile":"sugary"|"balanced"|"rich"}',
  '{"kind":"drink","h":<h>,"name":"<max 4 words>","amount":"sip"|"glass"|"bottle"|"large","type":"regular"|"caffeinated"|"alcoholic","alcohol":"none"|"light"|"medium"|"strong"}',
  '{"kind":"bathroom","h":<h>} (used the toilet)',
  '{"kind":"hygiene","h":<h>,"action":"shower"|"freshen_up"|"wash_hands"|"sweaty"|"dirty"} (a bath is "shower"; a quick shower or wash-up is "freshen_up"; "sweaty"/"dirty" = got sweaty/dirty)',
  '{"kind":"sleep"|"nap","h":<h>,"slept_h":<hours slept>} (h = hours since you woke; 0 if still asleep)',
  '{"kind":"exercise","h":<h>,"intensity":"light"|"moderate"|"intense","focus":"cardio"|"general"|"strength","duration":"short"|"medium"|"long"}',
  '{"kind":"fun","h":<h>,"engagement":"loved"|"mild"|"boring","duration":"short"|"medium"|"long"}',
  '{"kind":"social","h":<h>,"mode":"text"|"call"|"in_person"|"group","tone":"warm"|"casual"|"tense","duration":"short"|"medium"|"long"} (the person included; 3+ people = "group")',
  '{"kind":"intimacy","h":<h>,"with":"partner"|"solo"}',
  'Definitions: portion: snack = a few bites/fruit, light = small meal, normal = regular meal, heavy = large meal/seconds. profile: sugary = sweets/pastry, balanced = protein/veg/grains/fruit, rich = fried/fatty/creamy/fast food. amount: sip = a few sips, glass = 250ml, bottle = 500ml, large = 1L+. type: regular = water/juice/milk/herbal; caffeinated = coffee/tea/cola/energy drink; alcohol: light = beer/cider, medium = wine, strong = spirits/cocktails ("none" unless alcoholic). duration: short = under 30 min, medium = 30-90 min, long = over 90 min.',
  'Optional event key "status": "done"|"ongoing"|"going_to"|"started"|"cancelled" (omit or "done" when finished; "ongoing" if still eating/doing it; "going_to" or "started" for an intention or just started; "cancelled" if an earlier plan was dropped).',
  'Already recorded, do not list again unless it happened again (kind name, hours ago): {{recorded}}',
];

const SCENE_TAIL = `Pending from earlier: {{pending}}.
The example shows the format only; never copy its values.
Example: {"mood":"focused","intensity":4,"about":"a situation","cause":"finishing a painting before the deadline","events":[]}
[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.`;

/** Template 2 v2, the scene read. {{name}} is the Kin's name, {{since}} the hours asked about, {{recorded}} the watermark, {{pending}} pending intents. */
export const SCENE_QUESTION = [SCENE_HEAD, ...SCENE_KEYS, ...SCENE_EVENT_KEYS, SCENE_TAIL].join('\n');

/** What fills {{recorded}} / {{pending}} when nothing is recorded. */
export const NOTHING_RECORDED = 'none';

/**
 * Template 2 for a Kin: its name on one line, at most 60 characters ("$&" in a name is not a replacement pattern),
 * the hours asked about (`since`, events.js), what is already recorded (`recorded`, events.js watermark), and
 * `pending` intents from earlier reads.
 * @param {string} name @param {{ since?: number, recorded?: string, pending?: string }} [context]
 */
export function buildSceneQuestion(name, { since = 2, recorded = NOTHING_RECORDED, pending = NOTHING_RECORDED } = {}) {
  const who = cleanWho(name);
  const hours = String(Math.round(Math.max(0.25, Number(since) || 2) * 4) / 4);
  return SCENE_QUESTION
    .replace(/\{\{name\}\}/g, () => who)
    .replace(/\{\{since\}\}/g, () => hours)
    .replace(/\{\{recorded\}\}/g, () => recorded || NOTHING_RECORDED)
    .replace(/\{\{pending\}\}/g, () => pending || NOTHING_RECORDED);
}
