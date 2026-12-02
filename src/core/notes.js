// What KinState tells the Kin: only facts that depend on time passed and are about the body or the world. Never the mood.
// One note per theme, sent with `kin tell --key <theme> --ttl <hours>`:
//   [body, 9:05 PM] Bladder: at the limit (12) · Hunger: hungry (34, last ate 4 h ago)
//   [cycle] Period, day 1: heavy flow, cramps.
//   [health] A cold (day 2 of 4), at its peak: runny nose, blocked nose, sneezing, low energy.
//   [physical] Sore muscles from a hard workout.
//   [relationships] Haven't spoken with the person in 5 days.
// Pure: no Node.
import { NEEDS, CONDITIONS, isCondition, ALCOHOL_NOTES, alcoholStateOf, bandOf, bandWithHysteresis, factOf, needOf, uiVal } from './needs.js';
import { isHungover, interactionPhase } from './engine.js';
import { clockText } from './time.js';

export const BODY_KEY = 'body';
export const BODY_TTL_HOURS = 3;
export const AWAY_KEY = 'away';
export const AWAY_TTL_HOURS = 4;
export const NOTE_MAX_CHARS = 1000;
export const INITIATIVE_CUE = 'You can act on this naturally in the scene or mention it if it fits.';
/** Plan B (no tombstones): short, and sent again while it still holds, so a phase that ended lapses within 6 h. */
export const CYCLE_KEY = 'cycle';
export const CYCLE_TTL_HOURS = 6;
/** Short, and sent again while still ill, so a cured illness lapses within 2 h without a clearing note. */
export const HEALTH_KEY = 'health';
export const HEALTH_TTL_HOURS = 2;
/** Plan B, like the cycle: short, sent again while it holds; a long-term change is told for 24 h, then lapses. */
export const PHYSICAL_KEY = 'physical';
export const PHYSICAL_TTL_HOURS = 4;
/** Plan B, like the others: short, sent again while it holds; when the person writes again it lapses within 3 h. */
export const RELATIONSHIPS_KEY = 'relationships';
export const RELATIONSHIPS_TTL_HOURS = 3;
/** A note still needed is sent again this long before its ttl runs out. */
const RENEW_BEFORE_MIN = 30;
const BLADDER_FROM = 30;
const BLADDER_GRACE_MIN = 30;
export const FINE = 'Fine';

const RANK = { ok: 0, mild: 1, moderate: 2, strong: 3 };
const PRIMARY_NEEDS = new Set(['hunger', 'thirst', 'energy', 'bladder']);
const SECONDARY_NEEDS = new Set(['fun', 'social', 'solitude', 'desire']);
const ALCOHOL_RANK = { 'Very drunk': 3, Drunk: 3, Hungover: 2, Tipsy: 2, Buzzed: 1, Fine: 0 };

/** Canonical state key for Hygiene, unifying value bands with soilState ('clean' | 'sweaty' | 'dirty'). */
export function hygieneFact(value, soilState = 'clean', band = bandOf(value)) {
  if (band === 'strong') return 'Smelly';
  if (band === 'moderate') return soilState === 'sweaty' ? 'Feeling dirty and sweaty' : 'Feeling dirty';
  if (soilState === 'dirty') return 'Got dirty, needs to wash up';
  if (soilState === 'sweaty') return 'Sweaty from exertion';
  return band === 'mild' ? 'Needs a shower' : FINE;
}

/**
 * Canonical state key for one need (stored in `needs[id].told.text` without dynamic timestamps).
 * `band` is the need's band with hysteresis (the value's own band when not given). Bladder is silent at 30 and above.
 */
export function toldFact(id, value, engine = null, now = null, band = bandOf(value)) {
  const r = uiVal(value);
  if (id === 'bladder') return r >= BLADDER_FROM ? FINE : factOf(id, value, band);
  if (id === 'hygiene') return hygieneFact(value, (engine && engine.soilState) || 'clean', band);
  if (id === 'hunger' && band === 'ok' && engine && engine.stuffedUntil && now && now.getTime() < Date.parse(engine.stuffedUntil)) {
    return 'Uncomfortably full';
  }
  return factOf(id, value, band);
}

