// What one run of the program does. Kindroid starts it every 15 minutes (schedule trigger) and when the screen asks
// (the action update_status). It never spawns anything and imports nothing from Node: the `kin` functions, the clock
// and the log are given to it, so the same code runs inside Kindroid (main.js + run/kin.js), in the dev harness and in
// the tests.
import { ACTION, OPS, SETTINGS_FILE, STATUS_FILE, APP_VERSION, CHECK_EVERY_MIN } from '../src/core/constants.js';
import { normalizeSettings, normalizeStatus, normalizeEntry, profileOf, oneLine } from '../src/core/state.js';
import { ERROR, errorKind, serviceProblem } from '../src/core/errors.js';
import { KIN_ASK_LIMIT, buildBootstrapQuestion, buildCorrection } from '../src/core/prompts.js';
import { buildSceneQuestion } from '../src/core/sceneQuestion.js';
import { applySceneRead, watermark, sinceHours, checkpointOf, stampsFromBootstrap, pendingSummary, flushPendingIntents, QUIET_H } from '../src/core/events.js';
import { readBootstrap, readAnswer } from '../src/core/bootstrap.js';
import { readScene, contactAt } from '../src/core/mood.js';
import { saneScene, planRead, afterRead, CORRECTIONS_UNTIL, RECENT_H } from '../src/core/scene.js';
import { bodyNote, awayNote, renewalDue, cycleNote, cycleText, healthNote, physicalNote, physicalText, relationshipsNote, relationshipsText, toldFact, FINE, BODY_KEY, BODY_TTL_HOURS, AWAY_KEY, AWAY_TTL_HOURS, CYCLE_KEY, CYCLE_TTL_HOURS, HEALTH_KEY, HEALTH_TTL_HOURS, PHYSICAL_KEY, PHYSICAL_TTL_HOURS, RELATIONSHIPS_KEY, RELATIONSHIPS_TTL_HOURS } from '../src/core/notes.js';
import { advance, askedKeys, bootstrapRecord, waitingLines, startTracking, resumeFromPause, withContact } from '../src/core/tracker.js';
import { runAwayAutonomy } from '../src/core/away.js';
import { zoneOrUtc } from '../src/core/time.js';

const RETRY_AFTER_MS = 3000;
const ASK_TIMEOUT_MS = 90000;
const RUN_BUDGET_MS = 100000;
const RESERVE_MS = 10000;
const MIN_ASK_MS = 15000;
const TELL_TIMEOUT_MS = 15000;
const DISPATCH_EARLY_MS = 90 * 1000;
/**
 * Kept after the scene read for the notes that follow it (FASE4-B3): the final save's reserve plus one tell's timeout
 * per note due before the ask, at most two, plus one always for the relationships note (the read's own contact can
 * make it due). A tell usually takes a second or two; a note that finds no time left is not recorded, never
 * half-saved: it goes at the next start (a body or relationships note even without a read: engine.scene.owed).
 * So the ask itself gets up to 75, 60 or 45 s.
 */
const POST_ASK_TELLS = 2;

/**
 * @typedef {object} KinApi
 * @property {(prompt: string, options: { kin?: string, timeoutMs?: number }) => Promise<string>} ask
 * @property {(fact: string, options: { kin?: string, key?: string, ttl?: number, timeoutMs?: number }) => Promise<void>} tell
 * @property {(path: string) => Promise<string|null>} get
 * @property {(path: string, text: string) => Promise<void>} put
 * @property {() => Promise<Who[]>} kins
 * @typedef {{ id: string, name: string }} Who
 * @typedef {{ ok: boolean, message: string }} Result
 * @typedef {{ ok: true, text: string } | { ok: false, kind: string, error: string }} Asked
 * @typedef {{ kin: KinApi, clock: () => Date, log: (line: string) => void, settings: import('../src/core/state.js').Settings,
 *   tz: string, retryAfterMs: number, deadline: number, statusExists: boolean, manual: boolean, asks: number, owed: string[], bodyRead?: boolean }} Ctx
 */
/** @import { Entry } from '../src/core/state.js' */

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
/** @returns {Result} */
const ok = (message) => ({ ok: true, message: oneLine(message, 300) });
/** @returns {Result} */
const failed = (message) => ({ ok: false, message: oneLine(message, 300) });

/** A save that could not happen: its message is in fixed words (serviceProblem), safe for kin end. */
class SaveError extends Error {}
class InvalidStatusError extends Error {}

/**
 * One run. `event` is the JSON Kindroid sends on stdin.
 * @param {{ event: any, kin: KinApi, clock?: () => Date, log?: (line: string) => void, retryAfterMs?: number, budgetMs?: number }} run
 * @returns {Promise<Result>}
 */
export async function runProgram({ event, kin, clock = () => new Date(), log = () => {}, retryAfterMs = RETRY_AFTER_MS, budgetMs = RUN_BUDGET_MS }) {
  const trigger = event && event.trigger;
  const known = trigger === 'schedule' || (trigger === 'action' && event.action === ACTION);
  if (!known) return failed(trigger === 'action' ? 'Unsupported KinState action.' : 'Unsupported KinState trigger.');
  const [settings, status] = await Promise.all([readFile(kin, SETTINGS_FILE, normalizeSettings), readFile(kin, STATUS_FILE, parseStatus)]);
  if (!settings.ok) return failed(`Could not read the app's files, so nothing was changed: ${settings.error}.`);
  if (!status.ok) return failed(`Could not read the app's files, so nothing was changed: ${status.error}.`);
  /** @type {Ctx} */
  const ctx = { kin, clock, log, settings: settings.value, tz: zoneOrUtc(settings.value.tz), retryAfterMs, deadline: Date.now() + budgetMs, statusExists: status.value.exists, manual: trigger === 'action', asks: 0, owed: [] };
  try {
    return trigger === 'action' ? await onAction(ctx, status.value.data, event) : await scheduled(ctx, status.value.data);
  } catch (e) {
    if (e instanceof SaveError) return failed(e.message);
    throw e;
  }
}

