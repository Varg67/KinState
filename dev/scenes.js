// Scenes for the dev harness (npm start): where to start. "Just attached" is the real beginning: from there the real
// run (run/program.js) asks, reads and tracks. The other scenes are files as the run would have written them, to see
// every state of the screen at once; each builds the two files and the attached Kins for a given "now", so relative
// times ("40 minutes ago") always read right. The numbers of the rough day are the canvas's and the spec's.
import { APP_VERSION } from '../src/core/constants.js';
import { ASKED_NEEDS } from '../src/core/prompts.js';
import { bootstrapRecord } from '../src/core/tracker.js';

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

/** The first activation of Bianca, read by the real reader: six answers read, Desire being asked again, Fun not asked. */
function firstActivation(now) {
  const facts = {
    hunger: { food: 'pasta with chicken', hoursAgo: 3, portion: 'normal' },
    thirst: { drink: 'iced coffee', hoursAgo: 1, amount: 'glass', type: 'caffeinated' },
    energy: { slept: 6, endedAgo: 4, still: false, quality: 'okay', naps: 0 },
    bladder: { hoursAgo: 1.5 },
    hygiene: { hoursAgo: 26, since: 'ordinary' },
    social: { hoursAgo: 5, spent: 'long' },
  };
  const at = new Date(now);
  return { name: 'Bianca', phase: 'bootstrap', lastReadAt: at.toISOString(), bootstrap: bootstrapRecord({ facts, at, asked: ASKED_NEEDS, waiting: ['desire'] }) };
}

const bianca = { id: 'kin-bianca', name: 'Bianca' };
const theo = { id: 'kin-theo', name: 'Theo' };

const biancaProfile = (now) => ({
  hobbies: ['Painting', 'Reading'], allergies: 'Cats', cycle: true, cycleLength: 28,
  lastPeriod: clockFor(now).day(24), relation: 'partner', libido: 'medium',
});

export const SCENES = [
  {
    id: 'new', title: 'Bianca: just attached (start here: the real run asks her)', kins: [bianca],
    build: (now, tz) => ({
      status: { v: 1, runVersion: APP_VERSION, kins: { [bianca.id]: { name: 'Bianca', phase: 'new' } } },
      settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: {} },
    }),
  },
  {
    id: 'rough-day', title: 'Bianca: a rough day (a cold, PMS, at the limit)', kins: [bianca, theo],
    build: (now, tz) => ({
      status: { v: 1, runVersion: APP_VERSION, kins: { [bianca.id]: roughDay(now), [theo.id]: quietDay(now) } },
      settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now), [theo.id]: { libido: 'none', relation: 'friend' } } },
    }),
  },
  {
    id: 'first-activation', title: 'Bianca: first activation (Desire asked again)', kins: [bianca],
    build: (now, tz) => ({
      status: { v: 1, runVersion: APP_VERSION, kins: { [bianca.id]: firstActivation(now) } },
      settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now) } },
    }),
  },
  {
    id: 'quiet-day', title: 'Theo: a quiet day (all fine, no Desire), sage theme', kins: [theo],
    build: (now, tz) => ({
      status: { v: 1, runVersion: APP_VERSION, kins: { [theo.id]: quietDay(now) } },
      settings: { v: 1, kinId: theo.id, theme: 'sage', tz, tellBody: true, profiles: { [theo.id]: { libido: 'none', relation: 'friend' } } },
    }),
  },
  {
    id: 'pick', title: 'Two Kins attached, none selected yet', kins: [bianca, theo],
    build: (now, tz) => ({
      status: { v: 1, runVersion: APP_VERSION, kins: { [bianca.id]: roughDay(now), [theo.id]: quietDay(now) } },
      settings: { v: 1, kinId: null, theme: 'warm', tz, tellBody: true, profiles: {} },
    }),
  },
  {
    id: 'no-kin', title: 'No Kin attached', kins: [],
    build: (now, tz) => ({ status: { v: 1, kins: {} }, settings: { v: 1, kinId: null, theme: 'warm', tz, tellBody: true, profiles: {} } }),
  },
];


/** What the stand-in Kin answers at first (editable in the harness): Bianca's lines, one of them unreadable. */
export const ANSWERS = {
  bootstrap: [
    'Last food eaten: pasta with chicken | Hours ago: 3 | Portion: normal',
    'Last drink: iced coffee | Hours ago: 1 | Amount consumed: glass | Type: caffeinated',
    'Main sleep: 6 h | Main sleep ended: 4 h ago | Sleep quality: okay | Naps since: 0 h total',
    'Last bathroom: 1.5 hours ago',
    'Last shower: 26 hours ago | Since then: ordinary activity',
    'Last social interaction with someone other than the user: 5 hours ago | Time spent: long',
    'Current sexual desire: depends on the day, honestly',
  ].join('\n'),
  again: 'Current sexual desire: low',
  mood: '{"mood":"irritated","intensity":6,"about":"someone else","cause":"my sister cancelled our lunch again"}',
};