/** Severity rank (0..3) of a canonical need fact. */
export function factRank(id, fact, value) {
  if (!fact || fact === FINE) return 0;
  if (id === 'hunger' && fact === 'Uncomfortably full') return 1;
  if (id === 'hygiene' && (fact === 'Sweaty from exertion' || fact === 'Got dirty, needs to wash up')) return 1;
  if (id === 'hygiene' && fact === 'Feeling dirty and sweaty') return 2; // the moderate band, also inside its deadband
  const need = needOf(id);
  const idx = need ? need.facts.indexOf(fact) : -1;
  if (idx >= 0) return idx + 1;
  return RANK[bandOf(value)] || 0;
}

/** "Desire a bit high" under the label Desire reads "Desire: a bit high". */
function inNote(id, fact) {
  const label = needOf(id).label.toLowerCase();
  const w = fact.toLowerCase();
  return w.startsWith(`${label} `) ? w.slice(label.length + 1) : w;
}

function hoursAgoWhole(iso, now) {
  if (!iso || !now) return null;
  const h = Math.round((now.getTime() - Date.parse(iso)) / 3600e3);
  return Number.isFinite(h) && h >= 1 ? h : null;
}

/** Formats one pressing need for the outgoing [body] string (Perceived State Only: no raw internal numbers). */
function formatPressingItem(f, engine, now) {
  const label = needOf(f.id).label;
  const words = inNote(f.id, f.fact);
  const v = uiVal(f.value);
  if (f.id === 'hunger') {
    if (f.fact === 'Uncomfortably full') return `${label}: ${words} (ate a heavy meal recently)`;
    const h = hoursAgoWhole(engine && engine.lastMealAt, now);
    return h ? `${label}: ${words} (last ate ${h} h ago)` : `${label}: ${words}`;
  }
  if (f.id === 'thirst') {
    const h = hoursAgoWhole(engine && engine.lastDrinkAt, now);
    return h ? `${label}: ${words} (last drank ${h} h ago)` : `${label}: ${words}`;
  }
  if (f.id === 'energy') {
    const h = hoursAgoWhole(engine && engine.awakeSince, now);
    if (h && f.rank === 2 && engine && engine.lastSleepHours != null && engine.lastSleepHours < 7) {
      const slept = Math.round(engine.lastSleepHours * 10) / 10;
      return `${label}: ${words} (awake ${h} h, slept ${slept} h last night)`;
    }
    return h ? `${label}: ${words} (awake ${h} h)` : `${label}: ${words}`;
  }
  if (f.id === 'hygiene') {
    if (v >= 50) return `${label}: ${words}`;
    const h = hoursAgoWhole(engine && engine.lastShowerAt, now);
    return h ? `${label}: ${words} (last showered ${h} h ago)` : `${label}: ${words}`;
  }
  if (f.id === 'social') {
    const h = hoursAgoWhole(engine && engine.lastSocialAt, now);
    return h ? `${label}: ${words} (alone for ${h} h)` : `${label}: ${words}`;
  }
  return `${label}: ${words}`;
}

const older = (at, now, hours) => !at || now.getTime() - Date.parse(at) >= (hours * 60 - RENEW_BEFORE_MIN) * 60000;
/** Whether a note told at `at`, alive `hours`, is due for its renewal (RENEW_BEFORE_MIN before it lapses). */
export const renewalDue = (at, now, hours) => older(at, now, hours);