async function readFile(kin, path, normalize) {
  try {
    return { ok: true, value: normalize(await kin.get(path)) };
  } catch (e) {
    return { ok: false, error: fileProblem(e) };
  }
}

function fileProblem(error) {
  return error instanceof InvalidStatusError ? 'status.json is invalid or unexpectedly missing' : serviceProblem(error);
}

/** Accept a missing file on first use and validate the envelope before normalizing individual records. */
function parseStatus(raw) {
  if (raw === null) return { exists: false, data: normalizeStatus(null) };
  let data;
  try { data = JSON.parse(raw); } catch { throw new InvalidStatusError(); }
  if (!data || !data.kins || typeof data.kins !== 'object' || Array.isArray(data.kins)) throw new InvalidStatusError();
  return { exists: true, data: normalizeStatus(data) };
}

// ---------------------------------------------------------------- triggers

function isDispatchDue(engine, now, intervalMin) {
  if (!intervalMin || intervalMin <= CHECK_EVERY_MIN) return true;
  if (!engine || engine.pausedAt) return true;
  const anchor = engine.lastDispatchAt || engine.at;
  if (!anchor) return true;
  const anchorMs = Date.parse(anchor);
  if (!Number.isFinite(anchorMs) || anchorMs > now.getTime()) return true;
  return now.getTime() >= anchorMs + intervalMin * 60000 - DISPATCH_EARLY_MS;
}

const nextCheckIso = (now, intervalMin, baseNextCheckAt) => (intervalMin > CHECK_EVERY_MIN
  ? new Date(now.getTime() + intervalMin * 60000).toISOString()
  : baseNextCheckAt);

async function scheduled(ctx, status) {
  const id = ctx.settings.kinId;
  if (!id) return ok('No Kin is selected.');
  const entry = status.kins[id] || normalizeEntry(null);
  if (entry.phase === 'new') return ok('Waiting for the first activation.');
  if (entry.phase === 'bootstrap') {
    if (ctx.settings.runMode !== 'play') return ok(ctx.settings.runMode === 'stop' ? 'KinState is stopped.' : 'KinState is paused.');
    if (!waitingLines(entry).length) return ok('Waiting for Start tracking.');
  }
  const who = await attachedKin(ctx, id, entry);
  if (!who.ok) return who.result;
  if (entry.phase === 'bootstrap') return askAgain(ctx, who.kin, entry);
  if (ctx.settings.runMode === 'pause' || ctx.settings.runMode === 'stop') return handleFrozenMode(ctx, who.kin, entry);
  if (!isDispatchDue(entry.engine, ctx.clock(), ctx.settings.dispatchIntervalMin)) return ok('Next check is not due yet.');
  return check(ctx, who.kin, entry);
}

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
  if (entry.phase === 'tracking') {
    if (ctx.settings.runMode !== 'play') return handleFrozenMode(ctx, who.kin, entry);
    return check(ctx, who.kin, entry);
  }
  if (entry.phase === 'bootstrap' && waitingLines(entry).length) return askAgain(ctx, who.kin, entry);
  return failed(entry.phase === 'bootstrap' ? 'Waiting for Start tracking.' : 'Ask the first question first.');
}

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

/** Freezes the clock and revokes live notes once (--ttl 0) when paused or stopped by the person. */
async function handleFrozenMode(ctx, who, entry) {
  const mode = ctx.settings.runMode === 'stop' ? 'stop' : 'pause';
  const now = ctx.clock();
  const nowIso = now.toISOString();
  const eng = entry.engine;
  const toRevoke = [];
  if (eng && eng.bodyNote) toRevoke.push(BODY_KEY);
  if (eng && eng.healthNote) toRevoke.push(HEALTH_KEY);
  if (eng && eng.cycleNote) toRevoke.push(CYCLE_KEY);
  if (eng && eng.physicalNote) toRevoke.push(PHYSICAL_KEY);
  if (eng && eng.relationshipsNote) toRevoke.push(RELATIONSHIPS_KEY);
  if (entry.away && entry.away.toldAt && (!eng || !eng.revokedAt || Date.parse(entry.away.toldAt) > Date.parse(eng.revokedAt))
    && (now.getTime() - Date.parse(entry.away.toldAt)) < AWAY_TTL_HOURS * 3600e3) {
    toRevoke.push(AWAY_KEY);
  }
  const hasStopCleanup = mode === 'stop' && Boolean((eng && eng.sceneLog && ((eng.sceneLog.pending && eng.sceneLog.pending.length) || eng.sceneLog.activeMeal))
    || (eng && eng.scene && eng.scene.owed && eng.scene.owed.length)
    || (eng && eng.awaySince)
    || (entry.away && !entry.away.toldAt));
  if (entry.runState === mode && entry.nextCheckAt === null && toRevoke.length === 0 && !hasStopCleanup
    && (!eng || (eng.pausedAt && (!eng.scene || eng.scene.mode === 'paused')))) {
    return ok(mode === 'stop' ? 'KinState is stopped.' : 'KinState is paused.');
  }
  if ((await standing(ctx, who.id, entry, entry)) === 'gives way') return ok('Another update of this Kin was saved meanwhile.');

  let nextEngine = eng ? { ...eng } : null;
  const nextNeeds = { ...entry.needs };
  let nextAway = entry.away;
  let revoked = 0;
  for (const key of toRevoke) {
    if (!await tell(ctx, who, '', key, 0)) continue;
    revoked += 1;
    if (!nextEngine) continue;
    if (key === BODY_KEY) {
      nextEngine.bodyNote = null;
      nextEngine.bladderToldAt = null;
      nextEngine.alcoholTold = FINE;
      for (const id of Object.keys(nextNeeds)) nextNeeds[id] = { ...nextNeeds[id], told: null };
    } else if (key === HEALTH_KEY) nextEngine.healthNote = null;
    else if (key === CYCLE_KEY) nextEngine.cycleNote = null;
    else if (key === PHYSICAL_KEY) nextEngine.physicalNote = null;
    else if (key === RELATIONSHIPS_KEY) nextEngine.relationshipsNote = null;
    else if (key === AWAY_KEY) nextEngine.revokedAt = nowIso;
  }
  if (nextEngine) {
    nextEngine.pausedAt = nextEngine.pausedAt || nowIso;
    if (revoked === toRevoke.length) nextEngine.revokedAt = nextEngine.revokedAt || nowIso;
    nextEngine.scene = { ...saneScene(nextEngine.scene, now, ctx.tz), mode: 'paused', nextReadAt: null };
    if (mode === 'stop') {
      nextEngine.scene = { ...nextEngine.scene, owed: [] };
      nextEngine.awaySince = null;
      if (nextEngine.sceneLog) nextEngine.sceneLog = { ...nextEngine.sceneLog, pending: [], activeMeal: null };
      if (nextAway && !nextAway.toldAt) nextAway = null;
    }
  }
  const frozen = { ...entry, name: who.name, needs: nextNeeds, away: nextAway, nextCheckAt: null, runState: mode, engine: nextEngine };
  const saved = await save(ctx, who.id, frozen, entry);
  if (!saved) return ok('Another update of this Kin was saved meanwhile.');
  return ok(mode === 'stop'
    ? (revoked ? 'KinState is stopped; active notes revoked.' : 'KinState is stopped.')
    : (revoked ? 'KinState is paused; active notes revoked.' : 'KinState is paused.'));
}

