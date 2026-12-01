// Relationships (spec Subsystem 4, C4.1–C4.4, and the cross rules 4 and 5 of section 12.2): one record per person
// that matters to the Kin (`target`), with affection and trust 0–100, the relationship's type and duration, the
// unresolved hurt, and the body's reflex to a hard blow (the somatic shock). Constants and logic ported from the
// calibrated model of Agent 3 (docs/specs-and-audits/audit/agent3/test_subsystems.mjs,
// testSubsystem4RelationshipsAndSection12).
//
// What runs today (Phase 3d): only the bond with the person (`user`) exists. It cools with absence past the type's
// grace and warms back with talking, only up to where it was before the absence started (no ratchet either way).
// Trust does not move until Phase 4 reads real events from the chat. The gesture, hurt, repair and breakup hooks are
// ported and tested, but nothing in the run calls them yet. Pure: no Node.
import { dayKey } from './time.js';

const H = 3600e3;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const ms = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN);

export const RELATIONSHIP_TYPES = ['acquaintance', 'friend', 'close_friend', 'crush', 'partner', 'married', 'ex', 'family'];
export const DURATIONS = ['new', 'established', 'long_term', 'deep_history'];
export const LOVE_LANGUAGES = ['quality_time', 'words', 'acts_of_service', 'physical_touch', 'gifts'];

/** At most this many targets are kept; the least recently seen goes first (never the person). */
export const MAX_TARGETS = 12;

// ------------------------------------------------------------ the calibrated model's constants

/** How much absence weighs, by type (spec C4.2 "cobrança"). The ex never cools from absence. */
export const NEGLECT_MULT = { acquaintance: 0.3, friend: 0.4, close_friend: 0.4, crush: 1.0, partner: 1.2, married: 1.2, ex: 0, family: 0.3 };
/** Hours of absence before anything cools, by type. */
export const GRACE_HOURS = { partner: 36, married: 36, crush: 48, friend: 120, close_friend: 120, acquaintance: 168, family: 168, ex: Infinity };
export const FORGIVE_REPAIR_KEEP = { forgiving: 0.55, normal: 0.65, 'holds-grudges': 0.80 };
export const FORGIVE_DECAY = { forgiving: 18, normal: 12, 'holds-grudges': 7 };
export const UNREPAIRED_DECAY = { forgiving: 5, normal: 3, 'holds-grudges': 1.5 };
/** Affection lost per day past the grace, before the type and duration multipliers. */
export const NEGLECT_BASE = 1.8;
/** Duration's weight on neglect: a new bond cools fast, a long one is protected (inertia). */
export const DURATION_NEGLECT = { new: 1.4, established: 1.0, long_term: 0.5, deep_history: 0.5 };
/** Love languages on affection gains (spec C4.1). */
export const LOVE_MULT = { primary: 1.6, secondary: 1.3, none: 1.0 };
/** Care or coldness while the Kin is physically vulnerable weighs more (cross rule 4). */
export const VULNERABLE_MULT = 1.4;
export const GESTURE_BASE = { small: 1.5, medium: 3.0, meaningful: 6.0 };
/** Daily caps: affection gained (more while vulnerable) and trust gained. */
export const AFFECTION_CAP = 10;
export const VULNERABLE_AFFECTION_CAP = 14;
export const TRUST_CAP = 4;
export const HURT_AFFECTION = { mild: 3, moderate: 8, severe: 18 };
export const HURT_TRUST = { mild: 4, moderate: 14, severe: 32 };
/**
 * Jealousy sensitivity (spec C4.1): on a jealousy trigger's trust drop only, not on every hurt. The spec's values;
 * the audit model had 0.85 / 1 / 1.25 on every hurt.
 */
export const SENSITIVITY_MULT = { secure: 0.7, normal: 1.0, jealous: 1.4 };
/**
 * Jealousy by type (spec C4.2): romantic jealousy is off between friends and in family; a crush is the most
 * insecure; an ex keeps a residual one only while affection remains (35+, out of the lowest two bands);
 * an acquaintance's is low (0.5: my value, the spec says only "baixo").
 */
export const JEALOUSY_TYPE = { acquaintance: 0.5, friend: 0, close_friend: 0, crush: 1.3, partner: 1.0, married: 1.0, ex: 0.5, family: 0 };
export const EX_JEALOUSY_FROM = 35;
/** A trust drop of this size or more leaves an unresolved hurt. */
export const HURT_FROM_DROP = 10;
export const REPAIR_TRUST = { forgiving: 4.0, normal: 3.0, 'holds-grudges': 1.5 };
/** At most one repair counts per this many hours. */
export const REPAIR_EVERY_H = 24;
/** An unresolved hurt under this severity is gone. */
export const HURT_CLEARS_BELOW = 15;
/** Trust recovery is slower in a long bond after a serious break (spec C4.2: × 0.6 below 60). */
export const LONG_TRUST_RECOVERY = 0.6;

/** Somatic shock (cross rule 5): a trust drop of 20+ or a breakup, in a bond past `new`. */
export const SHOCK_TRUST_DROP = 20;
export const SHOCK_HOURS = 60;
export const SHOCK_COOLDOWN_DAYS = 14;
export const SHOCK = { sleep: 0.85, mental: 0.30, hunger: 0.7, desire: 0.5 };

/** A solid bond lightens Solitude's drain while together in peace with the person. */
export const BOND_COMFORT = 0.6;
/** The person counts as present while their last confirmed message is at most this old. */
export const PRESENT_WITHIN_MIN = 60;

