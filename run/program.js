// What one run of the program does. Kindroid starts it every 15 minutes (schedule trigger) and when the screen asks
// (the action update_status). It never spawns anything and imports nothing from Node: the `kin` functions, the clock
// and the log are given to it, so the same code runs inside Kindroid (main.js + run/kin.js), in the dev harness and in
// the tests.
//
//   new ──(start: the first question)──> bootstrap ──(lines asked again, once)──> bootstrap ──(track)──> tracking
//                                                                                                        │
//          every 15 minutes, and Update status:  needs moved on ─> notes to the Kin ─> mood read  <─────┘
//
// Files (src/core/state.js): settings.json is the screen's, status.json is the run's. The run reads both, changes
// only its Kin's entry, re-reads status.json just before each write, and never writes over a file it could not read.
// What the run ends with (kin end) is a short status in fixed words: never the Kin's mood, body or words.
import { ACTION, OPS, SETTINGS_FILE, STATUS_FILE, APP_VERSION, CHECK_EVERY_MIN } from '../src/core/constants.js';
import { normalizeSettings, normalizeStatus, normalizeEntry, profileOf, oneLine } from '../src/core/state.js';
import { ERROR, errorKind, serviceProblem } from '../src/core/errors.js';
import { KIN_ASK_LIMIT, buildBootstrapQuestion, buildMoodQuestion, buildCorrection } from '../src/core/prompts.js';
import { readAnswer } from '../src/core/bootstrap.js';
import { readMood } from '../src/core/mood.js';
import { bodyNote, cycleNote, toldFact, FINE, BODY_KEY, BODY_TTL_HOURS, CYCLE_KEY, CYCLE_TTL_HOURS } from '../src/core/notes.js';
import { advance, askedNeeds, bootstrapRecord, waitingLines, startTracking } from '../src/core/tracker.js';
import { zoneOrUtc } from '../src/core/time.js';

const RETRY_AFTER_MS = 3000; // a fast Kindroid failure (a 502, a dropped connection) is tried once more
const ASK_TIMEOUT_MS = 90000; // one question to the Kin never waits longer than this
const RUN_BUDGET_MS = 100000; // the whole run fits well inside kin.json's 2 minutes (main.js stops it at 110 s)
const RESERVE_MS = 10000; // kept at the end of the budget for saving status.json and kin end
const MIN_ASK_MS = 15000; // a question with less time than this left waits for the next start
const TELL_TIMEOUT_MS = 15000; // a note to the Kin waits no longer than this, and only with this much time left

/**
 * The `kin` command as functions: run/kin.js inside Kindroid, a stand-in in the dev harness and the tests.
 * @typedef {object} KinApi
 * @property {(prompt: string, options: { kin?: string, timeoutMs?: number }) => Promise<string>} ask
 * @property {(fact: string, options: { kin?: string, key?: string, ttl?: number, timeoutMs?: number }) => Promise<void>} tell
 * @property {(path: string) => Promise<string|null>} get a file of the program's folder, or null when there is none yet
 * @property {(path: string, text: string) => Promise<void>} put
 * @property {() => Promise<Who[]>} kins the Kins attached to the program
 * @typedef {{ id: string, name: string }} Who
 * @typedef {{ ok: boolean, message: string }} Result  what the run ends with (kin end [--failed] message)
 * @typedef {{ ok: true, text: string } | { ok: false, kind: string, error: string }} Asked
 * @typedef {{ kin: KinApi, clock: () => Date, log: (line: string) => void, settings: import('../src/core/state.js').Settings,
 *   tz: string, retryAfterMs: number, deadline: number, priority: boolean, revs: Object<string, number> }} Ctx
 */
/** @import { Entry } from '../src/core/state.js' */

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
/** @returns {Result} */
const ok = (message) => ({ ok: true, message: oneLine(message, 300) });
/** @returns {Result} */
const failed = (message) => ({ ok: false, message: oneLine(message, 300) });

/** A save that could not happen: its message is in fixed words (serviceProblem), safe for kin end. */
class SaveError extends Error {}

/**
 * One run. `event` is the JSON Kindroid sends on stdin: {"trigger":"schedule"} or
 * {"trigger":"action","action":"update_status","input":{"kin":"<id>","op":"read"|"start"|"track"}}.
 * Returns { ok, message }: the caller ends the run with `kin end [--failed] message`.
 * @param {{ event: any, kin: KinApi, clock?: () => Date, log?: (line: string) => void, retryAfterMs?: number, budgetMs?: number }} run
 * @returns {Promise<Result>}
 */