async function check(ctx, who, entry) {
  const now = ctx.clock();
  const profile = profileOf(ctx.settings, who.id);
  let baseEntry = entry;
  if (entry.engine && entry.engine.pausedAt) {
    baseEntry = resumeFromPause(entry, { profile, tz: ctx.tz, now });
    if (baseEntry.engine && baseEntry.engine.sceneLog) {
      baseEntry = {
        ...baseEntry,
        engine: { ...baseEntry.engine, sceneLog: { ...baseEntry.engine.sceneLog, checkpoint: checkpointOf(baseEntry.engine, baseEntry.health), marks: [] } },
      };
    }
  }
  const moved = advance({ ...baseEntry, name: who.name }, { profile, tz: ctx.tz, now, kinId: who.id });
  return readAndTell(ctx, who, moved, entry, now);
}

async function track(ctx, who, entry) {
  const now = ctx.clock();
  const started = startTracking({ ...entry, name: who.name }, { profile: profileOf(ctx.settings, who.id), tz: ctx.tz, now, kinId: who.id });
  // Phase 4b: the body checkpointed at the start, and what the first activation already read stamped, so the first
  // scene read neither replays from nowhere nor counts the same lunch twice.
  const b = entry.bootstrap;
  const at = b && b.at && Date.parse(b.at) <= now.getTime() ? new Date(b.at) : now;
  const engine = /** @type {any} */ (started.engine);
  const seeded = { ...started, engine: { ...engine, sceneLog: { checkpoint: checkpointOf(engine, started.health), stamps: stampsFromBootstrap(b ? b.facts : null, at), marks: [] } } };
  return readAndTell(ctx, who, seeded, entry, now);
}

/**
 * One start with the Kin tracked (FASE4-B3): the time passed (done by the caller) → the scene read, if one is due
 * (scene.js) → what it read taken in (mood, contact, the chat's fingerprint, the cadence; Phase 4b adds the events
 * here) → the notes, in order → one save. Paused by the person: no kin ask and no kin tell at all, the needs still
 * move with time and are saved.
 * @param {Ctx} ctx @param {Who} who @param {Entry} moved @param {Entry} base the entry as it was read @param {Date} now
 */
const maxIso = (a, b) => (!a ? b : !b ? a : Date.parse(b) > Date.parse(a) ? b : a);