/**
 * The body note to send now, or null.
 * `holdWorse` (Phase 4a, a start with no scene read while the chat is idle): a need whose fact got worse and is not
 * urgent (rank 3) keeps the fact told before, as at the daily cap: the person may have come back and changed it, so
 * it waits for the read. What time alone does (a fact easing, alcohol wearing off, fullness ending, the hours in the
 * text moving on) and the urgent facts still go, and a renewal carries the current text, never a stale one.
 * @param {{ needs: Object<string, import('./state.js').NeedState>, note: { text: string, at: string }|null,
 *   bladderToldAt: string|null, engine?: Partial<import('./state.js').Engine>|null, now: Date, tz: string,
 *   holdWorse?: boolean }} input
 * @returns {{ text: string, causes: string[], changed: string[], toldFacts: Object<string, string>,
 *   nextRanks: Object<string, number>, alcoholTold: string, asleepNote?: boolean }|null}
 */
export function bodyNote({ needs, note, bladderToldAt, engine = null, now, tz, holdWorse = false }) {
  const when = clockText(now, tz);
  const wasAsleepNote = Boolean(note && note.text && note.text.includes('Currently asleep'));

  // Sleep pause: pause non-bladder needs without touching their told/updatesToday, while allowing urgent bladder (< 15) through
  if (engine && engine.asleep) {
    const since = engine.sleepSince ? clockText(new Date(engine.sleepSince), tz) : when;
    const bSt = needs.bladder || null;
    const prevB = bSt && bSt.told ? bSt.told.text : FINE;
    const prevRank = bSt ? (bSt.lastChargedRank || 0) : 0;
    let nextB = prevB;
    if (bSt && uiVal(bSt.value) < 15) {
      const inGrace = Boolean(bladderToldAt) && now.getTime() - Date.parse(bladderToldAt) < BLADDER_GRACE_MIN * 60000;
      const needsCharge = 3 > prevRank;
      const atCap = bSt.updatesMax !== null && bSt.updatesToday >= bSt.updatesMax;
      const emergency = bSt.updatesMax !== null && bSt.updatesToday <= bSt.updatesMax;
      if (!inGrace && !(needsCharge && atCap && !emergency)) nextB = 'At the limit';
    } else if (prevB === 'At the limit') {
      nextB = FINE;
    }
    const urgentBladder = Boolean(bSt && uiVal(bSt.value) < 15 && nextB === 'At the limit');
    const bladderChanged = Boolean(bSt && nextB !== prevB);
    if (wasAsleepNote && !bladderChanged && !older(note.at, now, BODY_TTL_HOURS)) return null;

    const rawText = urgentBladder
      ? `[body, ${when}] Currently asleep (since ${since}) · ${formatPressingItem({ id: 'bladder', value: bSt.value, fact: 'At the limit', rank: 3 }, engine, now)} · ${INITIATIVE_CUE}`
      : `[body, ${when}] Currently asleep (since ${since}).`;
    const text = rawText.length > NOTE_MAX_CHARS ? rawText.slice(0, NOTE_MAX_CHARS) : rawText;
    const chargesBladder = bladderChanged && nextB === 'At the limit' && 3 > prevRank;
    return {
      text,
      causes: chargesBladder ? ['bladder'] : [],
      changed: bladderChanged ? ['bladder'] : [],
      toldFacts: bladderChanged ? { bladder: nextB } : {},
      nextRanks: bladderChanged ? { bladder: nextB === FINE ? 0 : 3 } : {},
      alcoholTold: engine.alcoholTold || FINE,
      asleepNote: true,
    };
  }

  // The band with hysteresis from the one kept in status.json (none kept: the value's own band).
  const bands = {};
  for (const id of Object.keys(needs)) bands[id] = bandWithHysteresis(needs[id].value, needs[id].band || 'ok');
  // Maslow physiological priority: any primary need in strong (0–14) hides mild secondary needs
  const hasStrongPrimary = [...PRIMARY_NEEDS].some((id) => needs[id] && bands[id] === 'strong');
  // Mid-conversation, a mild "wants company" is not true; the stronger bands still are.
  const inConversation = Boolean(engine && interactionPhase(engine, now.getTime()) === 'active');

  const items = NEEDS.filter((n) => needs[n.id]).map((n) => {
    const st = needs[n.id];
    const before = st.told ? st.told.text : FINE;
    const prevRank = st.lastChargedRank || 0;
    const rawFact = toldFact(n.id, st.value, engine, now, bands[n.id]);
    const rawRank = factRank(n.id, rawFact, st.value);

    // Bladder 30m grace: freeze visible key to `before` while within grace and not recovering to FINE
    const inGrace = n.id === 'bladder' && rawFact !== FINE && Boolean(bladderToldAt)
      && now.getTime() - Date.parse(bladderToldAt) < BLADDER_GRACE_MIN * 60000;

    let fact = inGrace ? before : rawFact;
    let rank = inGrace ? factRank(n.id, before, st.value) : rawRank;
    let maslowSuppressed = false;
    if (rank === 1 && ((hasStrongPrimary && SECONDARY_NEEDS.has(n.id)) || (n.id === 'social' && inConversation))) {
      fact = FINE;
      rank = 0;
      maslowSuppressed = true;
    }

    // Returning to FINE never costs updatesToday and is never blocked by updatesMax. The first entry into the strong
    // band past the cap still goes out once a day: updatesToday above updatesMax marks that it already did.
    const needsCharge = fact !== FINE && rank > prevRank;
    const atCap = st.updatesMax !== null && st.updatesToday >= st.updatesMax;
    const emergency = rank === 3 && prevRank < 3 && st.updatesMax !== null && st.updatesToday <= st.updatesMax;
    if (needsCharge && atCap && !emergency) {
      fact = before;
      rank = factRank(n.id, before, st.value);
    }
    if (holdWorse && fact !== FINE && rank < 3 && rank > factRank(n.id, before, st.value)) {
      fact = before;
      rank = factRank(n.id, before, st.value);
    }

    const didChange = fact !== before;
    const triggers = didChange && !maslowSuppressed;
    const charges = triggers && needsCharge;
    const nextRank = maslowSuppressed ? prevRank : (fact === FINE ? 0 : rank);

    return { id: n.id, value: st.value, fact, rank, before, didChange, triggers, charges, nextRank };
  });

  const hungover = Boolean(engine && isHungover(engine, now.getTime()));
  const alcoholNow = engine ? alcoholStateOf(engine.alcoholUnits || 0, hungover) : FINE;
  const alcoholBefore = (engine && engine.alcoholTold) || FINE;
  const alcoholChanged = alcoholNow !== alcoholBefore;

  const changed = items.filter((f) => f.didChange);
  const causes = items.filter((f) => f.charges);
  const anyTrigger = items.some((f) => f.triggers) || alcoholChanged || wasAsleepNote;

  const pressingEntries = items.filter((f) => f.fact !== FINE).map((f) => ({
    rank: f.rank,
    str: formatPressingItem(f, engine, now),
  }));
  if (alcoholNow !== FINE && ALCOHOL_NOTES[alcoholNow]) {
    pressingEntries.push({ rank: ALCOHOL_RANK[alcoholNow] || 1, str: `Alcohol: ${ALCOHOL_NOTES[alcoholNow]}` });
  }
  // Maslow sorting: strong (3) -> moderate (2) -> mild (1), preserving NEEDS order within each tier
  pressingEntries.sort((a, b) => b.rank - a.rank);

  const renew = Boolean(note) && pressingEntries.length > 0 && older(note.at, now, BODY_TTL_HOURS);
  if (!anyTrigger && !renew) return null;

  const toldFacts = {};
  const nextRanks = {};
  for (const f of changed) {
    toldFacts[f.id] = f.fact;
    nextRanks[f.id] = f.nextRank;
  }

  if (!pressingEntries.length) {
    return {
      text: '',
      revoke: true,
      ttl: 0,
      causes: [],
      changed: changed.map((f) => f.id),
      toldFacts,
      nextRanks,
      alcoholTold: alcoholNow,
    };
  }

  let text = `[body, ${when}] ${pressingEntries.map((p) => p.str).join(' · ')}`;
  if (pressingEntries.some((p) => p.rank >= 2)) text = `${text} · ${INITIATIVE_CUE}`;
  if (text.length > NOTE_MAX_CHARS) text = text.slice(0, NOTE_MAX_CHARS);

  return {
    text,
    causes: causes.map((f) => f.id),
    changed: changed.map((f) => f.id),
    toldFacts,
    nextRanks,
    alcoholTold: alcoholNow,
  };
}