export async function runProgram({ event, kin, clock = () => new Date(), log = () => {}, retryAfterMs = RETRY_AFTER_MS, budgetMs = RUN_BUDGET_MS }) {
  const trigger = event && event.trigger;
  const known = trigger === 'schedule' || (trigger === 'action' && event.action === ACTION);
  if (!known) return failed(trigger === 'action' ? 'Unsupported KinState action.' : 'Unsupported KinState trigger.');
  const [settings, status] = await Promise.all([readFile(kin, SETTINGS_FILE, normalizeSettings), readFile(kin, STATUS_FILE, normalizeStatus)]);
  if (!settings.ok) return failed(`Could not read the app's files, so nothing was changed: ${settings.error}.`);
  if (!status.ok) return failed(`Could not read the app's files, so nothing was changed: ${status.error}.`);
  /** @type {Ctx} */
  const ctx = { kin, clock, log, settings: settings.value, tz: zoneOrUtc(settings.value.tz), retryAfterMs, deadline: Date.now() + budgetMs, priority: trigger === 'action', revs: {} };
  try {
    return trigger === 'action' ? await onAction(ctx, status.value, event) : await scheduled(ctx, status.value);
  } catch (e) {
    if (e instanceof SaveError) return failed(e.message);
    throw e;
  }
}

/** One of the program's files, normalized; { ok: false } when it exists but could not be read. */
async function readFile(kin, path, normalize) {
  try {
    return { ok: true, value: normalize(await kin.get(path)) };
  } catch (e) {
    return { ok: false, error: serviceProblem(e) };
  }
}

// ---------------------------------------------------------------- triggers

/** The 15-minute start: the selected Kin only (each start asks it once, and asking costs credits). */
async function scheduled(ctx, status) {
  const id = ctx.settings.kinId;
  if (!id) return ok('No Kin is selected.');
  const entry = status.kins[id] || normalizeEntry(null);
  if (entry.phase === 'new') return ok('Waiting for the first activation.');
  if (entry.phase === 'bootstrap' && !waitingLines(entry).length) return ok('Waiting for Start tracking.');
  const who = await attachedKin(ctx, id, entry);
  if (!who.ok) return who.result;
  return entry.phase === 'bootstrap' ? askAgain(ctx, who.kin, entry) : check(ctx, who.kin, entry);
}

/** The screen's action: read now, ask the first question, or start tracking. */
async function onAction(ctx, status, event) {
  const input = event.input && typeof event.input === 'object' ? event.input : {};
  const id = typeof input.kin === 'string' ? input.kin : '';
  if (!id) return failed('No Kin was given.');
  const op = OPS.includes(input.op) ? input.op : 'read';
  const entry = status.kins[id] || normalizeEntry(null);
  const who = await attachedKin(ctx, id, entry);
  if (!who.ok) return who.result;
  if (op === 'start') return firstQuestion(ctx, who.kin, entry);
  if (op === 'track') {
    if (entry.phase === 'tracking') return ok('Already tracking.');
    return entry.phase === 'bootstrap' ? track(ctx, who.kin, entry) : failed('Ask the first question first.');
  }
  if (entry.phase === 'tracking') return check(ctx, who.kin, entry);
  if (entry.phase === 'bootstrap' && waitingLines(entry).length) return askAgain(ctx, who.kin, entry);
  return failed(entry.phase === 'bootstrap' ? 'Waiting for Start tracking.' : 'Ask the first question first.');
}

/** The Kin, if it is attached to the program (a Kin that was detached is never asked anything). */
async function attachedKin(ctx, id, entry) {
  let kins;
  try { kins = await ctx.kin.kins(); } catch (e) {
    const problem = `Could not list the Kins (${serviceProblem(e)}).`;
    if (entry.phase !== 'new') await save(ctx, id, { ...entry, error: `${problem} KinState tries again at the next check.` }, entry);
    return { ok: false, result: failed(problem) };
  }
  const kin = kins.find((k) => k.id === id);
  if (!kin) return { ok: false, result: failed('This Kin is not attached to KinState any more.') };
  return { ok: true, kin };
}

// ---------------------------------------------------------------- steps