async function readAndTell(ctx, who, moved, base, now) {
  const profile = profileOf(ctx.settings, who.id);
  const engine = /** @type {import('../src/core/state.js').Engine} */ (moved.engine);
  const plan = planRead(saneScene(engine.scene, now, ctx.tz), { now, tz: ctx.tz, asleep: engine.asleep, paused: ctx.settings.scenePaused, manual: ctx.manual });
  let e = { ...moved, engine: { ...engine, scene: plan.scene } };
  const flushed = flushPendingIntents(e, { profile, tz: ctx.tz, now, kinId: who.id });
  e = flushed.entry;
  if (flushed.confirmed > 0) ctx.log(`pending intents: ${flushed.confirmed} confirmed`);
  const hadUnsentAway = Boolean(e.away && !e.away.toldAt && e.away.items.length > 0);
  let returnedFromAway = false;
  let result = ok(plan.scene.mode === 'paused' ? 'Needs updated; reading the chat is paused.' : 'Needs updated; no read was due.');
  if (plan.read) {
    const read = await readSceneOf(ctx, who, e, now, postAskReserve(ctx, e, now));
    result = read.result;
    // The contact reading taken into the bond now, before the notes: the [relationships] note is never told in the
    // run where the person came back.
    e = read.entry.contact === e.contact ? read.entry : withContact(read.entry, { profile, tz: ctx.tz, now: ctx.clock() });
    const re = /** @type {any} */ (e.engine);
    if (read.turnChanged && re.scene && re.scene.mode === 'active') {
      e = { ...e, engine: { ...re, lastUserActivityAt: maxIso(re.lastUserActivityAt, now.toISOString()), awaySince: null } };
      if (hadUnsentAway) returnedFromAway = true;
    } else if (read.readContact && !read.readContact.none) {
      e = { ...e, engine: { ...re, lastUserActivityAt: maxIso(re.lastUserActivityAt, read.readContact.lastAt) } };
    }
  }
  const curEng = /** @type {any} */ (e.engine);
  if (curEng.scene && curEng.scene.mode === 'active' && curEng.awaySince) {
    e = { ...e, engine: { ...curEng, awaySince: null } };
  } else if (curEng.scene && curEng.scene.mode === 'idle' && curEng.scene.idleSteps >= 2 && !curEng.awaySince) {
    e = { ...e, engine: { ...curEng, awaySince: now.toISOString() } };
  }
  if (!ctx.settings.scenePaused) {
    const awayRes = runAwayAutonomy(e, { profile, tz: ctx.tz, now, kinId: who.id });
    if (awayRes.acted) {
      e = awayRes.entry;
      ctx.log('away autonomy: acted');
    }
  }
  // Before any note: a run that will give way at the save tells nothing (a scheduled start, or a manual read after
  // another run moved the body on). A manual read merging at the same cursor tells only the relationships note (the
  // merge keeps it, counted once); the other notes go at the next start.
  const state = await standing(ctx, who.id, e, base);
  if (state === 'gives way') return ok('Another update of this Kin was saved meanwhile.');
  const settings = await readFile(ctx.kin, SETTINGS_FILE, normalizeSettings);
  const telling = settings.ok && settings.value.tellBody && !settings.value.scenePaused && !ctx.settings.scenePaused
    && settings.value.runMode === 'play' && ctx.settings.runMode === 'play';
  const after = ctx.clock();
  // A manual read whose events changed the body and whose save merges over another run's (review L5, re-review N2):
  // the merge keeps that run's body, so the body note is owed to the next start, which tells it from the body that
  // was saved. A manual read that saves normally tells it now, from the fed body. (A save that turns into a merge
  // after this test, a race of a few seconds, can still tell from the fed body once; the next start corrects it.)
  const holdBody = state === 'merges' && Boolean(ctx.bodyRead);
  if (holdBody && telling && ctx.owed.indexOf(BODY_KEY) < 0) ctx.owed.push(BODY_KEY);
  const notes = await tellNotes(ctx, who, e, after, {
    telling, read: plan.read, idle: e.engine.scene.mode === 'idle',
    only: state === 'merges' ? RELATIONSHIPS_KEY : null, skip: holdBody ? BODY_KEY : null, returnedFromAway,
  });
  // A body or relationships note that found no time goes at the next start, read or not (MEDIUM-5).
  const owed = ['body', 'relationships'].filter((k) => ctx.owed.indexOf(k) >= 0);
  const told = {
    ...notes,
    nextCheckAt: nextCheckIso(now, ctx.settings.dispatchIntervalMin, notes.nextCheckAt),
    runState: 'play',
    engine: { .../** @type {any} */ (notes.engine), lastDispatchAt: now.toISOString(), scene: { .../** @type {any} */ (notes.engine).scene, owed } },
  };
  const last = await save(ctx, who.id, told, base, { moodOnly: ctx.manual });
  if (!last) return ok('Another update of this Kin was saved meanwhile.');
  return result;
}

/** The save's own test, before any note: 'saves', 'merges' (a manual read at the same cursor) or 'gives way'. */
async function standing(ctx, id, entry, base) {
  const current = (await savedStatus(ctx)).kins[id];
  const rev = current ? current.rev : 0;
  if (rev === base.rev) return 'saves';
  return ctx.manual && mergeable(current, entry, base) ? 'merges' : 'gives way';
}

/** A manual read may complete over another save that did not move the body on (the same cursor) nor read later. */
function mergeable(current, entry, base) {
  const sameCursor = current && current.phase === 'tracking' && current.engine && base.engine && current.engine.at === base.engine.at;
  const newerMood = current && current.lastReadAt && (!entry.lastReadAt || Date.parse(current.lastReadAt) > Date.parse(entry.lastReadAt));
  return Boolean(sameCursor && !newerMood);
}

/**
 * The notes the scene read should leave time for: those due before the ask (at most POST_ASK_TELLS), plus always the
 * relationships note, which the read's own contact reading can make due.
 */
function postAskReserve(ctx, entry, now) {
  const engine = /** @type {import('../src/core/state.js').Engine} */ (entry.engine);
  const due = [
    bodyNote({ needs: entry.needs, note: engine.bodyNote, bladderToldAt: engine.bladderToldAt, engine, now, tz: ctx.tz }),
    healthNote({ health: entry.health, note: engine.healthNote, now }),
    cycleNote({ cycle: entry.cycle, note: engine.cycleNote, now }),
    physicalNote({ physical: entry.physical, note: engine.physicalNote, now }),
  ].filter(Boolean).length;
  return RESERVE_MS + TELL_TIMEOUT_MS * (Math.min(POST_ASK_TELLS, due) + 1);
}

/**
 * The notes, if allowed (`telling`: settings.tellBody, and reading not paused), in order: body, health, cycle,
 * physical, relationships (spec, sections 4.3 and 8C.6). On a start that did not read the scene:
 * - body, while the chat is idle (`idle`, Gemini 3.2): a new non-urgent worsening waits (the person may have come
 *   back and eaten since the last read; the next read takes the scene in first); urgent facts, what time alone does
 *   and renewals go. Asleep, the body's own sleep rules hold;
 * - health, cycle, physical: told as usual (facts of time passed, nothing in the chat changes them);
 * - relationships: held (it depends on the contact reading, which this start did not take), except the renewal of
 *   the same live note.
 * `only`: just that key (a manual read merging over another save).
 * @param {Ctx} ctx @param {Who} who @param {Entry} entry @param {Date} now
 * `skip`: that key is not told (a manual read whose events changed the body: the body note).
 * @param {{ telling: boolean, read: boolean, idle: boolean, only: string|null, skip?: string|null }} how
 * @returns {Promise<Entry>}
 */
