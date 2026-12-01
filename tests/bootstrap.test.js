import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOTSTRAP_KEYS, BOOTSTRAP_QUESTION, buildBootstrapQuestion, buildCorrection, promptKind } from '../src/core/prompts.js';
import { buildSceneQuestion } from '../src/core/sceneQuestion.js';
import { readBootstrap, readAnswer, parseHours, startingValues } from '../src/core/bootstrap.js';
import { parseJsonObject } from '../src/core/json.js';
import { bootstrapRecord } from '../src/core/tracker.js';
import { BOOTSTRAP_JSON } from './support/fake-kindroid.js';

const AT = new Date('2026-11-29T00:00:00Z');
const startOf = (facts, need, profile) => startingValues(facts, AT, profile).answers[need].start;

test('Template 1 JSON v2 matches the audited 3,744-character specification and prunes desire and allergy cleanly', () => {
  const with5CharName = buildBootstrapQuestion({ name: 'Elena', keys: BOOTSTRAP_KEYS, allergies: true });
  assert.equal(with5CharName.length, 3744);
  assert.match(with5CharName, /^\[DIRECTIVE — OUT OF CHARACTER\./);
  assert.match(with5CharName, /\[END DIRECTIVE\] Your whole reply is one line of minified JSON in English: it starts with \{ and ends with \}\.$/);

  const noDesireNoAllergy = buildBootstrapQuestion({ name: 'Theo', keys: BOOTSTRAP_KEYS.filter((k) => k !== 'desire'), allergies: false });
  assert.doesNotMatch(noDesireNoAllergy, /"desire"/i);
  assert.doesNotMatch(noDesireNoAllergy, /"allergy"/i);
  assert.match(noDesireNoAllergy, /"health": "healthy"\|"cold"\|"flu"\|"stomach"\|"headache"/);

  const again = buildBootstrapQuestion({ name: 'Bianca', keys: ['desire'], allergies: true, again: true });
  assert.match(again, /Some keys of your earlier JSON answer were missing or invalid/);
  assert.match(again, /"desire": "none"\|"low"\|"moderate"\|"high"/);
  assert.doesNotMatch(again, /"full_meal"|"drink"/);

  assert.equal(promptKind(BOOTSTRAP_QUESTION), 'bootstrap');
  assert.equal(promptKind(again), 'again');
  assert.equal(promptKind(buildCorrection(BOOTSTRAP_QUESTION)), 'bootstrap');
  assert.equal(promptKind(buildSceneQuestion('Bianca')), 'mood');
  assert.match(buildCorrection(BOOTSTRAP_QUESTION), /not the JSON asked for/);
});

test('json.js strips leading ~ before numeric literals without touching strings', () => {
  const parsed = parseJsonObject('{"bathroom_h": ~2, "neg1": -~1, "neg2": ~-2, "negHalf": -~ 0.5, "food": {"name": "soup ~hot", "h": ~ 0.5, "portion": "light", "profile": "balanced"}}');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.bathroom_h, 2);
  assert.equal(parsed.value.neg1, -1);
  assert.equal(parsed.value.neg2, -2);
  assert.equal(parsed.value.negHalf, -0.5);
  assert.equal(parsed.value.food.h, 0.5);
  assert.equal(parsed.value.food.name, 'soup ~hot');
});

test('hours are read whether given as bare numbers or human strings', () => {
  const cases = { '3': 3, '0,5': 0.5, '2.5 hours': 2.5, 'about 3 hours ago': 3, '2-3': 2.5, 'half an hour': 0.5, '30 min': 0.5, 'just now': 0, '1/2': 0.5, 'two hours': 2, 'never': null, '': null, '___': null, '999': null };
  for (const [text, hours] of Object.entries(cases)) assert.equal(parseHours(text), hours, text);
  assert.equal(parseHours(1.25), 1.25);
});

test('independent JSON key parsing, synonym normalization, and example-copy rejection', () => {
  const wrapped = `*She glances up.* \`\`\`json\n{"drink":{"name":"decaf coffee","h":"30 min","amount":"a mug","type":"coffee","alcohol":"none"},"hygiene":{"shower_h":~4,"since":"mud"},"desire":"medium","fun":"engaged","mental":"sharp","health":"allergy"}\n\`\`\``;
  const facts = readAnswer(wrapped, { allergies: false });
  assert.deepEqual(facts.drink, { name: 'decaf coffee', h: 0.5, amount: 'glass', type: 'regular', alcohol: 'none' });
  assert.deepEqual(facts.hygiene, { shower_h: 4, since: 'dirty' });
  assert.equal(facts.desire, 'moderate');
  assert.equal(facts.fun, 'engaged');
  assert.equal(facts.mental, 'fresh');
  assert.equal(facts.health, 'healthy', 'allergy pruned to healthy when profile has no allergies');

  const copied = readBootstrap('{"food":{"name":"pear slices","h":1,"portion":"snack","profile":"balanced"},"drink":{"name":"barley tea","h":1.5,"amount":"glass","type":"regular","alcohol":"none"}}');
  assert.deepEqual(copied, { ok: false, error: 'The answer copied the example.' });
});

