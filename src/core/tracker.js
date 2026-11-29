// One Kin's entry, brought up to now (spec, section 2.2): time passes in the engine since the last run, the daily
// counts start again on a new day, and each need gets what the screen shows (value, rate and why, next band change,
// last refills). Also the first-activation steps: the answers read so far, and the start of tracking. Pure: no Node,
// no kin calls; the run (run/program.js) asks, tells and saves around these.
import { NEED_RULES, simulate, nextChanges, describeRate, isAsleep, bedtimeQuality, cycleOn, needIdsFor } from './engine.js';
import { startingValues, NOT_READ_START } from './bootstrap.js';
import { ASKED_NEEDS } from './prompts.js';
import { dayKey, nextQuarter } from './time.js';
import { normalizeEntry } from './state.js';

/** @import { Entry, Engine, Profile, NeedState, Bootstrap } from './state.js' */

const START_VALUE = 70;
const DESIRE_START = 100; // a Desire that appears later (the libido was none) starts satisfied

/** An engine record that knows nothing yet. @returns {Engine} */
function emptyEngine() {
  return { at: null, values: {}, asleep: false, sleepQuality: null, sleepSince: null, sleepStartEnergy: null, bladderZeroSince: null,
    caffeineAt: null, alcoholAt: null, day: null, bodyNote: null, bladderToldAt: null, cycleNote: null };
}

/**
 * The entry at `now`: the needs moved on by the time passed since the engine last ran. An entry without an engine
 * record (a hand-made file, the harness's scenes) starts from the values it shows, at `now`.
 * @param {Entry} entry
 * @param {{ profile: Profile, tz: string, now: Date }} options
 * @returns {Entry}
 */
export function advance(entry, { profile, tz, now }) {
  const ids = needIdsFor(profile);
  const engine = entry.engine ? { ...entry.engine } : { ...emptyEngine(), at: now.toISOString() };
  const values = {};
  for (const id of ids) {
    const known = engine.values[id] ?? (entry.needs[id] ? entry.needs[id].value : undefined);
    values[id] = known ?? (id === 'desire' ? DESIRE_START : START_VALUE);
  }
  const from = engine.at && Date.parse(engine.at) < now.getTime() ? new Date(engine.at) : now;
  const run = simulate({ values, state: engine, from, to: now, profile, tz, health: entry.health });
  const state = { ...engine, ...run.state };
  const asleep = isAsleep(now, profile, tz);
  const cycle = cycleOn(now, profile, tz);
  if (asleep && state.sleepQuality === null) state.sleepQuality = bedtimeQuality({ values: run.values, health: entry.health, phase: cycle && cycle.phase, profile, caffeineAt: state.caffeineAt, alcoholAt: state.alcoholAt, at: now });

  const today = dayKey(now, tz);
  const newDay = state.day !== today;
  const moment = { asleep, sleepQuality: state.sleepQuality ?? 1, values: run.values, health: entry.health, phase: cycle && cycle.phase, profile };
  const next = nextChanges({ values: run.values, state, now, profile, tz, health: entry.health });
  /** @type {Object<string, NeedState>} */
  const needs = {};
  for (const id of ids) {
    const before = entry.needs[id];
    const events = run.events.filter((e) => e.need === id).reverse();
    needs[id] = {
      value: Math.round(run.values[id]),
      ...describeRate(id, moment),
      next: next[id],
      recent: [...events, ...(before ? before.recent : [])].slice(0, 5),
      told: before ? before.told : null,
      updatesToday: before && !newDay ? before.updatesToday : 0,
      updatesMax: NEED_RULES[id].cap,
    };
  }
  return {
    ...entry,
    phase: 'tracking',
    needs,
    cycle,
    tellsToday: newDay ? 0 : entry.tellsToday,
    nextCheckAt: nextQuarter(now).toISOString(),
    engine: { ...state, at: now.toISOString(), values: run.values, asleep, day: today },
  };
}

// ------------------------------------------------------------ the first activation

/** The needs the first question asks about for this profile: all lines, without Desire when the libido is none. */
export const askedNeeds = (profile) => ASKED_NEEDS.filter((id) => needIdsFor(profile).includes(id));

/**
 * The first activation's record, from the facts read so far: each asked need's answer and starting value, the lines
 * still waiting (`waiting`: asked again; once that is done too, they start at 70), and Fun, not asked.
 * @param {{ facts: Object<string, object>, at: Date, asked: string[], waiting: string[] }} input
 * @returns {Bootstrap}
 */
export function bootstrapRecord({ facts, at, asked, waiting }) {
  const known = startingValues(facts, at);
  const answers = asked.map((need) => {
    const a = known.answers[need];
    if (a) return { need, answer: a.answer, start: a.start, retrying: false, asked: true };
    if (waiting.includes(need)) return { need, answer: '', start: null, retrying: true, asked: true };
    return { need, answer: 'Couldn’t read the answer', start: NOT_READ_START, retrying: false, asked: true };
  });
  answers.push({ need: 'fun', answer: '', start: START_VALUE, retrying: false, asked: false });
  return { at: at.toISOString(), answers, facts, recent: known.recent, body: known.body };
}

/** The lines of the first activation still waiting to be asked again. */
export const waitingLines = (entry) => (entry.bootstrap ? entry.bootstrap.answers.filter((a) => a.retrying).map((a) => a.need) : []);

/**
 * Start tracking (the screen's Start tracking): the answers become the needs, as they were when the Kin answered
 * (time then passes from that moment), with what refilled them before. A line still waiting starts at 70.
 * @param {Entry} entry  in the bootstrap phase
 * @param {{ profile: Profile, tz: string, now: Date }} options
 * @returns {Entry}
 */
export function startTracking(entry, { profile, tz, now }) {
  const b = entry.bootstrap;
  const at = b && b.at && Date.parse(b.at) <= now.getTime() ? b.at : now.toISOString();
  const values = {};
  for (const id of needIdsFor(profile)) {
    const a = b ? b.answers.find((x) => x.need === id) : null;
    values[id] = a && a.start !== null ? a.start : id === 'desire' && !a ? DESIRE_START : START_VALUE;
  }
  const needs = {};
  for (const id of Object.keys(values)) {
    needs[id] = { value: values[id], rate: null, factors: [], next: null, told: null, updatesToday: 0, updatesMax: NEED_RULES[id].cap,
      recent: (b ? b.recent : []).filter((r) => r.need === id).sort((x, y) => Date.parse(y.at || '') - Date.parse(x.at || '')).map(({ need, ...r }) => r).slice(0, 5) };
  }
  const fresh = normalizeEntry({ name: entry.name, phase: 'tracking', lastReadAt: entry.lastReadAt, mood: entry.mood, rev: entry.rev });
  return advance({ ...fresh, needs, engine: { ...emptyEngine(), at, values, ...(b ? b.body : {}) } }, { profile, tz, now });
}