function awayClause(item) {
  const w = String((item && item.what) || '').replace(/\s+/g, ' ').trim();
  if (!w) return '';
  return w.charAt(0).toLowerCase() + w.slice(1).replace(/[.]+$/, '');
}

/**
 * Concise [away, <time>] note sent on first return to active chat after autonomous offscreen activity.
 * @param {{ away: import('./state.js').Away|null, now: Date, tz: string }} input
 * @returns {{ text: string }|null}
 */
export function awayNote({ away, now, tz }) {
  if (!away || away.toldAt || !Array.isArray(away.items) || !away.items.length) return null;
  const nonBathroom = away.items.filter((x) => x && x.kind !== 'bathroom' && x.what);
  const source = nonBathroom.length ? nonBathroom : away.items;
  const picked = [];
  const seen = new Set();
  for (let i = source.length - 1; i >= 0 && picked.length < 5; i -= 1) {
    const item = source[i];
    const clause = awayClause(item);
    const key = `${item.kind || 'other'}:${clause}`;
    if (!clause || seen.has(key)) continue;
    seen.add(key);
    picked.unshift(clause);
  }
  if (!picked.length) return null;
  const when = clockText(now, tz);
  let text = `[away, ${when}] While away: ${picked.join(', ')}.`;
  if (text.length > NOTE_MAX_CHARS) text = `${text.slice(0, NOTE_MAX_CHARS - 1).trimEnd()}.`;
  return { text };
}