// ------------------------------------------------------------ choices made here (the spec is silent)

/** Talking restores affection lost to absence: points per hour of conversation, × the quality-time love language. */
export const WARMTH_PER_H = 4;
/**
 * Two confirmed messages this close are one conversation: the time between them is talk time. (A reading confirms a
 * newer message only when it is more than READING_TOL_H after the last one, so in an active chat with runs every
 * 15 min one is confirmed every 45 min: 60 keeps the whole chat as talk.)
 */
export const TALK_GAP_MIN = 60;
/** The answers are rounded to the half hour: two implied message times this close are the same message. */
export const READING_TOL_H = 0.5;
/** An answer at or under this is "just now" (active chat). */
export const ACTIVE_H = 0.25;
/** The same answer repeated this long is stuck, not a reading (noise: unknown). */
export const STUCK_AFTER_MIN = 30;
/** ... except "just now" in a long chat, believed for up to this long before it counts as stuck. */
export const ACTIVE_STUCK_H = 3;
/**
 * A Kin cannot be checked against the chat (only it reads the chat), so a misreporting one could fake presence and
 * warmth with "just now" answers. Bound: one conversation credits at most this much talk (and keeps the person
 * "present" only while it is credited), and a new conversation needs a reading that shows the person stopped first:
 * the last confirmed message at least STOP_SEEN_H old and the reading agreeing (no newer message), or "none".
 */
export const CONVERSATION_MAX_H = 2;
/** Readings in a row that must agree (age grown by the time elapsed, within CHAIN_TOL_H) to believe a message. */
export const CHAIN_READINGS = 3;
export const CHAIN_TOL_H = 0.25;
/**
 * Reliability: a slip is a reading no truthful clock explains, even with the half-hour rounding: the last message
 * moving back in time (by more than READING_TOL_H), or a message the previous reading should already have seen.
 * The slip rate is a moving average over about a day of readings (weight NOISE_WEIGHT each), with hysteresis: above
 * NOISE_UNTRUST the Kin's answers prove nothing (no message is believed from them, active chat included, while they
 * still count as readings, so the absence since the last believed contact goes on being known and cools); trusted
 * again only below NOISE_TRUST. A truthful Kin never slips, and one that is off by half an hour now and then stays
 * well under (measured peaks 7.2 % at 1 % of answers off, 11.3 % at 3 %); cheap noise never goes under 13 %. A new
 * Kin starts at NOISE_START (trusted).
 */
export const NOISE_WEIGHT = 1 / 96;
export const NOISE_UNTRUST = 0.12;
export const NOISE_TRUST = 0.08;
export const NOISE_START = 0.05;
export const STOP_SEEN_H = 1;
/** Phase 4a: the chat's fingerprint and last_from_person disagreeing this many times (each this far apart) is doubted. */
export const HASH_DOUBTED = 2;
export const HASH_DOUBT_MAX = 4;
export const HASH_CONFLICT_MIN = 15;
/** "none", or an answer at the edge of the visible chat, dates an unknown contact this long before the reading. */
export const CONTACT_EDGE_H = 48;
/** A conversation's first contact counts as this much talk. */
export const TALK_START_H = 0.25;
/** A day cools only when a contact reading happened in the day that ended (unknown never cools). */
export const CONTACT_FRESH_H = 24;
/** The absence note needs a contact reading this recent. */
export const NOTE_FRESH_H = 2;
/** Initial affection / trust by type (partner as the model's createTarget, crush and family as its scenarios). */
export const SEEDS = {
  acquaintance: [45, 45], friend: [65, 65], close_friend: [78, 75], crush: [68, 58],
  partner: [82, 80], married: [85, 82], ex: [35, 30], family: [75, 75],
};
/** Trust seed by duration: trust is built over time. */
export const TRUST_BY_DURATION = { new: -6, established: 0, long_term: 2, deep_history: 4 };

/** Bands of affection and trust (spec C4.2). */
export const BANDS = [[60, 'solid'], [35, 'cooling'], [15, 'strained'], [0, 'breaking']];
export function bandOf(v) {
  for (const [from, band] of BANDS) if (v >= from) return band;
  return 'breaking';
}
/** The bond's band: the lower of affection and trust. */
export const bondBand = (t) => bandOf(Math.min(t.affection, t.trust));

// ------------------------------------------------------------ targets

