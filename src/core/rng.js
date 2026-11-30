// Deterministic randomness for the daily draws: the same Kin on the same day always draws the same numbers, however
// many runs, updates or harness replays happen that day. Pure: no Node, no Math.random.

/** FNV-1a, 32 bits, of a string's UTF-16 code units. */
export function fnv1a(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small seeded generator of numbers in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The generator of one Kin's daily draw for one subsystem: `${kinId}:${day}:${topic}`. */
export function dailyRng(kinId, day, topic) {
  return mulberry32(fnv1a(`${kinId}:${day}:${topic}`));
}
