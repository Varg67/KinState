// Scenes for the dev harness (npm start): what the run (still to come) would have written. Each scene builds the two
// files and the attached Kins for a given "now", so relative times ("40 minutes ago") always read right.
// The numbers of the rough day are the ones of the canvas and of the spec: they add up from screen to screen.

const MIN = 60000;

/** @param {number} now */
function clockFor(now) {
  return {
    ago: (min) => new Date(now - min * MIN).toISOString(),
    ahead: (min) => new Date(now + min * MIN).toISOString(),
    day: (daysAgo) => new Date(now - daysAgo * 1440 * MIN).toISOString().slice(0, 10),
  };
}

const need = (value, rate, factors, extra = {}) => ({
  value, rate, factors: factors.map(([label, v]) => ({ label, value: v })),
  next: null, recent: [], told: null, updatesToday: 0, updatesMax: null, ...extra,
});

/** Bianca's rough day: a cold, PMS, a late lunch, a skipped bathroom while chatting with you. */
function roughDay(now) {
  const t = clockFor(now);
  return {
    name: 'Bianca',
    phase: 'tracking',
    lastReadAt: t.ago(0.3),
    nextCheckAt: t.ahead(10),
    inChatSince: t.ago(145),
    tellsToday: 6,
    needs: {
      hunger: need(34, 12, [['Base rate', '10 / h'], ['PMS', '× 1.2'], ['Awake (asleep × 0.5)', '× 1'], ['Now', '12 / h']], {
        next: { text: 'Starving', at: t.ahead(22) },
        recent: [
          { at: t.ago(95), what: 'A cookie · snack', where: 'in the chat', delta: 20 },
          { at: t.ago(425), what: 'Pasta with chicken · normal', where: 'while you were away', delta: 60 },
        ],
        told: { text: 'Hungry', at: t.ago(65) }, updatesToday: 2, updatesMax: 12,
      }),
      thirst: need(38, 9, [['Base rate', '9 / h'], ['Awake (asleep × 0.33)', '× 1'], ['Now', '9 / h']], {
        next: { text: 'Very thirsty', at: t.ahead(55) },
        recent: [{ at: t.ago(425), what: 'Iced coffee · a glass, caffeinated', where: 'while you were away', delta: 24 }],
        told: { text: 'Thirsty', at: t.ago(35) }, updatesToday: 1, updatesMax: 15,
      }),
      energy: need(27, 6.5, [['Base rate', '5 / h'], ['A cold', '× 1.3'], ['Now', '6.5 / h']], {
        next: { text: 'Falling asleep', at: t.ahead(110) },
        recent: [
          { at: t.ago(425), what: 'Iced coffee', where: 'while you were away', delta: 10 },
          { at: t.ago(695), what: 'Slept 9 h · restless (a cold)', where: 'while you were away', delta: 72 },
        ],
        told: { text: 'Exhausted', at: t.ago(35) }, updatesToday: 3, updatesMax: 8,
      }),
      bladder: need(12, 15, [['Base rate', '15 / h'], ['Awake (asleep × 0.3)', '× 1'], ['Now', '15 / h']], {
        recent: [{ at: t.ago(350), what: 'Went to the bathroom', where: 'while you were away', delta: 0 }],
        told: { text: 'At the limit', at: t.ago(5) }, updatesToday: 2, updatesMax: 6,
      }),
      hygiene: need(67, 3, [['Base rate', '3 / h'], ['Now', '3 / h']], {
        next: { text: 'Needs a shower', at: t.ahead(340) },
        recent: [{ at: t.ago(665), what: 'Shower', where: 'while you were away', delta: 0 }],
        updatesMax: 4,
      }),
      fun: need(50, 5.2, [['Base rate', '4 / h'], ['A cold', '× 1.3'], ['Now', '5.2 / h']], {
        next: { text: 'Needs a distraction', at: t.ahead(12) },
        recent: [{ at: t.ago(635), what: 'Painted for 2 h · her hobby', where: 'while you were away', delta: 60 }],
        updatesMax: 4,
      }),
      social: need(81, 4, [['Base rate', '4 / h'], ['Neutral personality', '× 1'], ['Now', '4 / h']], {
        next: { text: 'Wants company', at: t.ahead(470) },
        recent: [
          { at: t.ago(10), what: 'Talking with you', where: 'in the chat', delta: 9 },
          { at: t.ago(305), what: 'Video call with her sister · 1 h', where: 'while you were away', delta: 20 },
        ],
        updatesMax: 6,
      }),
      desire: need(65, 3, [['Base rate (medium libido)', '3 / h'], ['Now', '3 / h']], {
        next: { text: 'Desire a bit high', at: t.ahead(310) }, updatesMax: 4,
      }),
    },
    health: { condition: 'cold', day: 2, days: 4, stage: 'peak' },
    cycle: { phase: 'pms', day: 25, length: 28 },
    mood: { mood: 'irritated', intensity: 6, about: 'someone else', cause: 'my sister cancelled our lunch again', at: t.ago(40) },
    away: {
      from: t.ago(1255), to: t.ago(145), toldAt: t.ago(140),
      items: [
        { at: t.ago(1235), kind: 'sleep', what: 'Went to sleep', note: '9 h, restless because of the cold' },
        { at: t.ago(695), kind: 'wake', what: 'Woke up', note: 'Energy 92' },
        { at: t.ago(665), kind: 'shower', what: 'Took a shower' },
        { at: t.ago(635), until: t.ago(515), kind: 'hobby', what: 'Painted for 2 hours', note: 'Her hobby' },
        { at: t.ago(425), kind: 'meal', what: 'Late lunch and an iced coffee', note: 'A normal meal, a glass' },
        { at: t.ago(350), kind: 'bathroom', what: 'Bathroom' },
        { at: t.ago(305), until: t.ago(245), kind: 'social', what: 'Video call with her sister', note: 'About an hour' },
        { at: t.ago(225), kind: 'event', event: true, what: 'A friend called', note: 'Invited her to a show on Saturday' },
      ],
      alsoSent: ['A cold, day 2 of 4', 'PMS', 'Talked to you last at 1:10 AM'],
    },
  };
}