/** Every check (15 minutes, or Update status): the needs moved on to now, the notes to the Kin, the mood. */
async function check(ctx, who, entry) {
  const now = ctx.clock();
  const moved = advance({ ...entry, name: who.name }, { profile: profileOf(ctx.settings, who.id), tz: ctx.tz, now });
  return tellAndRead(ctx, who, moved, entry, now);
}

/** Start tracking: the first-activation answers become the needs, then the first check. */
async function track(ctx, who, entry) {
  const now = ctx.clock();
  const started = startTracking({ ...entry, name: who.name }, { profile: profileOf(ctx.settings, who.id), tz: ctx.tz, now });
  return tellAndRead(ctx, who, started, entry, now);
}

/** Saves the needs at once (a later failure keeps them), tells what changed, reads the mood, saves again. */
async function tellAndRead(ctx, who, moved, base, now) {
  const saved = await save(ctx, who.id, moved, base);
  if (!saved) return ok('Another update of this Kin was saved meanwhile.');
  const told = await tellNotes(ctx, who, saved, now);
  const read = await readMoodOf(ctx, who, told);
  const last = await save(ctx, who.id, read.entry, saved);
  if (!last) return ok('Another update of this Kin was saved meanwhile.');
  return read.result;
}

/**
 * The notes of this check (src/core/notes.js), told if the person allows it (settings.tellBody, read again just
 * before telling). A failure or a lack of time is not an error: what was not told is told at the next check.
 * @param {Ctx} ctx @param {Who} who @param {Entry} entry @param {Date} now
 * @returns {Promise<Entry>}
 */
async function tellNotes(ctx, who, entry, now) {
  const engine = /** @type {import('../src/core/state.js').Engine} */ (entry.engine);
  const body = bodyNote({ needs: entry.needs, note: engine.bodyNote, bladderToldAt: engine.bladderToldAt, now, tz: ctx.tz });
  const cycle = cycleNote({ cycle: entry.cycle, note: engine.cycleNote, now });
  if (!body && !cycle) return entry;
  const settings = await readFile(ctx.kin, SETTINGS_FILE, normalizeSettings);
  if (!settings.ok || !settings.value.tellBody) return entry; // not allowed now: nothing told, nothing counted
  let e = entry;
  if (body && await tell(ctx, who, body.text, BODY_KEY, BODY_TTL_HOURS)) {
    const needs = { ...e.needs };
    for (const id of body.changed) {
      needs[id] = { ...needs[id], told: { text: toldFact(id, needs[id].value), at: now.toISOString() },
        updatesToday: needs[id].updatesToday + (body.causes.includes(id) ? 1 : 0) };
    }
    const bladderTold = body.changed.includes('bladder') && toldFact('bladder', needs.bladder.value) !== FINE;
    e = { ...e, needs, tellsToday: e.tellsToday + 1,
      engine: { ...engine, bodyNote: { text: body.text, at: now.toISOString() }, bladderToldAt: bladderTold ? now.toISOString() : engine.bladderToldAt } };
  }
  if (cycle && await tell(ctx, who, cycle.text, CYCLE_KEY, CYCLE_TTL_HOURS)) {
    e = { ...e, tellsToday: e.tellsToday + 1, engine: { .../** @type {any} */ (e.engine), cycleNote: { phase: cycle.phase, at: now.toISOString() } } };
  }
  return e;
}

/** One note to the Kin; false when it could not go (no time left, or Kindroid refused it). */
async function tell(ctx, who, text, key, ttl) {
  if (ctx.deadline - Date.now() < RESERVE_MS + TELL_TIMEOUT_MS) { ctx.log(`no time left to tell the ${key} note: at the next check`); return false; }
  try {
    await ctx.kin.tell(text, { kin: who.id, key, ttl, timeoutMs: TELL_TIMEOUT_MS });
    ctx.log(`kin tell: the ${key} note (${text.length} characters)`);
    return true;
  } catch (e) {
    ctx.log(`kin tell (${key}) failed: ${serviceProblem(e)}`);
    return false;
  }
}

/**
 * Reads the mood (spec, section 10): shown to the person, never told back to the Kin. A Kin that cannot be asked or
 * read now keeps its last mood; the problem is shown on the screen until the next check.
 * @returns {Promise<{ entry: Entry, result: Result }>}
 */