const TRIMESTER_WORDS = ['', 'first', 'second', 'third'];
/** What each trimester does to the body, in fixed words (spec C1.4). */
export const PREGNANCY_SYMPTOMS = [
  '',
  'tiredness, morning nausea, frequent bathroom trips',
  'steadier energy, a bigger appetite',
  'a heavy belly, tires quickly, frequent bathroom trips, harder to sleep well',
];

/**
 * The [cycle] note's words for the cycle now, or null when there is nothing to tell (no phase, or a cycle that is
 * off). Fixed words only, facts about the body or the calendar; the fertile days are a calendar reference, a
 * pregnancy is only named once it is told (a test in a scene, or 21 days late), and labor is only that it started.
 * @param {import('./state.js').CycleEntry|null} cycle
 */
export function cycleText(cycle) {
  if (!cycle) return null;
  const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
  switch (cycle.phase) {
    case 'period': {
      if (cycle.flow !== 'heavy') return `[cycle] Period, day ${cycle.day}: lighter flow.`;
      const cramps = cycle.cramps === 2 ? ', strong cramps' : cycle.cramps === 1 ? ', cramps' : '';
      return `[cycle] Period, day ${cycle.day}: heavy flow${cramps}.`;
    }
    case 'fertile': return '[cycle] Mid-cycle: fertile days on the calendar.';
    case 'pms': return '[cycle] Period due in a few days.';
    case 'late': {
      const signs = cycle.pregnancy && cycle.pregnancy.week >= 5 ? '; some queasiness and tiredness lately' : '';
      return `[cycle] Period is ${days(cycle.late)} late${signs}.`;
    }
    case 'pregnant': {
      const p = cycle.pregnancy;
      if (!p || !p.told) return null;
      return `[cycle] Pregnant, week ${p.week} (${TRIMESTER_WORDS[p.trimester]} trimester): ${PREGNANCY_SYMPTOMS[p.trimester]}.`;
    }
    case 'labor': return '[cycle] Contractions have started.';
    case 'postpartum': return `[cycle] Postpartum, week ${cycle.postpartumWeek} of 6: recovering after giving birth, no period yet.`;
    default: return null;
  }
}

