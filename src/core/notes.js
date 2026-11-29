// What KinState tells the Kin (spec, sections 1 and 4): only facts that depend on time passed and are about the body
// or the world. Never the mood. One note per theme, sent with `kin tell --key <theme> --ttl <hours>`:
//   [body, 9:05 PM] Hunger: hungry (34) · Thirst: thirsty (38) · Bladder: at the limit (12)
//   [cycle] PMS (day 25 of 28).
// A note goes out when a band changes (within each need's daily cap; Bladder waits 30 minutes between notices and
// speaks only from "Needs to go badly"), and is renewed before it runs out while something is still pressing.
// Whether a newer note with the same key replaces the last one is not confirmed (spec, section 12.1), so each note is
// whole on its own: it lists everything pressing now, not only what changed. Pure: no Node.
import { NEEDS, CYCLE_PHASES, factOf, needOf } from './needs.js';
import { clockText } from './time.js';

export const BODY_KEY = 'body';
export const BODY_TTL_HOURS = 3;
export const CYCLE_KEY = 'cycle';
export const CYCLE_TTL_HOURS = 24;
/** A note still needed is sent again this long before its ttl runs out. */
const RENEW_BEFORE_MIN = 30;
const BLADDER_FROM = 30;
const BLADDER_GRACE_MIN = 30;
export const FINE = 'Fine';

/** What a need says to the Kin now: its band's words, or "Fine". Bladder says nothing above 30. */
export function toldFact(id, value) {
  if (id === 'bladder' && Math.round(value) >= BLADDER_FROM) return FINE;
  return factOf(id, value);
}

/** "Desire a bit high" under the label Desire reads "Desire: a bit high". */
function inNote(id, fact) {
  const label = needOf(id).label.toLowerCase();
  const w = fact.toLowerCase();
  return w.startsWith(`${label} `) ? w.slice(label.length + 1) : w;
}

const older = (at, now, hours) => !at || now.getTime() - Date.parse(at) >= (hours * 60 - RENEW_BEFORE_MIN) * 60000;

/**
 * The body note to send now, or null. `needs` are the Kin's needs as status.json holds them (value, told, the daily
 * count and cap); `note` the last body note sent ({ text, at }). Returns the text, the needs whose change caused it
 * (they count toward their daily cap), and every need whose words changed (all of them are in the note).
 * @param {{ needs: Object<string, import('./state.js').NeedState>, note: { text: string, at: string }|null,
 *   bladderToldAt: string|null, now: Date, tz: string }} input
 * @returns {{ text: string, causes: string[], changed: string[] }|null}
 */
export function bodyNote({ needs, note, bladderToldAt, now, tz }) {
  const facts = NEEDS.filter((n) => needs[n.id]).map((n) => ({
    id: n.id, value: needs[n.id].value, fact: toldFact(n.id, needs[n.id].value), before: needs[n.id].told ? needs[n.id].told.text : FINE,
  }));
  const changed = facts.filter((f) => f.fact !== f.before);
  const causes = changed.filter((f) => {
    const n = needs[f.id];
    if (n.updatesMax !== null && n.updatesToday >= n.updatesMax) return false;
    if (f.id === 'bladder' && f.fact !== FINE && bladderToldAt && now.getTime() - Date.parse(bladderToldAt) < BLADDER_GRACE_MIN * 60000) return false;
    return true;
  });
  const pressing = facts.filter((f) => f.fact !== FINE);
  const renew = Boolean(note) && pressing.length > 0 && older(note.at, now, BODY_TTL_HOURS);
  if (!causes.length && !renew) return null;
  const when = clockText(now, tz);
  const text = pressing.length
    ? `[body, ${when}] ${pressing.map((f) => `${needOf(f.id).label}: ${inNote(f.id, f.fact)} (${Math.round(f.value)})`).join(' · ')}`
    : `[body, ${when}] Nothing pressing: every need is fine.`;
  return { text, causes: causes.map((f) => f.id), changed: changed.map((f) => f.id) };
}

/**
 * The cycle note to send now, or null: when the phase changes, and once a day while in a phase (the day moves on).
 * @param {{ cycle: { phase: string, day: number, length: number }|null, note: { phase: string, at: string }|null, now: Date }} input
 * @returns {{ text: string, phase: string }|null}
 */
export function cycleNote({ cycle, note, now }) {
  if (!cycle) return null;
  const changed = note ? note.phase !== cycle.phase : cycle.phase !== 'none';
  const renew = Boolean(note) && cycle.phase !== 'none' && older(note.at, now, CYCLE_TTL_HOURS);
  if (!changed && !renew) return null;
  const day = `day ${cycle.day} of ${cycle.length}`;
  const text = cycle.phase === 'none'
    ? `[cycle] No period, PMS or fertile window now (${day}).`
    : `[cycle] ${CYCLE_PHASES[cycle.phase]} (${day}).`;
  return { text, phase: cycle.phase };
}