async function readMoodOf(ctx, who, entry) {
  const reply = await askAndRead(ctx, who, buildMoodQuestion(who.name), readMood);
  if (reply.ok) {
    const at = ctx.clock().toISOString();
    return { entry: { ...entry, mood: { ...reply.value.mood, at }, lastReadAt: at, error: null }, result: ok('Status updated.') };
  }
  if (reply.kind === ERROR.TIME) return { entry, result: ok('Needs updated; the mood waits for the next check.') };
  const problem = reply.kind === ERROR.ANSWER ? `${who.name}’s mood couldn’t be read this time. KinState asks again at the next check.` : kindroidProblem(reply);
  return { entry: { ...entry, error: problem }, result: failed(reply.kind === ERROR.ANSWER ? 'The needs were updated, but the mood could not be read.' : problem) };
}

/** The first activation's question (the screen's Ask). Lines that cannot be read are asked again at once, if there is time. */
async function firstQuestion(ctx, who, entry) {
  const asked = askedNeeds(profileOf(ctx.settings, who.id));
  const reply = await askAndRead(ctx, who, buildBootstrapQuestion({ needs: asked }), (text) => {
    const facts = readAnswer(text, { needs: asked });
    return Object.keys(facts).length ? { ok: true, facts } : { ok: false, error: 'Not one line of the answer could be read.' };
  });
  if (!reply.ok) {
    if (reply.kind === ERROR.TIME) return failed('Kindroid was too slow this time. Ask again in a moment.');
    const problem = reply.kind === ERROR.ANSWER ? `${who.name}’s answer couldn’t be read. Ask again.` : kindroidProblem(reply);
    if (entry.phase !== 'new') await save(ctx, who.id, { ...entry, error: problem }, entry);
    return failed(problem);
  }
  const at = ctx.clock();
  const waiting = asked.filter((id) => !reply.value.facts[id]);
  const fresh = normalizeEntry({ name: who.name, phase: 'bootstrap', lastReadAt: at.toISOString(), mood: entry.mood, rev: entry.rev });
  const saved = await save(ctx, who.id, { ...fresh, bootstrap: bootstrapRecord({ facts: reply.value.facts, at, asked, waiting }) }, entry);
  if (!saved) return ok('Another update of this Kin was saved meanwhile.');
  if (waiting.length) return askAgain(ctx, who, saved);
  return ok(`All ${asked.length} answers read.`);
}

/** The lines that could not be read, asked again once, alone. Still unreadable: they start at 70. */
async function askAgain(ctx, who, entry) {
  const b = /** @type {import('../src/core/state.js').Bootstrap} */ (entry.bootstrap);
  const waiting = waitingLines(entry);
  const at = new Date(b.at || ctx.clock().toISOString());
  const reply = await ask(ctx, who, buildBootstrapQuestion({ needs: waiting, again: true }));
  if (!reply.ok && reply.kind === ERROR.TIME) return ok('The lines asked again wait for the next check.');
  if (!reply.ok) {
    const problem = kindroidProblem(reply);
    await save(ctx, who.id, { ...entry, error: problem }, entry);
    return failed(problem);
  }
  const shiftH = Math.max(0, (ctx.clock().getTime() - at.getTime()) / 3600e3);
  const facts = { ...b.facts, ...readAnswer(reply.text, { needs: waiting, shiftH }) };
  const asked = b.answers.filter((a) => a.asked).map((a) => a.need);
  const saved = await save(ctx, who.id, { ...entry, error: null, lastReadAt: ctx.clock().toISOString(), bootstrap: bootstrapRecord({ facts, at, asked, waiting: [] }) }, entry);
  if (!saved) return ok('Another update of this Kin was saved meanwhile.');
  const still = waiting.filter((id) => !facts[id]).length;
  return ok(still ? `${still} line${still > 1 ? 's' : ''} still could not be read and start at 70.` : 'The lines asked again were read.');
}

// ---------------------------------------------------------------- asking

/** In plain words, for the screen: what Kindroid did. Fixed words only. */
function kindroidProblem(reply) {
  if (reply.kind === ERROR.MAINTENANCE) return 'Kindroid is under maintenance. KinState tries again at the next check.';
  if (reply.kind === ERROR.INPUT) return 'The question to the Kin was too long.';
  return `Kindroid didn’t answer (${reply.error}). KinState tries again at the next check, in ${CHECK_EVERY_MIN} minutes.`;
}