/**
 * The cycle note to send now, or null: when its words change, and again 30 min before the 6 h ttl runs out while it
 * still holds. Nothing in no phase: the last note lapses by itself (no tombstone).
 * `changed` is false for a renewal of the same note (it does not count as a new note in tellsToday).
 * @param {{ cycle: import('./state.js').CycleEntry|null, note: { key: string, at: string }|null, now: Date }} input
 * @returns {{ text: string, key: string, changed: boolean }|null}
 */
export function cycleNote({ cycle, note, now }) {
  const text = cycleText(cycle);
  if (!text) return null;
  const changed = !note || note.key !== text;
  if (!changed && !older(note.at, now, CYCLE_TTL_HOURS)) return null;
  return { text, key: text, changed };
}

/** Objective physical symptoms only, in fixed words, by condition and stage. Never a feeling or a mood. */
export const HEALTH_SYMPTOMS = {
  cold: { start: 'scratchy throat, sneezing', peak: 'runny nose, blocked nose, sneezing, low energy', recovery: 'lingering cough, a slightly blocked nose' },
  flu: { start: 'chills, aching muscles', peak: 'fever, body aches, exhaustion, little appetite', recovery: 'tiredness, a lingering cough' },
  stomach: { start: 'a queasy stomach', peak: 'nausea, stomach cramps, frequent bathroom trips, little appetite', recovery: 'a sensitive stomach' },
  allergy: { start: 'itchy eyes, sneezing', peak: 'itchy watery eyes, sneezing, runny nose', recovery: 'mild sneezing' },
  headache: { start: 'a dull headache', peak: 'a pounding headache, sensitive to light and noise', recovery: 'a fading headache' },
};
const HEALTH_STAGE_WORDS = { start: 'starting', peak: 'at its peak', recovery: 'getting better' };

/** "[health] A cold (day 2 of 4), at its peak: runny nose, ..." — an illness of hours has no day. Null for no illness. */
export function healthText(health) {
  if (!health || !isCondition(health.condition)) return null;
  const days = health.days > 1 ? ` (day ${health.day} of ${health.days})` : '';
  const stage = Object.prototype.hasOwnProperty.call(HEALTH_STAGE_WORDS, health.stage) ? health.stage : 'peak';
  const symptoms = HEALTH_SYMPTOMS[health.condition][stage];
  return `[health] ${CONDITIONS[health.condition]}${days}, ${HEALTH_STAGE_WORDS[stage]}: ${symptoms}.`;
}

/**
 * The health note to send now, or null: only while ill, when the condition, stage or day changes, and again 30 min
 * before the 2 h ttl runs out. Healthy: nothing is sent (the last note lapses by itself).
 * @param {{ health: import('./state.js').Health|null, note: { key: string, at: string }|null, now: Date }} input
 * `changed` is false for a renewal of the same note (it does not count as a new note in tellsToday).
 * @returns {{ text: string, key: string, changed: boolean }|null}
 */
export function healthNote({ health, note, now }) {
  const text = healthText(health);
  if (!text) return null;
  const key = `${health.condition}:${health.stage}:${health.day}`;
  const changed = !note || note.key !== key;
  if (!changed && !older(note.at, now, HEALTH_TTL_HOURS)) return null;
  return { text, key, changed };
}