async function tellNotes(ctx, who, entry, now, { telling, read, idle, only, skip = null, returnedFromAway = false }) {
  const engine = /** @type {import('../src/core/state.js').Engine} */ (entry.engine);
  const wants = (key) => telling && (!only || only === key) && key !== skip;
  const owed = (engine.scene && engine.scene.owed) || [];
  // A start with no read while the chat is idle (MEDIUM-4, re-review NEW-3): a new, non-urgent worsening waits for
  // the read (holdWorse); urgent facts, what time alone does, and the renewal of the live facts go now. A note owed
  // from the last start (no time was left) goes as it is.
  const holdWorse = !read && idle && owed.indexOf(BODY_KEY) < 0;
  const body = wants(BODY_KEY) ? bodyNote({ needs: entry.needs, note: engine.bodyNote, bladderToldAt: engine.bladderToldAt, engine, now, tz: ctx.tz, holdWorse }) : null;
  const health = wants(HEALTH_KEY) ? healthNote({ health: entry.health, note: engine.healthNote, now }) : null;
  const cycle = wants(CYCLE_KEY) ? cycleNote({ cycle: entry.cycle, note: engine.cycleNote, now }) : null;
  const physical = wants(PHYSICAL_KEY) ? physicalNote({ physical: entry.physical, note: engine.physicalNote, now }) : null;
  // Healthy again, or out of any cycle phase: the last note is forgotten (it lapses by itself), so the next one is
  // told at once.
  let e = !entry.health && engine.healthNote ? { ...entry, engine: { ...engine, healthNote: null } } : entry;
  if (!cycle && engine.cycleNote && !cycleText(entry.cycle)) e = { ...e, engine: { .../** @type {any} */ (e.engine), cycleNote: null } };
  if (!physical && engine.physicalNote && !physicalText(entry.physical)) e = { ...e, engine: { .../** @type {any} */ (e.engine), physicalNote: null } };
  if (body && await tell(ctx, who, body.text, BODY_KEY, body.revoke ? 0 : BODY_TTL_HOURS)) {
    const needs = { ...e.needs };
    for (const id of body.changed) {
      const fact = body.toldFacts && body.toldFacts[id] ? body.toldFacts[id] : toldFact(id, needs[id].value, engine, now);
      const nextRank = body.nextRanks && id in body.nextRanks ? body.nextRanks[id] : needs[id].lastChargedRank;
      needs[id] = {
        ...needs[id],
        told: { text: fact, at: now.toISOString() },
        updatesToday: needs[id].updatesToday + (body.causes.includes(id) ? 1 : 0),
        lastChargedRank: nextRank,
      };
    }
    const bladderFact = body.toldFacts && body.toldFacts.bladder ? body.toldFacts.bladder : toldFact('bladder', needs.bladder ? needs.bladder.value : 100, engine, now);
    const bladderTold = body.changed.includes('bladder') && bladderFact !== FINE;
    e = {
      ...e,
      needs,
      tellsToday: e.tellsToday + 1,
      engine: {
        .../** @type {any} */ (e.engine),
        bodyNote: body.revoke ? null : { text: body.text, at: now.toISOString() },
        bladderToldAt: bladderTold ? now.toISOString() : engine.bladderToldAt,
        alcoholTold: body.alcoholTold || engine.alcoholTold,
      },
    };
  }
  if (telling && !only && returnedFromAway && e.away && !e.away.toldAt && e.away.items.length > 0) {
    const aNote = awayNote({ away: e.away, now, tz: ctx.tz });
    if (aNote && await tell(ctx, who, aNote.text, AWAY_KEY, AWAY_TTL_HOURS)) {
      e = { ...e, tellsToday: e.tellsToday + 1, away: { ...e.away, toldAt: now.toISOString() } };
    }
  }
  if (health && await tell(ctx, who, health.text, HEALTH_KEY, HEALTH_TTL_HOURS)) {
    // A renewal of the same note keeps it alive: it is not a new note, so it does not count in tellsToday.
    e = { ...e, tellsToday: e.tellsToday + (health.changed ? 1 : 0), engine: { .../** @type {any} */ (e.engine), healthNote: { key: health.key, at: now.toISOString() } } };
  }
  if (cycle && await tell(ctx, who, cycle.text, CYCLE_KEY, CYCLE_TTL_HOURS)) {
    e = { ...e, tellsToday: e.tellsToday + (cycle.changed ? 1 : 0), engine: { .../** @type {any} */ (e.engine), cycleNote: { key: cycle.key, at: now.toISOString() } } };
  }
  if (physical && await tell(ctx, who, physical.text, PHYSICAL_KEY, PHYSICAL_TTL_HOURS)) {
    e = { ...e, tellsToday: e.tellsToday + (physical.changed ? 1 : 0), engine: { .../** @type {any} */ (e.engine), physicalNote: { key: physical.key, at: now.toISOString() } } };
  }
  if (read || owed.indexOf(RELATIONSHIPS_KEY) >= 0) return tellRelationships(ctx, who, e, now, wants(RELATIONSHIPS_KEY));
  // A start with no read (re-review NEW-2): a live relationships note about to lapse is renewed, word for word, with the
  // contact as last taken (asleep, the checks are 2 h apart and the renewal is due from 2.5 h). A changed note waits
  // for the read; a pending message still holds it.
  const live = engine.relationshipsNote;
  return live && renewalDue(live.at, now, RELATIONSHIPS_TTL_HOURS) ? tellRelationships(ctx, who, e, now, wants(RELATIONSHIPS_KEY), true) : e;
}

