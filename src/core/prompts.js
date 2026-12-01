// What KinState asks the Kin, in English whatever language the chat is in. The run sends them with `kin ask`
// (the question never shows in the chat); the screen shows the first-activation question so the person can see what
// was asked. Only text here: reading the answers is in bootstrap.js, mood.js and scene.js.

/** kin ask accepts at most 8,000 characters (Workshop guide). Every question here is far below that. */
export const KIN_ASK_LIMIT = 8000;

// ------------------------------------------------------------ Template 1: First Activation (JSON v2)

const DIRECTIVE_OPEN = '[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]\nEnglish only: every key and value in English, whatever language the chat is in.';
const TASK_INIT = 'Task: you are {{name}} right now, as of the latest chat message. Report your physical and daily state so the tracker can initialize. Estimate realistic values for your routine and time of day when unmentioned (never null or "unknown"). Give all h/*_h fields as bare numbers >= 0 in hours (0 = now, 0.25 = 15 min, 0.5 = 30 min; no units or ~).';
const AGAIN_MARKER = 'Some keys of your earlier JSON answer were missing or invalid: reply with ONLY the keys listed below.';
const FORMAT_HEAD = 'Format: minified JSON only, on one line; no code fence or extra text. Use exact option words:';

const KEY_SPECS = [
  {
    key: 'full_meal',
    line: '- "full_meal": {"h": <hours since last light/normal/heavy meal>, "portion": "light"|"normal"|"heavy"}',
    example: '"full_meal":{"h":4,"portion":"normal"}',
  },
  {
    key: 'food',
    line: '- "food": {"name": "<last thing eaten, max 4 words>", "h": <hours ago>, "portion": "snack"|"light"|"normal"|"heavy", "profile": "sugary"|"balanced"|"rich"} (already eaten only; if no snack since full_meal, put that meal here with the same h and portion)',
    example: '"food":{"name":"pear slices","h":1,"portion":"snack","profile":"balanced"}',
  },
  {
    key: 'drink',
    line: '- "drink": {"name": "<last drink, max 4 words>", "h": <hours ago>, "amount": "sip"|"glass"|"bottle"|"large", "type": "regular"|"caffeinated"|"alcoholic", "alcohol": "none"|"light"|"medium"|"strong"} (already consumed; if caffeinated+alcoholic, use "alcoholic"; alcohol is "none" unless alcoholic: light=beer/cider, medium=wine, strong=spirits/cocktails)',
    example: '"drink":{"name":"barley tea","h":1.5,"amount":"glass","type":"regular","alcohol":"none"}',
  },
  {
    key: 'sleep',
    line: '- "sleep": {"state": "awake"|"main_sleep"|"napping", "slept_h": <hours of last main sleep, or hours slept so far if main_sleep>, "ended_h": <hours since main sleep ended, or 0 if main_sleep>, "quality": "poor"|"okay"|"great", "naps_h": <nap hours since main sleep ended, including current nap>}',
    example: '"sleep":{"state":"awake","slept_h":7.5,"ended_h":6,"quality":"okay","naps_h":0}',
  },
  {
    key: 'bathroom_h',
    line: '- "bathroom_h": <hours since last toilet use>',
    example: '"bathroom_h":2',
  },
  {
    key: 'hygiene',
    line: '- "hygiene": {"shower_h": <hours since last shower/bath>, "since": "resting"|"ordinary"|"sweaty"|"dirty"} (worst since that shower: dirty > sweaty > ordinary > resting)',
    example: '"hygiene":{"shower_h":6.5,"since":"ordinary"}',
  },
  {
    key: 'social',
    line: '- "social": {"state": "alone"|"interacting", "h": <hours since last interaction ended if alone, OR hours into current waking interaction>, "mode": "none"|"text"|"call"|"in_person"|"group", "tone": "none"|"warm"|"casual"|"tense"} (include the person; 3+ people = "group"; if "alone", mode and tone are "none")',
    example: '"social":{"state":"interacting","h":0.25,"mode":"in_person","tone":"casual"}',
  },
  {
    key: 'fun',
    line: '- "fun": "engaged"|"okay"|"restless"|"bored" (enjoyment/stimulation now, engaged down to bored)',
    example: '"fun":"okay"',
  },
  {
    key: 'mental',
    line: '- "mental": "fresh"|"okay"|"foggy"|"drained" (cognitive focus/stamina now, not mood or sleepiness)',
    example: '"mental":"fresh"',
  },
  {
    key: 'desire',
    line: '- "desire": "none"|"low"|"moderate"|"high" (sexual desire now)',
    example: '"desire":"low"',
  },
  {
    key: 'health',
    line: (allergies) => `- "health": "healthy"|"cold"|"flu"|"stomach"|"headache"${allergies ? '|"allergy"' : ''} (illness/symptom only, not hunger or period cramps)`,
    example: '"health":"healthy"',
  },
];