/** The [physical] note's sentences, in fixed words: the short states, then the long-term changes. */
export const PHYSICAL_PHRASES = {
  sore: 'Sore muscles from a hard workout.',
  stiff: 'Stiff from days without a walk or any exercise.',
  looser: 'Clothes fit a bit looser than a few weeks ago.',
  tighter: 'Clothes fit a bit tighter than a few weeks ago.',
  toned: 'Noticeably more toned than a few weeks ago.',
  less_toned: 'Noticeably less toned than a few weeks ago.',
  fitter: 'Noticeably fitter than a few weeks ago.',
  less_fit: 'Noticeably less fit than a few weeks ago.',
};

/**
 * "[physical] Sore muscles from a hard workout. Clothes fit a bit looser than a few weeks ago." or null when there is
 * nothing relevant: an ordinary day says nothing (spec 12.2, rule 6).
 * @param {import('./state.js').PhysicalEntry|null} physical
 */
export function physicalText(physical) {
  if (!physical) return null;
  const parts = [];
  if (physical.sore) parts.push(PHYSICAL_PHRASES.sore);
  if (physical.stiff) parts.push(PHYSICAL_PHRASES.stiff);
  for (const d of physical.trend || []) if (Object.prototype.hasOwnProperty.call(PHYSICAL_PHRASES, d) && d !== 'sore' && d !== 'stiff') parts.push(PHYSICAL_PHRASES[d]);
  return parts.length ? `[physical] ${parts.join(' ')}` : null;
}

/**
 * The physical note to send now, or null: when its words change, and again 30 min before the 4 h ttl runs out while
 * it still holds. Nothing to tell: the last note lapses by itself (no tombstone).
 * `changed` is false for a renewal of the same note (it does not count as a new note in tellsToday).
 * @param {{ physical: import('./state.js').PhysicalEntry|null, note: { key: string, at: string }|null, now: Date }} input
 * @returns {{ text: string, key: string, changed: boolean }|null}
 */
export function physicalNote({ physical, note, now }) {
  const text = physicalText(physical);
  if (!text) return null;
  const changed = !note || note.key !== text;
  if (!changed && !older(note.at, now, PHYSICAL_TTL_HOURS)) return null;
  return { text, key: text, changed };
}

/**
 * The [relationships] note's sentences, in fixed words: facts only (spec C4.4 and section 1), never a feeling or the
 * state of the bond. Today only the calendar of absence, once it is past the type's grace (relationships.js
 * quietDays); the person is "the person", as in every question to the Kin (no display name is known).
 */
export const RELATIONSHIPS_PHRASES = {
  oneDay: "Haven't spoken with the person in over a day.",
  days: (n) => `Haven't spoken with the person in ${n} days.`,
};

/**
 * "[relationships] Haven't spoken with the person in 5 days." or null: an ordinary day says nothing (spec 12.2, rule
 * 6), whatever the band. Phase 4 adds its facts here (an unresolved hurt's objective summary) for a bond under 60.
 * @param {import('./state.js').RelationshipEntry|null} rel
 */
export function relationshipsText(rel) {
  if (!rel) return null;
  const parts = [];
  if (rel.quietDays) parts.push(rel.quietDays === 1 ? RELATIONSHIPS_PHRASES.oneDay : RELATIONSHIPS_PHRASES.days(rel.quietDays));
  return parts.length ? `[relationships] ${parts.join(' ')}` : null;
}

/**
 * The relationships note to send now, or null: when its words change, and again 30 min before the 3 h ttl runs out
 * while it still holds. Nothing to tell: the last note lapses by itself (no tombstone).
 * `changed` is false for a renewal of the same note (it does not count as a new note in tellsToday).
 * @param {{ relationship: import('./state.js').RelationshipEntry|null, note: { key: string, at: string }|null, now: Date }} input
 * @returns {{ text: string, key: string, changed: boolean }|null}
 */
export function relationshipsNote({ relationship, note, now }) {
  const text = relationshipsText(relationship);
  if (!text) return null;
  const changed = !note || note.key !== text;
  if (!changed && !older(note.at, now, RELATIONSHIPS_TTL_HOURS)) return null;
  return { text, key: text, changed };
}