/** Theo's quiet day: everything fine, no libido (Desire is off), a content mood about nothing in particular. */
function quietDay(now) {
  const t = clockFor(now);
  const plain = (value, rate, next, at) => need(value, rate, [['Base rate', `${rate} / h`], ['Now', `${rate} / h`]], { next: { text: next, at: t.ahead(at) }, updatesMax: 8 });
  return {
    name: 'Theo',
    phase: 'tracking',
    lastReadAt: t.ago(12),
    nextCheckAt: t.ahead(3),
    inChatSince: t.ago(30),
    tellsToday: 0,
    needs: {
      hunger: plain(78, 10, 'Hungry', 170), thirst: plain(70, 9, 'Thirsty', 135), energy: plain(85, 5, 'Tired', 425),
      bladder: plain(64, 15, 'Needs the bathroom', 58), hygiene: plain(90, 3, 'Needs a shower', 810), fun: plain(72, 4, 'Needs a distraction', 340),
      social: plain(88, 4, 'Wants company', 580),
    },
    mood: { mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'a slow Sunday with coffee', at: t.ago(12) },
  };
}

/** The first activation of Bianca: six answers read, Desire being asked again, Fun not asked. */
function firstActivation(now, { desireRead = false } = {}) {
  return {
    name: 'Bianca',
    phase: 'bootstrap',
    lastReadAt: new Date(now).toISOString(),
    bootstrap: {
      answers: [
        { need: 'hunger', answer: 'Pasta with chicken · 3 h ago · normal', start: 60 },
        { need: 'thirst', answer: 'Iced coffee · 1 h ago · glass · caffeinated', start: 55 },
        { need: 'energy', answer: 'Slept 6 h · ended 4 h ago · okay · no naps', start: 60 },
        { need: 'bladder', answer: 'Bathroom 1.5 h ago · the coffee came after', start: 63 },
        { need: 'hygiene', answer: 'Shower 26 h ago · ordinary activity', start: 34 },
        { need: 'social', answer: 'With friends · ended 5 h ago · long', start: 60 },
        { need: 'fun', asked: false, start: 70 },
        desireRead ? { need: 'desire', answer: 'Low', start: 65 } : { need: 'desire', retrying: true },
      ],
    },
  };
}