/**
 * Asks the Kin within the run's time budget; a fast Kindroid failure (not maintenance) is tried once more if there
 * is time. From Clotheskin.
 * @param {Ctx} ctx @param {Who} who @param {string} prompt
 * @returns {Promise<Asked>}
 */
async function ask(ctx, who, prompt) {
  if (prompt.length > KIN_ASK_LIMIT) return { ok: false, kind: ERROR.INPUT, error: 'The question to the Kin is too long.' };
  for (let attempt = 1; ; attempt += 1) {
    const left = ctx.deadline - Date.now() - RESERVE_MS;
    if (left < MIN_ASK_MS) return { ok: false, kind: ERROR.TIME, error: 'Not enough time left in this run.' };
    const started = Date.now();
    try {
      const text = await ctx.kin.ask(prompt, { kin: who.id, timeoutMs: Math.min(ASK_TIMEOUT_MS, left) });
      ctx.log(`kin ask: ${text.length} characters in ${Date.now() - started} ms`);
      return { ok: true, text };
    } catch (e) {
      const error = serviceProblem(e);
      const kind = errorKind(error, ERROR.SERVER);
      ctx.log(`kin ask failed (${kind}, try ${attempt}, ${Date.now() - started} ms)`);
      const leftAfterPause = ctx.deadline - Date.now() - RESERVE_MS - ctx.retryAfterMs;
      if (attempt >= 2 || kind === ERROR.MAINTENANCE || leftAfterPause < MIN_ASK_MS) return { ok: false, kind, error };
      await sleepMs(ctx.retryAfterMs);
    }
  }
}

/**
 * Asks, then reads the answer with `read`. An answer that cannot be read at all (roleplay, narration) is asked once
 * more in the same run, after a short out-of-character correction, if there is time (Clotheskin: a roleplay model
 * often gets it right the second time).
 * @template T
 * @param {Ctx} ctx @param {Who} who @param {string} prompt
 * @param {(text: string) => ({ ok: true } & T) | { ok: false, error: string }} read
 * @returns {Promise<{ ok: true, value: T } | { ok: false, kind: string, error: string }>}
 */
async function askAndRead(ctx, who, prompt, read) {
  const first = await ask(ctx, who, prompt);
  if (!first.ok) return first;
  const parsed = read(first.text);
  if (parsed.ok) return { ok: true, value: /** @type {any} */ (parsed) };
  ctx.log(`answer not usable (${first.text.length} characters): asking once more, with a correction`);
  const again = await ask(ctx, who, buildCorrection(prompt));
  const second = again.ok ? read(again.text) : null;
  if (second && second.ok) return { ok: true, value: /** @type {any} */ (second) };
  return { ok: false, kind: ERROR.ANSWER, error: (second || parsed).error };
}

// ---------------------------------------------------------------- saving

/**
 * Writes one Kin's entry on top of a fresh copy of status.json. If another run saved this Kin since this run read it,
 * the person's own action (Update status, Ask, Start tracking) wins and a 15-minute start gives way (returns null).
 * A failed save throws a SaveError: the run then ends with --failed instead of claiming a result that was not kept.
 * @param {Ctx} ctx @param {string} id @param {Entry} entry @param {Entry} base the entry this step started from
 * @returns {Promise<Entry|null>}
 */
async function save(ctx, id, entry, base) {
  let fresh;
  try { fresh = normalizeStatus(await ctx.kin.get(STATUS_FILE)); } catch (e) { throw new SaveError(`status.json could not be read before saving, so nothing was saved: ${serviceProblem(e)}.`); }
  const current = fresh.kins[id];
  const startRev = ctx.revs[id] ?? base.rev;
  if (current && current.rev !== startRev && !ctx.priority) { ctx.log('another run saved this Kin meanwhile: this run gives way'); return null; }
  const next = normalizeEntry({ ...entry, rev: (current ? current.rev : 0) + 1 });
  fresh.kins[id] = next;
  fresh.runVersion = APP_VERSION; // the screen notices a run from another update
  try { await ctx.kin.put(STATUS_FILE, JSON.stringify(fresh)); } catch (e) { throw new SaveError(`status.json could not be saved: ${serviceProblem(e)}.`); }
  ctx.revs[id] = next.rev;
  return next;
}
