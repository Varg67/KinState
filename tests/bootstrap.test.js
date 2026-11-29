import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOTSTRAP_QUESTION, buildBootstrapQuestion, buildCorrection, promptKind, buildMoodQuestion } from '../src/core/prompts.js';
import { readAnswer, parseHours, startingValues } from '../src/core/bootstrap.js';
import { bootstrapRecord } from '../src/core/tracker.js';
import { LINES } from './support/fake-kindroid.js';

const ALL = ['hunger', 'thirst', 'energy', 'bladder', 'hygiene', 'social', 'desire'];
const AT = new Date('2026-11-29T00:00:00Z');
const startOf = (facts, need) => startingValues(facts, AT).answers[need].start;

test('the question is the one in the spec (section 5.4), word for word', () => {
  const spec = readFileSync(new URL('../docs/especificacao-weak.md', import.meta.url), 'utf8');
  const block = spec.split('### 5.4 Template combinado')[1].split('```')[1].trim();
  assert.equal(BOOTSTRAP_QUESTION, block);
});

test('without libido, Desire is not asked; asked again, only the lines that could not be read', () => {
  const q = buildBootstrapQuestion({ needs: ALL.filter((id) => id !== 'desire') });
  assert.doesNotMatch(q, /sexual desire/i);
  const again = buildBootstrapQuestion({ needs: ['desire'], again: true });
  assert.match(again, /^Reply with only these lines, no other text\.\nSome lines of your earlier answer could not be read/);
  assert.match(again, /Current sexual desire: none \/ low \/ moderate \/ high/);
  assert.doesNotMatch(again, /Last food|Portion/);
  assert.equal(promptKind(BOOTSTRAP_QUESTION), 'bootstrap');
  assert.equal(promptKind(again), 'again');
  assert.equal(promptKind(buildCorrection(BOOTSTRAP_QUESTION)), 'bootstrap');
  assert.equal(promptKind(buildMoodQuestion('Bianca')), 'mood');
  assert.match(buildCorrection(BOOTSTRAP_QUESTION), /not the lines asked for/);
  assert.match(buildCorrection(buildMoodQuestion('Bianca')), /not the JSON asked for/);
});

test('hours are read the way people write them', () => {
  const cases = { '3': 3, '0,5': 0.5, '2.5 hours': 2.5, 'about 3 hours ago': 3, '2-3': 2.5, 'half an hour': 0.5, '30 min': 0.5, 'just now': 0, '1/2': 0.5, 'two hours': 2, 'never': null, '': null, '___': null, '999': null };
  for (const [text, hours] of Object.entries(cases)) assert.equal(parseHours(text), hours, text);
});

test('the lines are found by their labels, with roleplay, markdown or bullets around them', () => {
  const text = `*She looks up from her phone.*\n- **Last food eaten:** a croissant | Hours ago: 0,5 | Portion: small\n2. Last drink: a beer | Hours ago: 2 | Amount consumed: bottle | Type: beer\nThat's all!`;
  const facts = readAnswer(text, { needs: ALL });
  assert.deepEqual(facts.hunger, { food: 'a croissant', hoursAgo: 0.5, portion: 'light' });
  assert.deepEqual(facts.thirst, { drink: 'a beer', hoursAgo: 2, amount: 'bottle', type: 'alcoholic' });
  assert.equal(Object.keys(facts).length, 2);
});

test('synonyms become options; the list echoed back, or nothing filled in, cannot be read', () => {
  const read = (line, need) => readAnswer(line, { needs: [need] })[need];
  assert.equal(read('Last drink: decaf coffee | Hours ago: 1 | Amount consumed: a mug | Type: coffee', 'thirst').type, 'regular');
  assert.equal(read('Last drink: green tea | Hours ago: 1 | Amount consumed: cup', 'thirst').type, 'caffeinated');
  assert.equal(read('Last drink: water | Hours ago: 1 | Amount consumed: about 1 liter', 'thirst').amount, 'large');
  assert.equal(read('Last food eaten: soup | Hours ago: 2 | Portion: snack / light / normal / heavy', 'hunger'), undefined);
  assert.equal(read('Last food eaten: ___ | Hours ago: ___ | Portion: normal', 'hunger'), undefined);
  assert.deepEqual(read('Main sleep: 5 h | Main sleep ended: still sleeping | Sleep quality: restless', 'energy'), { slept: 5, endedAgo: 0, still: true, quality: 'poor', naps: 0 });
  assert.equal(read('Last social interaction with someone other than the user: 2 hours ago | Time spent: 1 hour', 'social').spent, 'medium');
  assert.equal(read('Current sexual desire: medium', 'desire').level, 'moderate');
  assert.equal(read('Current sexual desire: depends on the day, honestly', 'desire'), undefined);
});