/** One id per person however the chat names them (ported from the model): 'user', 'kin:<id>' or 'npc:<name>'. */
export function canonicalTargetId(rawName, isPrimaryUser = false, attachedKins = []) {
  if (isPrimaryUser) return 'user';
  const cleaned = String(rawName || '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .replace(/^(my|her|his|their|the)\s+(sister|brother|mom|mother|dad|father|friend|best friend|close friend|ex|ex-boyfriend|ex-girlfriend|partner|wife|husband|girlfriend|boyfriend|boss|coworker|cousin|roommate)\s+/i, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned || cleaned === 'user' || cleaned === 'you' || cleaned === 'the person') return 'user';
  const kinMatch = attachedKins.find((k) => String(k.name).toLowerCase() === cleaned);
  if (kinMatch) return `kin:${kinMatch.id}`;
  return `npc:${cleaned}`;
}

/** Whole months from one "YYYY-MM-DD" to another. */
function monthsBetween(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

/** The duration on `day` from the profile's `since` (the real calendar); no date: established. */
export function durationOn(since, day) {
  if (!since || !day) return 'established';
  const months = monthsBetween(since, day);
  if (months < 1) return 'new';
  if (months < 12) return 'established';
  if (months < 60) return 'long_term';
  return 'deep_history';
}

const typeOf = (p) => (own(SEEDS, p.relationshipType) ? p.relationshipType : 'friend');
/** What a profile seeds the bond with the person from: re-seeded when it changes. */
export const seedKeyOf = (profile) => `${typeOf(profile)}|${profile.relationshipSince || ''}`;

/** Affection and trust a new bond starts at, by type and duration. */
export function seedValues(type, duration) {
  const [a, t] = own(SEEDS, type) ? SEEDS[type] : SEEDS.friend;
  return { affection: a, trust: clamp(t + (own(TRUST_BY_DURATION, duration) ? TRUST_BY_DURATION[duration] : 0), 0, 100) };
}

/** A new target. */
export function createTarget({ id, name = '', type = 'acquaintance', duration = 'established', at, seedKey = null }) {
  const iso = at.toISOString();
  return {
    id, name, type, duration, seedKey, seededAt: iso, seenAt: iso,
    ...seedValues(type, duration),
    ceiling: null, lastContactAt: null, contactReadAt: null, reading: null, pending: null, talk: null, lastCool: null, noise: null, untrusted: false, goodReading: null,
    hashDoubt: 0, hashConflictAt: null,
    gainDay: null, affectionGain: 0, trustGain: 0,
    unresolvedHurt: null,
  };
}

/** An empty relationships record. */
export const emptyRelationships = () => ({ targets: {}, shock: null });

function copyRel(rel) {
  const r = rel && typeof rel === 'object' ? rel : emptyRelationships();
  const targets = {};
  for (const k of Object.keys(r.targets || {})) {
    const t = r.targets[k];
    targets[k] = { ...t, unresolvedHurt: t.unresolvedHurt ? { ...t.unresolvedHurt } : null, reading: t.reading ? { ...t.reading } : null, goodReading: t.goodReading ? { ...t.goodReading } : null, pending: t.pending ? { ...t.pending } : null, talk: t.talk ? { ...t.talk } : null, lastCool: t.lastCool ? { ...t.lastCool } : null };
  }
  return { targets, shock: r.shock ? { ...r.shock } : null };
}

/** The duration of a target on `day`: the person's from the profile's date, another's as recorded. */
function durationOf(t, profile, day) {
  if (t.id === 'user') return durationOn(profile.relationshipSince || null, day);
  return DURATIONS.indexOf(t.duration) >= 0 ? t.duration : 'established';
}

/** Drops the least recently seen targets past MAX_TARGETS (never the person). Mutates `rel`. */
function evict(rel) {
  const ids = Object.keys(rel.targets);
  if (ids.length <= MAX_TARGETS) return;
  const others = ids.filter((id) => id !== 'user').sort((a, b) => (ms(rel.targets[a].seenAt) || 0) - (ms(rel.targets[b].seenAt) || 0) || (a < b ? -1 : 1));
  for (const id of others.slice(0, ids.length - MAX_TARGETS)) delete rel.targets[id];
}

/**
 * The target `id`, created if missing (another person starts as given), marked as seen now. Returns the new record
 * and the target. Phase 4 calls it when someone appears in a scene.
 */
export function touchTarget(rel, id, { name = '', type = 'acquaintance', duration = 'established', at }) {
  const r = copyRel(rel);
  if (!own(r.targets, id)) r.targets[id] = createTarget({ id, name, type, duration, at });
  r.targets[id].seenAt = at.toISOString();
  evict(r);
  return { rel: r, target: r.targets[id] };
}

/**
 * The record brought to the profile: the bond with the person created on the first run with a Kin, and re-seeded
 * when the person edits the relationship type or the date (affection and trust go back to the seed, the absence
 * ceiling is dropped; the calendar of contact, an unresolved hurt and a shock stay: they are facts, not the seed).
 * A type changed by the story (Phase 4: a breakup) stays until the person edits the profile. Never a note by itself.
 */
export function ensureRelationships(rel, profile, at, tz) {
  const r = copyRel(rel);
  const key = seedKeyOf(profile);
  const type = typeOf(profile);
  const duration = durationOn(profile.relationshipSince || null, dayKey(at, tz));
  const t = own(r.targets, 'user') ? r.targets.user : null;
  if (!t) {
    r.targets.user = createTarget({ id: 'user', type, duration, at, seedKey: key });
  } else if (t.seedKey !== key) {
    r.targets.user = { ...t, type, seedKey: key, seededAt: at.toISOString(), ...seedValues(type, duration), ceiling: null };
  }
  evict(r);
  return r;
}

// ------------------------------------------------------------ daily gains

/** The target's gains reset on a later day; never backward (a contact dated before midnight counts in today's). */
function gainsOn(t, day) {
  if (!t.gainDay || day > t.gainDay) { t.gainDay = day; t.affectionGain = 0; t.trustGain = 0; }
}

/** Raises affection by up to `amount` within today's cap; reaching the absence ceiling drops it. Mutates `t`. */
function addAffection(t, amount, cap) {
  const allowed = Math.max(0, Math.min(amount, cap - t.affectionGain));
  t.affection = round(clamp(t.affection + allowed, 0, 100), 4);
  t.affectionGain = round(t.affectionGain + allowed, 4);
  if (t.ceiling !== null && t.affection >= t.ceiling) t.ceiling = null;
  return allowed;
}

// ------------------------------------------------------------ contact with the person (the mood reading)

/** A confirmed new message from the person at `atMs`: talk warms back toward the ceiling. Mutates `t`. */
function confirmMessage(t, atMs, { profile, tz }) {
  t.pending = null;
  const prevMs = ms(t.lastContactAt);
  const gap = Number.isFinite(prevMs) ? atMs - prevMs : Infinity;
  // A new conversation only after the person was seen to stop; otherwise the message continues the current one,
  // whose credited talk is capped (past it, a message is not believed: no presence, no warmth).
  const fresh = !t.talk || t.talk.stopped;
  const talk = fresh ? { creditH: 0, stopped: false } : { ...t.talk };
  const wantH = !fresh && gap <= TALK_GAP_MIN * 60000 ? gap / H : TALK_START_H;
  const talkH = Math.min(wantH, CONVERSATION_MAX_H - talk.creditH);
  if (!(talkH > 0)) return;
  talk.creditH = round(talk.creditH + talkH, 4);
  t.talk = talk;
  t.lastContactAt = new Date(atMs).toISOString();
  undoCooling(t, atMs);
  if (t.ceiling !== null && t.affection < t.ceiling) {
    gainsOn(t, dayKey(new Date(atMs), tz));
    const raw = WARMTH_PER_H * talkH * loveMult(profile, 'quality_time');
    addAffection(t, Math.min(raw, t.ceiling - t.affection), AFFECTION_CAP);
  }
}

/**
 * A message confirmed now but dated before the last rollover that cooled: had it been confirmed in time, that day
 * would not have cooled (whatever the run's phase around midnight), so the cooling is given back. Mutates `t`.
 */
function undoCooling(t, atMs) {
  const c = t.lastCool;
  if (!c || !(atMs < ms(c.at))) return;
  const type = own(GRACE_HOURS, t.type) ? t.type : 'friend';
  const absent = (ms(c.at) - Math.max(atMs, ms(t.seededAt) || atMs)) / H;
  if (absent > GRACE_HOURS[type]) return;
  t.affection = round(clamp(t.affection + c.amount, 0, 100), 4);
  if (c.ceilingSet || (t.ceiling !== null && t.affection >= t.ceiling)) t.ceiling = null;
  t.lastCool = null;
}

/**
 * The last contact reading (entry.contact, from the mood's `last_from_person`) taken into the bond with the person.
 * Forward only and idempotent (a reading not after the last one taken changes nothing). A reading is an estimate
 * rounded to the half hour, so a new message is believed only when the readings agree with time passing:
 * - "none" (or 48 h and more): no message visible; it only dates an unknown last contact at the edge of the chat
 *   (a lower bound on the absence), never a message.
 * - the same answer repeated for 30 min or more (3 h for "just now") is stuck: noise, an unknown reading (it does not
 *   count as a reading at all, so it cannot keep the absence known either).
 * - a message no later than the last known one (within the half hour of rounding), or one placed before the previous
 *   reading (which would have seen it), is "no new message": the reading still shows the absence goes on.
 * - a newer message after the previous reading is a candidate: it is believed (confirmed) when the next reading
 *   places the message at the same time (within the half hour), or at once when two readings in a row say "just now"
 *   (0.25 h or less, an active chat). An unconfirmed candidate is never a message.
 * A confirmed message is talk: the time since the previous one when they are at most 60 min apart (one
 * conversation), else a conversation's start (15 min). Talk restores affection lost to absence (× the quality-time
 * love language, within the daily cap), never above where it was before the absence started.
 * Phase 4a: a reading marked `same` (the chat's newest message unchanged since the read before) never starts a
 * candidate nor confirms one by "just now": nobody wrote since that read. The fingerprint is only used this way, to
 * refuse: a changed one proves nothing (a Kin can garble it), so it never confirms a message by itself.
 * @param {{ lastAt: string|null, readAt: string|null, none: boolean, same?: boolean }|null} contact
 */
export function absorbContact(rel, contact, { profile, tz }) {
  const r = copyRel(rel);
  const t = own(r.targets, 'user') ? r.targets.user : null;
  if (!t || !contact || !contact.readAt) return r;
  const readMs = ms(contact.readAt);
  if (!Number.isFinite(readMs)) return r;
  const prev = t.reading || null;
  if (prev && readMs <= ms(prev.readAt)) return r;
  const L = ms(t.lastContactAt);
  const lastMs = ms(contact.lastAt);
  const hours = Number.isFinite(lastMs) ? round((readMs - lastMs) / H, 4) : NaN;
  if (contact.none || hours >= CONTACT_EDGE_H) {
    t.reading = { readAt: contact.readAt, hours: null, since: contact.readAt };
    t.pending = null;
    if (t.talk) t.talk = { ...t.talk, stopped: true };
    t.contactReadAt = contact.readAt;
    if (!Number.isFinite(L)) t.lastContactAt = new Date(readMs - CONTACT_EDGE_H * H).toISOString();
    return r;
  }
  if (!(hours >= 0)) return r;
  const prevNum = prev && prev.hours !== null ? prev : null;
  // A gap between readings (a failed read, the app off) never restarts a stuck run of the same answer.
  const since = prevNum && prevNum.hours === hours ? prevNum.since : contact.readAt;
  // The chain: consecutive readings consistent with time passing (each one's age grew by the time elapsed since
  // the previous one, within CHAIN_TOL_H: the same implied message). An honest Kin, read every 15 min with its
  // half-hour rounding, moves its implied message by exactly ±0.25 h, so it keeps the chain.
  const prevMsg = prevNum ? ms(prevNum.readAt) - prevNum.hours * H : NaN;
  const consistent = Number.isFinite(prevMsg) && Math.abs(lastMs - prevMsg) <= CHAIN_TOL_H * H;
  const chain = consistent ? (prevNum.chain || 1) + 1 : 1;
  const chainFrom = consistent ? prevNum.chainFrom || prevNum.readAt : contact.readAt;
  t.reading = { readAt: contact.readAt, hours, since, chain, chainFrom };
  const pending = t.pending || null;
  t.pending = null;
  const stuckMs = readMs - ms(since);
  const tol = READING_TOL_H * H;
  const stuck = hours > ACTIVE_H ? stuckMs >= STUCK_AFTER_MIN * 60000 : stuckMs > ACTIVE_STUCK_H * H;
  // A long chat's "just now" past 3 h is not believed, but it is no slip: an honest Kin says it too.
  // Judged against the last good reading (not just the previous one), so one wrong answer costs one slip, not two
  // (the wrong one, then the return to the truth).
  const good = t.goodReading || null;
  const goodMsg = good ? ms(good.at) : NaN;
  // Three readings in a row agreeing on the message (the chain) overrule the last good one: a reading off by the half
  // hour of rounding, taken as good at the edge of the tolerance, would otherwise make every honest reading after it a
  // slip (Phase 4a: the readings are hours apart when the chat is idle, so nothing corrects it in between).
  const agreed = consistent && chain >= CHAIN_READINGS;
  const slip = (stuck && hours > ACTIVE_H) || (!agreed && Number.isFinite(goodMsg) && (lastMs < goodMsg - tol || (lastMs > goodMsg + tol && lastMs < ms(good.readAt) - tol)));
  if (!slip) t.goodReading = { at: new Date(lastMs).toISOString(), readAt: contact.readAt };
  const noise = round((t.noise == null ? NOISE_START : t.noise) * (1 - NOISE_WEIGHT) + (slip ? NOISE_WEIGHT : 0), 6);
  t.noise = noise;
  if (noise > NOISE_UNTRUST) t.untrusted = true;
  else if (noise < NOISE_TRUST) t.untrusted = false;
  if (stuck) { // noise: not a reading at all
    t.reading = { ...t.reading, chain: 1, chainFrom: contact.readAt };
    return r;
  }
  t.contactReadAt = contact.readAt;
  const refuse = hashRefuses(t, contact, { lastMs, readMs, prevNum, tol });
  if (t.untrusted) return r; // an unreliable Kin: its answers prove no message
  const proven = chain >= CHAIN_READINGS;
  if (Number.isFinite(L) && lastMs <= L + tol) { // the message already known (or older): no new one
    // ... and the person was seen to stop: three readings in a row agree the known message is an hour old.
    if (proven && hours >= STOP_SEEN_H && readMs - L >= STOP_SEEN_H * H && t.talk) t.talk = { ...t.talk, stopped: true };
    return r;
  }
  // An active chat: two readings in a row say "just now" (bounded by the conversation's credit).
  // A reading whose chat fingerprint was seen before (`same`, Phase 4a) shows no new message from anyone, unless the
  // fingerprint is in doubt (hashRefuses): it can confirm a candidate seen earlier or show the person stopped, never
  // start or confirm a newer one.
  const active = !refuse && hours <= ACTIVE_H && prevNum && prevNum.hours <= ACTIVE_H && readMs - ms(prevNum.readAt) <= H;
  if (active) {
    confirmMessage(t, pending && consistent ? ms(pending.at) : lastMs, { profile, tz });
    return r;
  }
  // A conversation past its credit (a real chat longer than 2 h, or a misreporting Kin) does not move the last
  // contact while it goes on. When three readings in a row agree its last message is an hour old, the person
  // stopped: that message is a fact, the last contact catches up to it, and a new conversation can start. A Kin that
  // never shows the person stopping keeps the contact where the credit ran out, so cooling resumes after the grace.
  // Checked before the candidate (Phase 4a, re-review NEW-1): read 30 min to 2 h apart (a long chat past the live
  // reads, or one ending while the Kin sleeps), the candidate is proven only at a reading that already shows the person
  // stopped; confirming it would credit nothing (the credit is spent) and mark the talk stopped, so this catch-up would
  // never run and the contact would stay where the credit ran out.
  const spent = t.talk && !t.talk.stopped && t.talk.creditH >= CONVERSATION_MAX_H;
  if (spent && proven && hours >= STOP_SEEN_H) {
    if (!Number.isFinite(L) || lastMs > L) { t.lastContactAt = new Date(lastMs).toISOString(); undoCooling(t, lastMs); }
    t.talk = { ...t.talk, stopped: true };
    return r;
  }
  // A candidate is believed when three readings in a row (from the candidate's on) agree on its time.
  if (pending && consistent) {
    if (proven && ms(chainFrom) <= ms(pending.readAt)) {
      confirmMessage(t, ms(pending.at), { profile, tz });
      if (hours >= STOP_SEEN_H && t.talk) t.talk = { ...t.talk, stopped: true }; // one message, an hour ago: they left
    } else {
      t.pending = pending;
    }
    return r;
  }
  if (prev && lastMs < ms(prev.readAt) - tol) return r; // the previous reading would have seen it: no new message
  if (refuse) return r; // the chat did not change since the previous read: nothing newer can be in it
  t.pending = { at: new Date(lastMs).toISOString(), readAt: contact.readAt };
  return r;
}

/**
 * Whether the chat's fingerprint refuses a newer message this reading claims (Phase 4a). The fingerprint (`same`: the
 * newest message seen before) and last_from_person (a message newer than the previous reading implied) can disagree:
 * a Kin whose tail never changes (a sign-off, a catchphrase, a stale quote) would otherwise hide every real message.
 * Each disagreement at least HASH_CONFLICT_MIN after the last one adds to a doubt; each reading where they agree takes
 * one off. From HASH_DOUBTED on, the fingerprint refuses nothing (the readings are judged as in 0.8.0: the chain, the
 * slip rate, the conversation's credit). The fingerprint never confirms anything by itself. Mutates `t`.
 */
function hashRefuses(t, contact, { lastMs, readMs, prevNum, tol }) {
  if (!contact.same) return false;
  const prevImplied = prevNum ? ms(prevNum.readAt) - prevNum.hours * H : NaN;
  const known = ms(t.lastContactAt);
  const base = Math.max(Number.isFinite(prevImplied) ? prevImplied : -Infinity, Number.isFinite(known) ? known : -Infinity);
  const claimsNewer = lastMs > base + tol;
  const doubt = t.hashDoubt || 0;
  if (!claimsNewer) { t.hashDoubt = Math.max(0, doubt - 1); return false; }
  const lastConflict = ms(t.hashConflictAt);
  if (!Number.isFinite(lastConflict) || readMs - lastConflict >= HASH_CONFLICT_MIN * 60000) {
    t.hashDoubt = Math.min(HASH_DOUBT_MAX, doubt + 1);
    t.hashConflictAt = contact.readAt;
  }
  return (t.hashDoubt || 0) < HASH_DOUBTED;
}

// ------------------------------------------------------------ the day

/** The floor absence cannot cool affection below (the model's). */
function neglectFloor(type, duration) {
  if (type === 'family') return 50;
  if (duration === 'deep_history') return 45;
  if (duration === 'long_term') return 25;
  return 15;
}

/**
 * Hours of absence known at `atMs`: from the later of the last contact and the (re-)seed, up to the last contact
 * reading (what happened after it is not known). Null when unknown: no contact known, or no reading in the last
 * CONTACT_FRESH_H hours.
 */
export function knownAbsenceH(t, atMs, freshH = CONTACT_FRESH_H) {
  const last = ms(t.lastContactAt);
  const read = ms(t.contactReadAt);
  if (!Number.isFinite(last) || !Number.isFinite(read) || read < atMs - freshH * H) return null;
  const from = Math.max(last, ms(t.seededAt) || last);
  return Math.max(0, (Math.min(atMs, read) - from) / H);
}

/**
 * The daily step at the rollover (engine newDay, after health, cycle and physical), for each target: today's gains
 * start again; absence past the type's grace cools affection (× type × duration, down to a floor; the level before
 * the absence is kept as the ceiling talk can restore to); an unresolved hurt fades by the forgiveness trait. Trust
 * never moves here (until Phase 4: only real events move it). Unknown absence never cools. Pure.
 * @param {{ profile: object, day: string, atMs: number }} input
 */
export function stepRelationshipsDay(rel, { profile, day, atMs }) {
  const r = copyRel(rel);
  const forgive = own(FORGIVE_DECAY, profile.forgiveness) ? profile.forgiveness : 'normal';
  for (const id of Object.keys(r.targets)) {
    const t = r.targets[id];
    gainsOn(t, day);
    t.lastCool = null;
    const type = own(NEGLECT_MULT, t.type) ? t.type : 'friend';
    const duration = durationOf(t, profile, day);
    const absent = knownAbsenceH(t, atMs);
    const mult = NEGLECT_MULT[type];
    if (absent !== null && absent > GRACE_HOURS[type] && mult > 0) {
      const floor = neglectFloor(type, duration);
      if (t.affection > floor) {
        const ceilingSet = t.ceiling === null;
        if (ceilingSet) t.ceiling = t.affection;
        const before = t.affection;
        t.affection = Math.max(floor, round(t.affection - NEGLECT_BASE * mult * DURATION_NEGLECT[duration], 2));
        t.lastCool = { at: new Date(atMs).toISOString(), amount: round(before - t.affection, 4), ceilingSet };
      }
    }
    if (t.unresolvedHurt) {
      const dec = type === 'ex' ? 5 : t.unresolvedHurt.repaired ? FORGIVE_DECAY[forgive] : UNREPAIRED_DECAY[forgive];
      t.unresolvedHurt.severity = round(t.unresolvedHurt.severity - dec, 1);
      if (t.unresolvedHurt.severity < HURT_CLEARS_BELOW) t.unresolvedHurt = null;
    }
  }
  return r;
}

// ------------------------------------------------------------ Phase 4 hooks (ported and tested; not called yet)

/** The love-language weight of a gesture in `language` for this profile. */
export function loveMult(profile, language) {
  if (language && language === profile.loveLanguage) return LOVE_MULT.primary;
  if (language && language === profile.loveLanguage2 && profile.loveLanguage2 !== profile.loveLanguage) return LOVE_MULT.secondary;
  return LOVE_MULT.none;
}
const matchOf = (profile, language) => {
  const m = loveMult(profile, language);
  return m === LOVE_MULT.primary ? 'primary' : m === LOVE_MULT.secondary ? 'secondary' : 'none';
};

/**
 * Whether the Kin is physically vulnerable now (cross rule 4): ill with an infection at its peak (or the flu),
 * period cramps, a late period, or a pregnancy it was told about.
 * @param {{ health?: { condition: string, stage: string }|null, cycle?: object|null }} input
 */
export function vulnerableNow({ health = null, cycle = null } = {}) {
  if (health && (health.condition === 'flu' || ((health.condition === 'cold' || health.condition === 'stomach') && health.stage === 'peak'))) return true;
  if (!cycle) return false;
  if (cycle.phase === 'period' && cycle.cramps > 0) return true;
  if (cycle.phase === 'late') return true;
  return Boolean(cycle.phase === 'pregnant' && cycle.pregnancy && cycle.pregnancy.told);
}

/** Starts the somatic shock at `atMs` unless one started less than 14 days ago. Mutates `r`. */
function startShock(r, atMs) {
  const s = r.shock;
  if (s && Number.isFinite(ms(s.cooldownUntil)) && atMs < ms(s.cooldownUntil)) return false;
  r.shock = {
    until: new Date(atMs + SHOCK_HOURS * H).toISOString(),
    cooldownUntil: new Date(atMs + SHOCK_COOLDOWN_DAYS * 24 * H).toISOString(),
    count: (s ? s.count || 0 : 0) + 1,
  };
  return true;
}

/**
 * A positive gesture toward the Kin (the model's applyGesture): affection by size × love language × vulnerability ×
 * (1 − affection/200), within the daily cap (14 while vulnerable, else 10); trust a little (2.5 × 1.4 when the
 * gesture meets a vulnerable moment in a love language, else 0.8; × 0.6 in a long bond with trust under 60), at most
 * 4 a day, and not while a hurt is unrepaired.
 * @param {{ size?: 'small'|'medium'|'meaningful', language?: string|null, vulnerable?: boolean, at: Date, tz?: string, profile: object }} g
 */
export function applyGesture(rel, id, { size = 'medium', language = null, vulnerable = false, at, tz = 'UTC', profile }) {
  const r = copyRel(rel);
  if (!own(r.targets, id)) return r;
  const t = r.targets[id];
  const day = dayKey(at, tz);
  gainsOn(t, day);
  const match = matchOf(profile, language);
  const base = own(GESTURE_BASE, size) ? GESTURE_BASE[size] : GESTURE_BASE.medium;
  const mVuln = vulnerable ? VULNERABLE_MULT : 1.0;
  const raw = base * LOVE_MULT[match] * mVuln * (1 - 0.5 * (t.affection / 100));
  addAffection(t, raw, vulnerable ? VULNERABLE_AFFECTION_CAP : AFFECTION_CAP);
  advanceContact(t, at);
  if (!t.unresolvedHurt || t.unresolvedHurt.repaired) {
    const duration = durationOf(t, profile, day);
    const mDur = (duration === 'long_term' || duration === 'deep_history') && t.trust < 60 ? LONG_TRUST_RECOVERY : 1.0;
    const rawTrust = (vulnerable && match !== 'none' ? 2.5 * mVuln : 0.8) * mDur;
    const allowed = Math.max(0, Math.min(rawTrust, TRUST_CAP - t.trustGain));
    t.trust = round(clamp(t.trust + allowed, 0, 100), 4);
    t.trustGain = round(t.trustGain + allowed, 4);
  }
  return r;
}

/** A scene with the person (Phase 4) is a contact: the last contact only moves forward. Mutates `t`. */
function advanceContact(t, at) {
  const prev = ms(t.lastContactAt);
  if (!Number.isFinite(prev) || at.getTime() > prev) t.lastContactAt = at.toISOString();
  if (!Number.isFinite(ms(t.seenAt)) || at.getTime() > ms(t.seenAt)) t.seenAt = at.toISOString();
}

/** The jealousy a trigger can stir for this target: the trait × the type (an ex only while affection remains). */
export function jealousyMult(t, profile) {
  const type = own(JEALOUSY_TYPE, t.type) ? t.type : 'friend';
  const byType = type === 'ex' && t.affection < EX_JEALOUSY_FROM ? 0 : JEALOUSY_TYPE[type];
  return byType * (own(SENSITIVITY_MULT, profile.jealousy) ? SENSITIVITY_MULT[profile.jealousy] : 1.0);
}

/**
 * A hurt (lie, disrespect, abandonment; `kind: 'jealousy'` for a jealousy trigger): affection and trust drop by
 * severity, × 1.4 while vulnerable (cross rule 4). A jealousy trigger's trust drop is also × jealousyMult (the trait
 * × the type): where jealousy is off (friends, family), it changes nothing. A drop of 10+ leaves an unresolved hurt
 * (`summary`: the reader's objective words, at most 8); a drop of 20+ in a bond past `new` starts the somatic shock
 * (cross rule 5), at most once per 14 days. The absence ceiling comes down by the hurt's affection drop (the absence
 * loss stays recoverable by talk; the hurt does not).
 * @param {{ kind?: 'hurt'|'jealousy', severity?: 'mild'|'moderate'|'severe', summary?: string, vulnerable?: boolean, at: Date, tz?: string, profile: object }} h
 */
export function applyHurt(rel, id, { kind = 'hurt', severity = 'severe', summary = '', vulnerable = false, at, tz = 'UTC', profile }) {
  const r = copyRel(rel);
  if (!own(r.targets, id)) return r;
  const t = r.targets[id];
  const sev = own(HURT_TRUST, severity) ? severity : 'severe';
  const mVuln = vulnerable ? VULNERABLE_MULT : 1.0;
  const mJealous = kind === 'jealousy' ? jealousyMult(t, profile) : 1.0;
  if (mJealous === 0) return r;
  const dropTrust = HURT_TRUST[sev] * mVuln * mJealous;
  const before = t.affection;
  t.affection = round(clamp(t.affection - HURT_AFFECTION[sev] * mVuln, 0, 100), 4);
  if (t.ceiling !== null) {
    const ceiling = round(Math.max(t.affection, t.ceiling - (before - t.affection)), 4);
    t.ceiling = ceiling > t.affection ? ceiling : null;
  }
  t.trust = round(clamp(t.trust - dropTrust, 0, 100), 4);
  advanceContact(t, at);
  if (dropTrust >= HURT_FROM_DROP) {
    const sevScore = clamp(Math.round(dropTrust * 2.5), 25, 100);
    const prev = t.unresolvedHurt ? t.unresolvedHurt.severity : 0;
    t.unresolvedHurt = { summary: String(summary || '').replace(/\s+/g, ' ').trim().slice(0, 60), severity: Math.max(prev, sevScore), repaired: false, lastRepairAt: null };
  }
  if (dropTrust >= SHOCK_TRUST_DROP && durationOf(t, profile, dayKey(at, tz)) !== 'new') startShock(r, at.getTime());
  return r;
}

/**
 * A genuine repair (a sincere apology and a real change): at most one per 24 h counts. It marks the hurt repaired
 * (it then fades faster), keeps a share of its severity by the forgiveness trait and gives trust back a step.
 * @returns {{ rel: object, counted: boolean }}
 */
export function applyRepair(rel, id, { at, profile }) {
  const r = copyRel(rel);
  const t = own(r.targets, id) ? r.targets[id] : null;
  if (!t || !t.unresolvedHurt) return { rel: r, counted: false };
  const last = ms(t.unresolvedHurt.lastRepairAt);
  if (Number.isFinite(last) && at.getTime() - last < REPAIR_EVERY_H * H) return { rel: r, counted: false };
  const trait = own(FORGIVE_REPAIR_KEEP, profile.forgiveness) ? profile.forgiveness : 'normal';
  t.unresolvedHurt.repaired = true;
  t.unresolvedHurt.lastRepairAt = at.toISOString();
  t.unresolvedHurt.severity = round(t.unresolvedHurt.severity * FORGIVE_REPAIR_KEEP[trait], 1);
  t.trust = round(clamp(t.trust + REPAIR_TRUST[trait], 0, 100), 4);
  return { rel: r, counted: true };
}

/** A breakup told in the story: the target becomes an ex; in a bond past `new`, the somatic shock (cross rule 5). */
export function applyBreakup(rel, id, { at, tz = 'UTC', profile }) {
  const r = copyRel(rel);
  if (!own(r.targets, id)) return r;
  const t = r.targets[id];
  const duration = durationOf(t, profile, dayKey(at, tz));
  t.type = 'ex';
  t.ceiling = null;
  t.seenAt = at.toISOString();
  if (duration !== 'new') startShock(r, at.getTime());
  return r;
}

// ------------------------------------------------------------ what the engine and the screen read

/** Whether the somatic shock holds at `atMs`. */
export function shockActive(rel, atMs) {
  return Boolean(rel && rel.shock && atMs < ms(rel.shock.until));
}

/**
 * Whether the bond with the person is solid (affection and trust 60+) and the person is here: a message from them in
 * the last 45 min. The Solitude comfort of a solid bond needs both.
 */
export function closeBondPresent(rel, atMs) {
  const t = rel && rel.targets && own(rel.targets, 'user') ? rel.targets.user : null;
  if (!t || bondBand(t) !== 'solid') return false;
  const last = ms(t.lastContactAt);
  return Number.isFinite(last) && last <= atMs && atMs - last <= PRESENT_WITHIN_MIN * 60000;
}

/** Days without a message from the person, when it is a relevant fact now (past the type's grace, read recently). */
export function quietDays(t, nowMs) {
  if (t.pending) return null; // the latest reading shows a message not yet confirmed: the person may be back
  const type = own(GRACE_HOURS, t.type) ? t.type : 'friend';
  const absent = knownAbsenceH(t, nowMs, NOTE_FRESH_H);
  if (absent === null || !(absent > GRACE_HOURS[type])) return null;
  return Math.max(1, Math.floor((nowMs - ms(t.lastContactAt)) / (24 * H)));
}

/**
 * The bond with the person as status.json keeps it for the screen and the note: type, duration, the numbers and the
 * band (for the person only: never told to the Kin), the days without a message when relevant, and whether a shock
 * or an unresolved hurt holds.
 * @returns {import('./state.js').RelationshipEntry|null}
 */
export function relationshipEntry(rel, profile, now, tz) {
  const t = rel && rel.targets && own(rel.targets, 'user') ? rel.targets.user : null;
  if (!t) return null;
  return {
    type: own(SEEDS, t.type) ? t.type : 'friend',
    duration: durationOn(profile.relationshipSince || null, dayKey(now, tz)),
    affection: Math.round(t.affection),
    trust: Math.round(t.trust),
    band: bondBand(t),
    quietDays: quietDays(t, now.getTime()),
    shock: shockActive(rel, now.getTime()),
    hurt: Boolean(t.unresolvedHurt),
  };
}