test('starting values across all 10 needs and initial health', () => {
  assert.equal(startOf({ full_meal: { h: 3, portion: 'normal' }, food: { name: 'rice', h: 3, portion: 'normal', profile: 'balanced' } }, 'hunger'), 60);
  assert.equal(startOf({ drink: { name: 'water', h: 0.5, amount: 'glass', type: 'regular', alcohol: 'none' } }, 'thirst'), 67);
  assert.equal(startOf({ drink: { name: 'iced coffee', h: 1, amount: 'glass', type: 'caffeinated', alcohol: 'none' } }, 'thirst'), 57);
  assert.equal(startOf({ sleep: { state: 'awake', slept_h: 6, ended_h: 4, quality: 'okay', naps_h: 1 } }, 'energy'), 75);
  assert.equal(startOf({ sleep: { state: 'main_sleep', slept_h: 5, ended_h: 0, quality: 'great', naps_h: 0 } }, 'energy'), 78);

  const night = { sleep: { state: 'awake', slept_h: 8, ended_h: 2, quality: 'okay', naps_h: 0 } };
  assert.equal(startOf({ ...night, bathroom_h: 10, drink: { name: 'water', h: 1, amount: 'glass', type: 'regular', alcohol: 'none' } }, 'bladder'), 37);
  assert.equal(startOf({ ...night, hygiene: { shower_h: 26, since: 'ordinary' } }, 'hygiene'), 34);
  assert.equal(startOf({ hygiene: { shower_h: 0, since: 'sweaty' } }, 'hygiene'), 80);
  assert.equal(startOf({ hygiene: { shower_h: 0, since: 'dirty' } }, 'hygiene'), 78);

  assert.equal(startOf({ social: { state: 'alone', h: 5, mode: 'none', tone: 'none' } }, 'social', { personality: 'introvert' }), 53);
  assert.equal(startOf({ social: { state: 'alone', h: 5, mode: 'none', tone: 'none' } }, 'social', { personality: 'extrovert' }), 39);
  assert.equal(startOf({ social: { state: 'interacting', h: 1, mode: 'in_person', tone: 'warm' } }, 'social', { personality: 'neutral' }), 79);
  assert.equal(startOf({ social: { state: 'interacting', h: 1, mode: 'group', tone: 'casual' } }, 'solitude', { personality: 'introvert' }), 66);

  assert.equal(startOf({ fun: 'engaged' }, 'fun'), 85);
  assert.equal(startOf({ fun: 'bored' }, 'fun'), 16);
  assert.equal(startOf({ mental: 'fresh' }, 'mental'), 85);
  assert.equal(startOf({ mental: 'drained' }, 'mental'), 16);
  for (const [level, value] of Object.entries({ none: 100, low: 65, moderate: 40, high: 25 })) {
    assert.equal(startOf({ desire: level }, 'desire'), value);
  }
  assert.deepEqual(startingValues({ health: 'cold' }, AT).health, { condition: 'cold', day: 1, days: 4, stage: 'peak' });
  assert.equal(startingValues({ health: 'healthy' }, AT).health, null);
});

test('bootstrapRecord builds all 10 needs, marks missing keys retrying, and shifts retried hours back to first ask', () => {
  const facts = readAnswer(BOOTSTRAP_JSON);
  assert.equal(Object.keys(facts).length, 11);
  const record = bootstrapRecord({ facts: { ...facts, desire: undefined }, at: AT, waiting: ['desire'] });
  assert.deepEqual(record.answers.map((a) => [a.need, a.start, a.retrying, a.asked]), [
    ['hunger', 60, false, true],
    ['thirst', 57, false, true],
    ['energy', 70, false, true],
    ['bladder', 67, false, true],
    ['hygiene', 31, false, true],
    ['fun', 62, false, true],
    ['social', 61, false, true],
    ['solitude', 72, false, true],
    ['mental', 85, false, true],
    ['desire', null, true, true],
  ]);
  assert.equal(record.body.caffeineAt, '2026-11-28T23:00:00.000Z');
  assert.deepEqual(record.recent.find((r) => r.need === 'hunger'), { need: 'hunger', at: '2026-11-28T21:00:00.000Z', what: 'Pasta with chicken · normal', where: 'before tracking', delta: 60 });

  const shifted = readAnswer('{"bathroom_h": 1}', { keys: ['bathroom_h'], shiftH: 0.25 });
  assert.equal(shifted.bathroom_h, 0.75);
});

test('the first-activation question is the one in the spec (section 5.4), word for word', async () => {
  const { readFileSync } = await import('node:fs');
  const { BOOTSTRAP_QUESTION } = await import('../src/core/prompts.js');
  const spec = readFileSync(new URL('../docs/especificacao-weak.md', import.meta.url), 'utf8');
  const block = spec.split('### 5.4 Template combinado')[1].split('```')[1].trim();
  assert.equal(BOOTSTRAP_QUESTION, block);
});