test('the starting values follow the spec’s examples (section 6)', () => {
  assert.equal(startOf({ hunger: { food: 'rice', hoursAgo: 3, portion: 'normal' } }, 'hunger'), 60); // 30 + 60 − 30
  assert.equal(startOf({ thirst: { drink: 'water', hoursAgo: 0.5, amount: 'glass', type: 'regular' } }, 'thirst'), 66); // 65.5
  assert.equal(startOf({ thirst: { drink: 'iced coffee', hoursAgo: 1, amount: 'glass', type: 'caffeinated' } }, 'thirst'), 55);
  assert.equal(startOf({ energy: { slept: 6, endedAgo: 4, still: false, quality: 'okay', naps: 1 } }, 'energy'), 75);
  // Bathroom 10 h ago, slept 8 h and woke 2 h ago, a glass of water 1 h ago: 100 − 2 × 15 − 8 × 4.5 − 10.
  const night = { energy: { slept: 8, endedAgo: 2, still: false, quality: 'okay', naps: 0 } };
  assert.equal(startOf({ ...night, bladder: { hoursAgo: 10 }, thirst: { drink: 'water', hoursAgo: 1, amount: 'glass', type: 'regular' } }, 'bladder'), 24);
  // Shower 26 h ago with an 8 h night in it, ordinary activity: 100 − 18 × 3 − 8 × 1.5.
  assert.equal(startOf({ ...night, hygiene: { hoursAgo: 26, since: 'ordinary' } }, 'hygiene'), 34);
  assert.equal(startOf({ hygiene: { hoursAgo: 0, since: 'sweaty' } }, 'hygiene'), 80);
  assert.equal(startOf({ social: { hoursAgo: 5, spent: 'long' } }, 'social'), 60);
  for (const [level, value] of Object.entries({ none: 100, low: 65, moderate: 40, high: 25 })) assert.equal(startOf({ desire: { level } }, 'desire'), value);
});

test('the record for the screen: answers, the lines asked again, Fun at 70, and refills with their times', () => {
  const facts = readAnswer(LINES, { needs: ALL });
  assert.equal(Object.keys(facts).length, 7);
  const record = bootstrapRecord({ facts: { ...facts, desire: undefined }, at: AT, asked: ALL, waiting: ['desire'] });
  assert.deepEqual(record.answers.map((a) => [a.need, a.start, a.retrying, a.asked]), [
    ['hunger', 60, false, true], ['thirst', 55, false, true], ['energy', 70, false, true], ['bladder', 63, false, true],
    ['hygiene', 31, false, true], ['social', 64, false, true], ['desire', null, true, true], ['fun', 70, false, false],
  ]);
  assert.equal(record.answers[0].answer, 'Pasta with chicken · 3 h ago · normal');
  assert.equal(record.body.caffeineAt, '2026-11-28T23:00:00.000Z');
  assert.deepEqual(record.recent.find((r) => r.need === 'hunger'), { need: 'hunger', at: '2026-11-28T21:00:00.000Z', what: 'Pasta with chicken · normal', where: 'before tracking', delta: 60 });
  const done = bootstrapRecord({ facts: {}, at: AT, asked: ['bladder'], waiting: [] });
  assert.deepEqual(done.answers[0], { need: 'bladder', answer: 'Couldn’t read the answer', start: 70, retrying: false, asked: true });
});

test('a line asked again later counts its hours from the first answer', () => {
  const facts = readAnswer('Last bathroom: 1 hour ago', { needs: ['bladder'], shiftH: 0.25 });
  assert.equal(facts.bladder.hoursAgo, 0.75);
  assert.equal(readAnswer('Last bathroom: 0 hours ago', { needs: ['bladder'], shiftH: 0.25 }).bladder.hoursAgo, 0);
});