/**
 * The relationships note, decided after this start's contact reading. Nothing to tell: the last note is forgotten
 * (it lapses by itself; plan B, no tombstone).
 * `renewOnly` (a start with no read): only a renewal of the same note goes.
 * @param {Ctx} ctx @param {Who} who @param {Entry} entry @param {Date} now @param {boolean} telling
 * @param {boolean} [renewOnly]
 * @returns {Promise<Entry>}
 */
async function tellRelationships(ctx, who, entry, now, telling, renewOnly = false) {
  const engine = entry.engine;
  if (!engine) return entry;
  // A message the latest reading shows but that is not confirmed yet: hold. Nothing new is sent and the last note's
  // record stays as it is (a stray answer must not make the note go out again, counted, at the next run).
  const user = engine.relationships && engine.relationships.targets && Object.prototype.hasOwnProperty.call(engine.relationships.targets, 'user') ? engine.relationships.targets.user : null;
  if (user && user.pending) return entry;
  const rel = relationshipsNote({ relationship: entry.relationship, note: engine.relationshipsNote, now });
  if (renewOnly && (!rel || rel.changed)) return entry; // only the same note, renewed
  if (!rel) {
    return engine.relationshipsNote && !relationshipsText(entry.relationship) ? { ...entry, engine: { ...engine, relationshipsNote: null } } : entry;
  }
  if (!telling) return entry;
  if (!await tell(ctx, who, rel.text, RELATIONSHIPS_KEY, RELATIONSHIPS_TTL_HOURS)) return entry;
  // A renewal of the same note keeps it alive: it is not a new note, so it does not count in tellsToday.
  return { ...entry, tellsToday: entry.tellsToday + (rel.changed ? 1 : 0), engine: { ...engine, relationshipsNote: { key: rel.key, at: now.toISOString() } } };
}