/** After Start tracking: the first-activation values become the needs. */
export function trackingFrom(entry, now) {
  const t = clockFor(now);
  const rates = { hunger: 10, thirst: 9, energy: 5, bladder: 15, hygiene: 3, fun: 4, social: 4, desire: 3 };
  const needs = {};
  for (const a of entry.bootstrap.answers) {
    const value = a.start == null ? 70 : a.start;
    needs[a.need] = need(value, rates[a.need], [['Base rate', `${rates[a.need]} / h`], ['Now', `${rates[a.need]} / h`]], { updatesMax: 8 });
  }
  return { name: entry.name, phase: 'tracking', lastReadAt: t.ago(0), nextCheckAt: t.ahead(15), inChatSince: t.ago(5), needs, tellsToday: 0 };
}

const bianca = { id: 'kin-bianca', name: 'Bianca' };
const theo = { id: 'kin-theo', name: 'Theo' };

const biancaProfile = (now) => ({
  hobbies: ['Painting', 'Reading'], allergies: 'Cats', cycle: true, cycleLength: 28,
  lastPeriod: clockFor(now).day(24), relation: 'partner', libido: 'medium',
});

export const SCENES = [
  {
    id: 'rough-day', title: 'Bianca: a rough day (a cold, PMS, at the limit)', kins: [bianca, theo],
    build: (now, tz) => ({
      status: { v: 1, runVersion: '0.1.0', kins: { [bianca.id]: roughDay(now), [theo.id]: quietDay(now) } },
      settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now), [theo.id]: { libido: 'none', relation: 'friend' } } },
    }),
  },
  {
    id: 'first-activation', title: 'Bianca: first activation (Desire asked again)', kins: [bianca],
    build: (now, tz) => ({
      status: { v: 1, runVersion: '0.1.0', kins: { [bianca.id]: firstActivation(now) } },
      settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now) } },
    }),
  },
  {
    id: 'new', title: 'Bianca: just attached, nothing asked yet', kins: [bianca],
    build: (now, tz) => ({
      status: { v: 1, runVersion: '0.1.0', kins: { [bianca.id]: { name: 'Bianca', phase: 'new' } } },
      settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: {} },
    }),
  },
  {
    id: 'quiet-day', title: 'Theo: a quiet day (all fine, no Desire), sage theme', kins: [theo],
    build: (now, tz) => ({
      status: { v: 1, runVersion: '0.1.0', kins: { [theo.id]: quietDay(now) } },
      settings: { v: 1, kinId: theo.id, theme: 'sage', tz, tellBody: true, profiles: { [theo.id]: { libido: 'none', relation: 'friend' } } },
    }),
  },
  {
    id: 'pick', title: 'Two Kins attached, none selected yet', kins: [bianca, theo],
    build: (now, tz) => ({
      status: { v: 1, runVersion: '0.1.0', kins: { [bianca.id]: roughDay(now), [theo.id]: quietDay(now) } },
      settings: { v: 1, kinId: null, theme: 'warm', tz, tellBody: true, profiles: {} },
    }),
  },
  {
    id: 'no-kin', title: 'No Kin attached', kins: [],
    build: (now, tz) => ({ status: { v: 1, kins: {} }, settings: { v: 1, kinId: null, theme: 'warm', tz, tellBody: true, profiles: {} } }),
  },
];

export const _parts = { firstActivation, roughDay, quietDay };