const DEFINITIONS = [
  { keys: ['full_meal', 'food'], text: '- portion: snack = a few bites/fruit, light = small meal, normal = regular meal, heavy = large meal/seconds.' },
  { keys: ['food'], text: '- profile: sugary = sweets/pastry/candy, balanced = protein/veg/grains/fruit, rich = fried/fatty/creamy/fast food.' },
  { keys: ['drink'], text: '- amount: sip = a few sips, glass = 250ml cup/glass, bottle = 500ml, large = 1L+.' },
  { keys: ['drink'], text: '- type: regular = water/juice/milk/decaf/herbal; caffeinated = coffee/tea/matcha/cola/energy drink.' },
  { keys: ['hygiene'], text: '- since: dirty = mud/grime/mess/blood; sweaty = workout/heat/exertion/intimacy.' },
];

const DIRECTIVE_CLOSE = '[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.';

/** Top-level JSON keys of Template 1, in order. */
export const BOOTSTRAP_KEYS = KEY_SPECS.map((s) => s.key);

/** Top-level JSON keys asked in Template 1 for a profile (omits "desire" when libido is "none"). */
export const askedKeys = (profile) => BOOTSTRAP_KEYS.filter((k) => k !== 'desire' || !profile || profile.libido !== 'none');

function cleanWho(name) {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'the character';
}

/**
 * Builds Template 1 (JSON v2) for `keys`, pruning `"desire"` when omitted from `keys` (`libido === 'none'`) and
 * `"allergy"` when `allergies` is false. With `again: true`, asks ONLY for the missing/invalid JSON keys.
 * @param {{ name?: string, keys?: string[], allergies?: boolean, again?: boolean }} [options]
 */
export function buildBootstrapQuestion({ name = 'the character', keys = BOOTSTRAP_KEYS, allergies = true, again = false } = {}) {
  const who = cleanWho(name);
  const picked = KEY_SPECS.filter((s) => keys.includes(s.key));
  const specLines = picked.map((s) => (typeof s.line === 'function' ? s.line(allergies) : s.line));
  const defs = DEFINITIONS.filter((d) => d.keys.some((k) => keys.includes(k))).map((d) => d.text);
  const ex = `{${picked.map((s) => s.example).join(',')}}`;
  const head = again ? `${DIRECTIVE_OPEN}\n${AGAIN_MARKER}\n${TASK_INIT}` : `${DIRECTIVE_OPEN}\n${TASK_INIT}`;
  const defsBlock = defs.length ? `Definitions:\n${defs.join('\n')}\n` : '';
  const tail = `${defsBlock}The example shows format only; never copy its values.\nExample: ${ex}\n${DIRECTIVE_CLOSE}`;
  const full = `${head}\n\n${FORMAT_HEAD}\n${specLines.join('\n')}\n\n${tail}`;
  return full.replace(/\{\{name\}\}/g, () => who);
}

/** The whole question with all options, as the screen shows it under "See the question". */
export const BOOTSTRAP_QUESTION = buildBootstrapQuestion();

// ------------------------------------------------------------ Template 2: the periodic scene read (Phase 4a)
// One kin ask, when a read is due (scene.js): the mood (a mirror: shown to the person, never told back), when the
// person last wrote (relationships.js), and the newest message's fingerprint (`last_msg`: hashed at once by the run,
// its words never kept). Built from parts so Phase 4b can add its `events` key at the marked place.

const SCENE_HEAD = `[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in (except "tail", copied as written).
Task: you are {{name}}. Report your own mood right now, as of your last message in the recent chat, and where the chat stands.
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

/** Phase 4b: the "events" key (what happened since the last read) goes here, with its lines. Empty in 4a. */
const SCENE_EVENT_KEYS = [];

const SCENE_TAIL = `The example shows the format only; never copy its values.
Example: {"mood":"focused","intensity":4,"about":"a situation","cause":"finishing a painting before the deadline"}
[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.`;

/** Template 2 v1, the scene read. {{name}} is the Kin's name. */
export const SCENE_QUESTION = [SCENE_HEAD, ...SCENE_KEYS, ...SCENE_EVENT_KEYS, SCENE_TAIL].join('\n');

/** Template 2 for a Kin: its name on one line, at most 60 characters ("$&" in a name is not a replacement pattern). */
export function buildSceneQuestion(name) {
  const who = cleanWho(name);
  return SCENE_QUESTION.replace(/\{\{name\}\}/g, () => who);
}

// ------------------------------------------------------------ asked once more, in the same run

const JSON_CORRECTION = '[DIRECTIVE — OUT OF CHARACTER] Your previous reply to this directive could not be used: it was roleplay, narration or not the JSON asked for. Do not continue the roleplay. Answer the directive below with the JSON line only.';

/** The same question after a short correction, when the first answer could not be read at all (roleplay). */
export function buildCorrection(question) {
  return `${JSON_CORRECTION}\n${question}`;
}

/**
 * Which question a prompt is: 'bootstrap', 'again' (missing keys asked again) or 'mood' (Template 2, the scene read);
 * a correction keeps the question it repeats. For stand-ins of the Kin (the dev harness and the tests).
 */
export function promptKind(prompt) {
  if (prompt.includes(AGAIN_MARKER)) return 'again';
  if (prompt.includes('so the tracker can initialize')) return 'bootstrap';
  return 'mood';
}