async function tell(ctx, who, text, key, ttl) {
  if (ctx.deadline - Date.now() < RESERVE_MS + TELL_TIMEOUT_MS) {
    ctx.log(`no time left to tell the ${key} note: at the next check`);
    if (ctx.owed.indexOf(key) < 0) ctx.owed.push(key);
    return false;
  }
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
 * Template 2, the scene read: the mood (shown to the person, never told), the contact and the chat's fingerprint
 * (hashed in readScene; its words are never kept), then the cadence (scene.js) from the run's own start time, so
 * how long Kindroid took does not move the next read.
 * @param {Ctx} ctx @param {Who} who @param {Entry} entry @param {Date} runNow @param {number} reserveMs
 */
async function readSceneOf(ctx, who, entry, runNow, reserveMs) {
  const engine = /** @type {import('../src/core/state.js').Engine} */ (entry.engine);
  const asked = ctx.asks;
  const scene = /** @type {import('../src/core/scene.js').Scene} */ (/** @type {any} */ (engine.scene));
  // A Kin that gave no usable answer at the last reads is not sent the correction too (one more ask each time).
  const question = buildSceneQuestion(who.name, { since: sinceHours(engine, runNow), recorded: watermark(engine.sceneLog, runNow), pending: pendingSummary(engine.sceneLog, runNow) });
  const reply = await askAndRead(ctx, who, question, readScene, reserveMs, scene.badRun < CORRECTIONS_UNTIL);
  const c = reply.ok ? reply.value.contact : null;
  const cadence = afterRead(scene, {
    now: runNow, hash: reply.ok ? reply.value.turn : null, hours: c ? (c.none ? Infinity : c.hours) : null, last: engine.lastTurnHash,
    manual: ctx.manual, answered: reply.ok, failure: reply.ok ? null : reply.kind === ERROR.ANSWER ? 'answer' : 'kindroid', asks: ctx.asks - asked,
    asleep: engine.asleep,
  });
  let e = { ...entry, engine: { ...engine, scene: cadence.scene, lastTurnHash: cadence.lastTurnHash } };
  if (reply.ok) {
    const now = ctx.clock();
    const at = now.toISOString();
    // Phase 4b: what the Kin did, at the times it states (events.js), before the contact and the notes, so a Kin that
    // just ate is never told it is starving. An unchanged chat brings nothing (layer 1 of the dedup); the scene wakes
    // the engine's sleep only while the chat is live (the person wrote within RECENT_H and the chat changed).
    const c = reply.value.contact;
    const live = !cadence.same && Boolean(c && !c.none && c.hours <= RECENT_H);
    // Falling asleep or napping is believed only when the person did not just write (review L3), or when the newest
    // message is the Kin's own: it is the one going to sleep (re-review N1).
    const quiet = !(c && !c.none && c.hours <= QUIET_H) || reply.value.lastBy === 'kin';
    const applied = applySceneRead(e, {
      read: { events: reply.value.events, sleepState: reply.value.sleepState }, same: cadence.same, live, quiet,
      now: runNow, profile: profileOf(ctx.settings, who.id), tz: ctx.tz, kinId: who.id,
    });
    e = applied.entry;
    if (applied.applied || applied.dropped || applied.slept) {
      ctx.log(`scene events: ${applied.applied} applied, ${applied.dropped} dropped${applied.slept ? `, sleep: ${applied.slept}` : ''}`);
    }
    if (applied.applied || applied.slept) ctx.bodyRead = true;
    // When the person last wrote (kept apart from the mood: never shown as it, never told); unknown keeps the last one.
    const read = contactAt(reply.value.contact, now);
    const contact = read ? { ...read, same: cadence.same } : entry.contact;
    return { entry: { ...e, mood: { ...reply.value.mood, at }, contact, lastReadAt: at, error: null }, result: ok('Status updated.'), turnChanged: !cadence.same, readContact: read };
  }
  if (reply.kind === ERROR.TIME) return { entry: e, result: ok('Needs updated; the mood waits for the next check.'), turnChanged: false, readContact: null };
  const problem = reply.kind === ERROR.ANSWER ? `${who.name}’s mood couldn’t be read this time. KinState asks again at the next check.` : kindroidProblem(reply);
  return { entry: { ...e, error: problem }, result: failed(reply.kind === ERROR.ANSWER ? 'The needs were updated, but the mood could not be read.' : problem), turnChanged: false, readContact: null };
}

/** First activation (Template 1 JSON v2). Any missing/invalid keys are asked again once right away. */
async function firstQuestion(ctx, who, entry) {
  const profile = profileOf(ctx.settings, who.id);
  const keys = askedKeys(profile);
  const allergies = Boolean(profile.allergies);
  const reply = await askAndRead(
    ctx,
    who,
    buildBootstrapQuestion({ name: who.name, keys, allergies }),
    (text) => readBootstrap(text, { keys, allergies }),
  );
  if (!reply.ok) {
    if (reply.kind === ERROR.TIME) return failed('Kindroid was too slow this time. Ask again in a moment.');
    const problem = reply.kind === ERROR.ANSWER ? `${who.name}’s answer couldn’t be read. Ask again.` : kindroidProblem(reply);
    if (entry.phase !== 'new') await save(ctx, who.id, { ...entry, error: problem }, entry);
    return failed(problem);
  }
  const at = ctx.clock();
  const waiting = keys.filter((k) => reply.value.facts[k] === undefined);
  const fresh = normalizeEntry({ name: who.name, phase: 'bootstrap', lastReadAt: at.toISOString(), mood: entry.mood, rev: entry.rev });
  const saved = await save(ctx, who.id, { ...fresh, bootstrap: bootstrapRecord({ facts: reply.value.facts, at, profile, waiting }) }, entry);
  if (!saved) return ok('Another update of this Kin was saved meanwhile.');
  if (waiting.length) return askAgain(ctx, who, saved);
  return ok(`All ${saved.bootstrap ? saved.bootstrap.answers.length : keys.length} answers read.`);
}

/** Missing or invalid JSON keys asked again once, alone. Still unreadable: needs fall back to 70 (health to healthy). */
async function askAgain(ctx, who, entry) {
  const b = /** @type {import('../src/core/state.js').Bootstrap} */ (entry.bootstrap);
  const profile = profileOf(ctx.settings, who.id);
  const allergies = Boolean(profile.allergies);
  const waiting = waitingLines(entry);
  const at = new Date(b.at || ctx.clock().toISOString());
  const reply = await ask(ctx, who, buildBootstrapQuestion({ name: who.name, keys: waiting, allergies, again: true }));
  if (!reply.ok && reply.kind === ERROR.TIME) return ok('The lines asked again wait for the next check.');
  if (!reply.ok) {
    const problem = kindroidProblem(reply);
    await save(ctx, who.id, { ...entry, error: problem }, entry);
    return failed(problem);
  }
  const shiftH = Math.max(0, (ctx.clock().getTime() - at.getTime()) / 3600e3);
  const facts = { ...b.facts, ...readAnswer(reply.text, { keys: waiting, allergies, shiftH }) };
  const saved = await save(ctx, who.id, {
    ...entry,
    error: null,
    lastReadAt: ctx.clock().toISOString(),
    bootstrap: bootstrapRecord({ facts, at, profile, waiting: [] }),
  }, entry);
  if (!saved) return ok('Another update of this Kin was saved meanwhile.');
  const still = saved.bootstrap ? saved.bootstrap.answers.filter((a) => a.answer === 'Couldn’t read the answer').length : 0;
  return ok(still ? `${still} line${still > 1 ? 's' : ''} still could not be read and start at 70.` : 'The lines asked again were read.');
}

// ---------------------------------------------------------------- asking

function kindroidProblem(reply) {
  if (reply.kind === ERROR.MAINTENANCE) return 'Kindroid is under maintenance. KinState tries again at the next check.';
  if (reply.kind === ERROR.INPUT) return 'The question to the Kin was too long.';
  return `Kindroid didn’t answer (${reply.error}). KinState tries again at the next check, in ${CHECK_EVERY_MIN} minutes.`;
}

/** One question (tried once more after a quick failure), with `reserveMs` kept for what follows it in the run. */
async function ask(ctx, who, prompt, reserveMs = RESERVE_MS) {
  if (prompt.length > KIN_ASK_LIMIT) return { ok: false, kind: ERROR.INPUT, error: 'The question to the Kin is too long.' };
  for (let attempt = 1; ; attempt += 1) {
    const left = ctx.deadline - Date.now() - reserveMs;
    if (left < MIN_ASK_MS) return { ok: false, kind: ERROR.TIME, error: 'Not enough time left in this run.' };
    const started = Date.now();
    ctx.asks += 1;
    try {
      const text = await ctx.kin.ask(prompt, { kin: who.id, timeoutMs: Math.min(ASK_TIMEOUT_MS, left) });
      ctx.log(`kin ask: ${text.length} characters in ${Date.now() - started} ms`);
      return { ok: true, text };
    } catch (e) {
      const error = serviceProblem(e);
      const kind = errorKind(error, ERROR.SERVER);
      ctx.log(`kin ask failed (${kind}, try ${attempt}, ${Date.now() - started} ms)`);
      const leftAfterPause = ctx.deadline - Date.now() - reserveMs - ctx.retryAfterMs;
      if (attempt >= 2 || kind === ERROR.MAINTENANCE || leftAfterPause < MIN_ASK_MS) return { ok: false, kind, error };
      await sleepMs(ctx.retryAfterMs);
    }
  }
}

/**
 * @template T
 * @param {Ctx} ctx @param {Who} who @param {string} prompt
 * @param {(text: string) => ({ ok: true } & T) | { ok: false, error: string }} read
 * @param {number} [reserveMs] @param {boolean} [correct] whether an unusable answer gets the correction
 * @returns {Promise<{ ok: true, value: T } | { ok: false, kind: string, error: string }>}
 */
async function askAndRead(ctx, who, prompt, read, reserveMs = RESERVE_MS, correct = true) {
  const first = await ask(ctx, who, prompt, reserveMs);
  if (!first.ok) return first;
  const parsed = read(first.text);
  if (parsed.ok) return { ok: true, value: /** @type {any} */ (parsed) };
  if (!correct) {
    ctx.log(`answer not usable (${first.text.length} characters): no correction this time`);
    return { ok: false, kind: ERROR.ANSWER, error: parsed.error };
  }
  ctx.log(`answer not usable (${first.text.length} characters): asking once more, with a correction`);
  const again = await ask(ctx, who, buildCorrection(prompt), reserveMs);
  const second = again.ok ? read(again.text) : null;
  if (second && second.ok) return { ok: true, value: /** @type {any} */ (second) };
  return { ok: false, kind: ERROR.ANSWER, error: (second || parsed).error };
}

// ---------------------------------------------------------------- saving

/** The saved engine with this run's scene read: its cadence and fingerprint, its reads added to the saved count. */
function mergeScene(saved, mine, base, bodyRead = false) {
  const s = saved.scene;
  const b = base && base.scene;
  const made = mine.scene.readsToday - (b && b.readsDay === mine.scene.readsDay ? b.readsToday : 0);
  const readsToday = (s && s.readsDay === mine.scene.readsDay ? s.readsToday : 0) + Math.max(0, made);
  // Phase 4b: a read whose events changed the body cannot keep them here (the merge keeps the saved body): its
  // fingerprint is not kept either, so the next read sees the chat as new and the events again (the saved stamps
  // and watermark do not have them).
  if (bodyRead) return { ...saved, scene: { ...mine.scene, ring: s ? s.ring : [], readsToday }, lastTurnHash: saved.lastTurnHash };
  return { ...saved, scene: { ...mine.scene, readsToday }, lastTurnHash: mine.lastTurnHash };
}

/** status.json as saved now: unreadable, invalid or gone since the run started, nothing is saved (SaveError). */
async function savedStatus(ctx) {
  try {
    const status = parseStatus(await ctx.kin.get(STATUS_FILE));
    if (ctx.statusExists && !status.exists) throw new InvalidStatusError();
    return status.data;
  } catch (e) {
    throw new SaveError(`status.json could not be read before saving, so nothing was saved: ${fileProblem(e)}.`);
  }
}

async function save(ctx, id, entry, base, { moodOnly = false } = {}) {
  const fresh = await savedStatus(ctx);
  const current = fresh.kins[id];
  const rev = current ? current.rev : 0;
  if (rev !== base.rev) {
    if (!moodOnly || !mergeable(current, entry, base)) {
      ctx.log('another run saved this Kin meanwhile: this run gives way');
      return null;
    }
    // Manual reads may complete at the same checkpoint, but cannot replace another run's body or notes.
    // This run's contact reading is taken into the saved bond (forward only, idempotent), and a relationships note
    // it told is kept with its count, so the next run neither re-tells nor re-counts it. Its scene read (the chat's
    // fingerprint and the cadence) is kept too, with the reads it made added to the day's count.
    const newer = (a, b) => (a && (!b || Date.parse(a.readAt) > Date.parse(b.readAt)) ? a : b);
    let merged = { ...current, mood: entry.mood, contact: newer(entry.contact, current.contact), lastReadAt: entry.lastReadAt, error: entry.error };
    if (merged.engine && entry.engine && entry.engine.scene) merged = { ...merged, engine: mergeScene(merged.engine, entry.engine, base.engine, Boolean(ctx.bodyRead)) };
    merged = withContact(merged, { profile: profileOf(ctx.settings, id), tz: ctx.tz, now: ctx.clock() });
    const told = entry.engine && base.engine && entry.engine.relationshipsNote && entry.engine.relationshipsNote !== base.engine.relationshipsNote ? entry.engine.relationshipsNote : null;
    // Another manual read that told the same note already counted it: not twice.
    const already = told && merged.engine && merged.engine.relationshipsNote && merged.engine.relationshipsNote.key === told.key;
    if (told && merged.engine && !already) {
      merged = { ...merged, tellsToday: merged.tellsToday + Math.max(0, entry.tellsToday - base.tellsToday), engine: { ...merged.engine, relationshipsNote: told } };
    } else if (already && Date.parse(told.at) > Date.parse(merged.engine.relationshipsNote.at)) {
      merged = { ...merged, engine: { ...merged.engine, relationshipsNote: told } }; // the later sending, uncounted
    }
    entry = merged;
  }
  const next = normalizeEntry({
    ...entry,
    readsToday: entry.engine && entry.engine.scene ? entry.engine.scene.readsToday : (entry.readsToday || 0),
    readDiag: (entry.engine && entry.engine.sceneLog && entry.engine.sceneLog.lastReadDiag) || entry.readDiag || null,
    runState: entry.runState || ctx.settings.runMode || 'play',
    rev: rev + 1,
  });
  fresh.kins[id] = next;
  fresh.runVersion = APP_VERSION;
  try { await ctx.kin.put(STATUS_FILE, JSON.stringify(fresh)); } catch (e) { throw new SaveError(`status.json could not be saved: ${serviceProblem(e)}.`); }
  ctx.statusExists = true;
  return next;
}
