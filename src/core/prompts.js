// What KinState asks the Kin (spec, sections 5 and 10), in English whatever language the chat is in. The run sends
// them with `kin ask` (the question never shows in the chat); the screen shows the first-activation question so the
// person can see what was asked. Only text here: reading the answers is in bootstrap.js and mood.js.

/** kin ask accepts at most 8,000 characters (Workshop guide). Every question here is far below that. */
export const KIN_ASK_LIMIT = 8000;

// ------------------------------------------------------------ the first activation

const HEAD = 'Reply with only these lines, no other text.';
const HOW = 'Answer about yourself at this moment in the story. Fill in one line per item. Choose one option in each list. Give times in hours ago: 0 means just now, and 0.5 means half an hour ago. Estimates are fine.';
const AGAIN = 'Some lines of your earlier answer could not be read, so only these lines are asked again.';

/** The lines, in the order asked (spec, section 5.4). Fun has none: it starts at 70. */
const LINES = [
  { need: 'hunger', text: 'Last food eaten: ___ | Hours ago: ___ | Portion: snack / light / normal / heavy' },
  { need: 'thirst', text: 'Last drink: ___ | Hours ago: ___ | Amount consumed: sip / glass / bottle / large | Type: regular / caffeinated / alcoholic' },
  { need: 'energy', text: 'Main sleep: ___ h | Main sleep ended: ___ h ago / still sleeping | Sleep quality: poor / okay / great | Naps since: ___ h total' },
  { need: 'bladder', text: 'Last bathroom: ___ hours ago' },
  { need: 'hygiene', text: 'Last shower: ___ hours ago | Since then: mostly resting / ordinary activity / got sweaty' },
  { need: 'social', text: 'Last social interaction with someone other than the user: ___ hours ago | Time spent: short / medium / long' },
  { need: 'desire', text: 'Current sexual desire: none / low / moderate / high' },
];

/** The explanations under the lines, each sent only with the lines it explains. */
const NOTES = [
  { needs: ['hunger', 'thirst'], text: 'Food and drink: include snacks and small drinks. If you\'re eating or drinking now, count only what you\'ve consumed so far.' },
  { needs: ['hunger'], text: 'Portion: snack = a few bites or a piece of fruit, light = a small meal, normal = a regular meal for you, heavy = a large meal or full seconds.' },
  { needs: ['thirst'], text: 'Amount consumed: sip = a few sips, glass = about a glass or small cup, bottle = about 500 ml, large = about 1 liter or more. Pick the closest amount.' },
  { needs: ['thirst'], text: 'Type: regular = water, juice, milk, or decaf. Caffeinated includes coffee, caffeinated tea, cola, and energy drinks. Alcoholic includes beer, wine, and spirits.' },
  { needs: ['energy'], text: 'Main sleep = your most recent main sleep, even if it was during the day. If you are still in it, give the hours slept so far.' },
  { needs: ['energy'], text: 'Sleep quality: poor = restless or often interrupted, okay = usual for you, great = especially restful.' },
  { needs: ['hygiene'], text: 'Shower: choose got sweaty if you got sweaty at any point since your last shower.' },
  { needs: ['social'], text: 'Social: give hours since the interaction ended, or 0 if it is ongoing. Count time spent so far. Short = under 30 min, medium = 30 min to under 2 h, long = 2 h or more.' },
  { needs: ['desire'], text: 'Sexual desire: none = absent, low = faint and in the background, moderate = clearly noticeable and easy to set aside, high = strong and keeps drawing your attention.' },
];

/** The needs the first activation asks about, in order. */
export const ASKED_NEEDS = LINES.map((l) => l.need);

/**
 * The question for these needs: all of them on the first ask (without Desire when the libido is none), or only the
 * lines that could not be read (`again`). Each version stands on its own: the Kin need not remember the first ask.
 * @param {{ needs?: string[], again?: boolean }} [options]
 */
export function buildBootstrapQuestion({ needs = ASKED_NEEDS, again = false } = {}) {
  const lines = LINES.filter((l) => needs.includes(l.need)).map((l) => l.text);
  const notes = NOTES.filter((n) => n.needs.some((id) => needs.includes(id))).map((n) => n.text);
  return [again ? `${HEAD}\n${AGAIN}\n${HOW}` : `${HEAD}\n${HOW}`, lines.join('\n'), notes.join('\n')].filter(Boolean).join('\n\n');
}

/** The whole question, as the screen shows it under "See the question". */
export const BOOTSTRAP_QUESTION = buildBootstrapQuestion();

// ------------------------------------------------------------ the mood (a mirror: shown to the person, never told back)

/** The mood reading. {{name}} is the Kin's name. */
export const MOOD_QUESTION = `[DIRECTIVE — OUT OF CHARACTER. This is not a roleplay message and the person never sees it. Do not answer as {{name}} speaking: no *actions*, no dialogue, no narration.]
English only: every key and value in English, whatever language the chat is in.
Task: you are {{name}}. Report your own mood right now, as of your last message in the recent chat.
Your mood can be about anything in your life: yourself, your body, someone else, something that happened, or nothing in particular. It does not have to be about the person. Be honest: a quiet or negative mood is a correct answer; never make it more cheerful than it is.
Format: minified JSON only, on one line; no code fence or comment.
"mood": exactly one of: fine, happy, content, playful, flirty, affectionate, confident, focused, inspired, energized, relieved, bored, tense, anxious, sad, lonely, irritated, angry, jealous, embarrassed, guilty, scared, uncomfortable, dazed.
"intensity": a whole number from 1 (barely there) to 10 (overwhelming). For "fine", use 1.
"about": exactly one of: myself, my body, the person, someone else, a situation, nothing in particular.
"cause": what it is about, in your own words, at most 10 words.
The example shows the format only; never copy its values.
Example: {"mood":"focused","intensity":4,"about":"a situation","cause":"finishing a painting before the deadline"}
[END DIRECTIVE] Your whole reply is one line of minified JSON in English: it starts with { and ends with }.`;

/** The Kin's name for a question: one line, at most 60 characters ("$&" in a name is not a replacement pattern). */
export function buildMoodQuestion(name) {
  const who = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'the character';
  return MOOD_QUESTION.replace(/\{\{name\}\}/g, () => who);
}

// ------------------------------------------------------------ asked once more, in the same run

const LINES_CORRECTION = '[DIRECTIVE — OUT OF CHARACTER] Your previous reply could not be used: it was roleplay or narration, not the lines asked for. Do not continue the roleplay. Reply with the lines below only, filled in.';
const JSON_CORRECTION = '[DIRECTIVE — OUT OF CHARACTER] Your previous reply to this directive could not be used: it was roleplay, narration or not the JSON asked for. Do not continue the roleplay. Answer the directive below with the JSON line only.';

/** The same question after a short correction, when the first answer could not be read at all (roleplay). */
export function buildCorrection(question) {
  return `${question.startsWith(HEAD) ? LINES_CORRECTION : JSON_CORRECTION}\n${question}`;
}

/**
 * Which question a prompt is: 'bootstrap', 'again' (lines asked again) or 'mood'; a correction keeps the question it
 * repeats. For stand-ins of the Kin (the dev harness and the tests), which answer each question differently.
 */
export function promptKind(prompt) {
  if (prompt.includes(AGAIN)) return 'again';
  if (prompt.includes(HEAD)) return 'bootstrap';
  return 'mood';
}
