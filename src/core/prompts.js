// What KinState asks the Kin (spec, sections 5 and 10). English, whatever language the chat is in. The run (to come)
// sends them with `kin ask`; the screen shows the first-activation question so the person can see what was asked.

/** The one question of the first activation: one line per need (Fun is not asked: it starts at 70). */
export const BOOTSTRAP_QUESTION = `Reply with only these lines, no other text.
Answer about yourself at this moment in the story. Fill in one line per item. Choose one option in each list. Give times in hours ago: 0 means just now, and 0.5 means half an hour ago. Estimates are fine.

Last food eaten: ___ | Hours ago: ___ | Portion: snack / light / normal / heavy
Last drink: ___ | Hours ago: ___ | Amount consumed: sip / glass / bottle / large | Type: regular / caffeinated / alcoholic
Main sleep: ___ h | Main sleep ended: ___ h ago / still sleeping | Sleep quality: poor / okay / great | Naps since: ___ h total
Last bathroom: ___ hours ago
Last shower: ___ hours ago | Since then: mostly resting / ordinary activity / got sweaty
Last social interaction with someone other than the user: ___ hours ago | Time spent: short / medium / long
Current sexual desire: none / low / moderate / high

Food and drink: include snacks and small drinks. If you're eating or drinking now, count only what you've consumed so far.
Portion: snack = a few bites or a piece of fruit, light = a small meal, normal = a regular meal for you, heavy = a large meal or full seconds.
Amount consumed: sip = a few sips, glass = about a glass or small cup, bottle = about 500 ml, large = about 1 liter or more. Pick the closest amount.
Type: regular = water, juice, milk, or decaf. Caffeinated includes coffee, caffeinated tea, cola, and energy drinks. Alcoholic includes beer, wine, and spirits.
Main sleep = your most recent main sleep, even if it was during the day. If you are still in it, give the hours slept so far.
Sleep quality: poor = restless or often interrupted, okay = usual for you, great = especially restful.
Shower: choose got sweaty if you got sweaty at any point since your last shower.
Social: give hours since the interaction ended, or 0 if it is ongoing. Count time spent so far. Short = under 30 min, medium = 30 min to under 2 h, long = 2 h or more.
Sexual desire: none = absent, low = faint and in the background, moderate = clearly noticeable and easy to set aside, high = strong and keeps drawing your attention.`;

/** The mood reading (a mirror: shown to the person, never told back to the Kin). {{name}} is the Kin's name. */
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
