// Scenes for the dev harness (npm start): where to start. "Just attached" is the real beginning: from there the real
// run (run/program.js) asks, reads and tracks. The other scenes are files as the run would have written them, to see
// every state of the screen at once; each builds the two files and the attached Kins for a given "now".
import { APP_VERSION } from '../src/core/constants.js';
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
  next: null, recent: [], told: null, updatesToday: 0, updatesMax: null, lastChargedRank: 0, ...extra,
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
        told: { text: 'Hungry', at: t.ago(65) }, updatesToday: 2, updatesMax: 12, lastChargedRank: 1,
      }),
      thirst: need(38, 7, [['Base rate', '7 / h'], ['Awake (asleep × 0.33)', '× 1'], ['Now', '7 / h']], {
        next: { text: 'Very thirsty', at: t.ahead(70) },
        recent: [{ at: t.ago(425), what: 'Iced coffee · glass, caffeinated', where: 'while you were away', delta: 24 }],
        told: { text: 'Thirsty', at: t.ago(35) }, updatesToday: 1, updatesMax: 15, lastChargedRank: 1,
      }),
      energy: need(27, 6.5, [['Base rate', '5 / h'], ['A cold', '× 1.3'], ['Awake', '× 1'], ['Now', '6.5 / h']], {
        next: { text: 'Falling asleep', at: t.ahead(110) },
        recent: [
          { at: t.ago(425), what: 'Iced coffee', where: 'while you were away', delta: 10 },
          { at: t.ago(695), what: 'Slept 9 h · restless', where: 'while you were away', delta: 72 },
        ],
        told: { text: 'Exhausted', at: t.ago(35) }, updatesToday: 3, updatesMax: 8, lastChargedRank: 2,
      }),
      bladder: need(12, 12, [['Base rate', '12 / h'], ['Awake (asleep × 0.3)', '× 1'], ['Now', '12 / h']], {
        recent: [{ at: t.ago(350), what: 'Went to the bathroom', where: 'while you were away', delta: 0 }],
        told: { text: 'At the limit', at: t.ago(5) }, updatesToday: 2, updatesMax: 6, lastChargedRank: 3,
      }),
      hygiene: need(67, 3, [['Base rate', '3 / h'], ['Awake (asleep × 0.5)', '× 1'], ['Now', '3 / h']], {
        next: { text: 'Needs a shower', at: t.ahead(340) },
        recent: [{ at: t.ago(665), what: 'Shower', where: 'while you were away', delta: 0 }],
        updatesMax: 4,
      }),
      fun: need(50, 4, [['Base rate', '4 / h'], ['Awake (paused asleep)', '× 1'], ['Now', '4 / h']], {
        next: { text: 'Needs a distraction', at: t.ahead(15) },
        recent: [{ at: t.ago(635), what: 'Painted for 2 h', where: 'while you were away', delta: 60 }],
        updatesMax: 4,
      }),
      social: need(81, 0, [['Base rate', '4 / h'], ['Interacting', 'paused'], ['Now', '0 / h']], {
        next: { text: 'Wants company', at: t.ahead(470) },
        recent: [
          { at: t.ago(10), what: 'Talking with you', where: 'in the chat', delta: 10 },
          { at: t.ago(305), what: 'Video call with her sister · 1 h', where: 'while you were away', delta: 20 },
        ],
        updatesMax: 6,
      }),
      solitude: need(64, 3.2, [['Interacting', '8 / h'], ['By text', '× 0.4'], ['Now', '3.2 / h']], {
        next: { text: 'Could use some quiet space', at: t.ahead(620) },
        updatesMax: 4,
      }),
      mental: need(42, 6.3, [['Base rate', '3.5 / h'], ['Bodily strain', '× 1.8'], ['Now', '6.3 / h']], {
        next: { text: 'Mentally drained, hard to concentrate', at: t.ahead(120) },
        told: { text: 'Head feels a bit tired, could use a short break', at: t.ago(25) }, updatesToday: 1, updatesMax: 4, lastChargedRank: 1,
      }),
      desire: need(65, 0.1, [['Base rate (medium libido)', '3 / h'], ['Age 28', '× 1.15'], ['Energy below 30', '× 0.5'], ['A cold', '× 0.3'], ['Bladder below 15', '× 0.2'], ['Awake (paused asleep)', '× 1'], ['Now', '0.1 / h']], {
        next: { text: 'Desire a bit high', at: t.ahead(900) }, updatesMax: 4,
      }),
    },
    health: { condition: 'cold', day: 2, days: 4, stage: 'peak' },
    cycle: { phase: 'pms', day: 25, length: 28, late: 0, flow: null, cramps: 0, pregnancy: null, postpartumWeek: null },
    mood: { mood: 'irritated', intensity: 6, about: 'someone else', cause: 'my sister cancelled our lunch again', at: t.ago(40) },
    away: {
      from: t.ago(1255), to: t.ago(145), toldAt: t.ago(140),
      items: [
        { at: t.ago(1235), kind: 'sleep', what: 'Went to sleep', note: '9 h, restless because of the cold' },
        { at: t.ago(695), kind: 'wake', what: 'Woke up', note: 'Energy 92' },
        { at: t.ago(665), kind: 'shower', what: 'Took a shower' },
        { at: t.ago(635), until: t.ago(515), kind: 'leisure', what: 'Painted for 2 hours', note: 'Quiet time at home' },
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
  const plain = (value, rate, next, at) => need(value, rate, [['Base rate', `${rate} / h`], ['Now', `${rate} / h`]], { next: next ? { text: next, at: t.ahead(at) } : null, updatesMax: 8 });
  return {
    name: 'Theo',
    phase: 'tracking',
    lastReadAt: t.ago(12),
    nextCheckAt: t.ahead(3),
    inChatSince: t.ago(30),
    tellsToday: 0,
    needs: {
      hunger: plain(78, 10, 'Hungry', 170),
      thirst: plain(70, 7, 'Thirsty', 175),
      energy: plain(85, 5, 'Tired', 425),
      bladder: plain(64, 12, 'Needs the bathroom', 72),
      hygiene: plain(90, 3, 'Needs a shower', 810),
      fun: plain(72, 4, 'Needs a distraction', 340),
      social: plain(88, 4, 'Wants company', 580),
      solitude: need(92, 0, [['Alone: quiet recovery', '+12 / h'], ['Now', '+12 / h']], { updatesMax: 4 }),
      mental: plain(84, 3.5, 'Head feels a bit tired, could use a short break', 580),
    },
    mood: { mood: 'content', intensity: 3, about: 'nothing in particular', cause: 'a slow Sunday with coffee', at: t.ago(12) },
  };
}

/** The first activation of Bianca: JSON v2 facts read, Desire being asked again. */
function firstActivation(now) {
  const facts = {
    full_meal: { h: 3, portion: 'normal' },
    food: { name: 'pasta with chicken', h: 3, portion: 'normal', profile: 'balanced' },
    drink: { name: 'iced coffee', h: 1, amount: 'glass', type: 'caffeinated', alcohol: 'none' },
    sleep: { state: 'awake', slept_h: 6, ended_h: 4, quality: 'okay', naps_h: 0 },
    bathroom_h: 1.5,
    hygiene: { shower_h: 26, since: 'ordinary' },
    social: { state: 'alone', h: 1, mode: 'none', tone: 'none' },
    fun: 'okay',
    mental: 'fresh',
    health: 'healthy',
  };
  const at = new Date(now);
  return { name: 'Bianca', phase: 'bootstrap', lastReadAt: at.toISOString(), bootstrap: bootstrapRecord({ facts, at, profile: biancaProfile(now), waiting: ['desire'] }) };
}

const bianca = { id: 'kin-bianca', name: 'Bianca' };
const theo = { id: 'kin-theo', name: 'Theo' };

const biancaProfile = (now) => ({
  age: 28, allergies: 'Cats', cycle: true, cycleLength: 28,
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
  {
    id: 'pending-intent', title: 'Bianca: pending meal intention (going_to pasta)', kins: [bianca],
    build: (now, tz) => {
      const t = clockFor(now);
      const base = roughDay(now);
      return {
        status: {
          v: 1,
          runVersion: APP_VERSION,
          kins: {
            [bianca.id]: {
              ...base,
              away: null,
              engine: {
                at: t.ago(5),
                lastUserActivityAt: t.ago(5),
                awaySince: null,
                values: Object.fromEntries(Object.entries(base.needs).map(([k, v]) => [k, v.value])),
                scene: { mode: 'active', idleSteps: 0, lastReadAt: t.ago(5), nextReadAt: t.ahead(10) },
                sceneLog: {
                  checkpoint: null,
                  stamps: [],
                  marks: [],
                  pending: [{ id: 'meal:pasta', kind: 'meal', label: 'pasta', event: { kind: 'meal', h: 0, name: 'pasta', portion: 'normal', profile: 'balanced' }, firstSeenAt: t.ago(5), lastSeenAt: t.ago(5), confirmAt: t.ahead(15) }],
                  activeMeal: null,
                  lastReadDiag: { at: t.ago(5), turnChanged: true, rawCount: 1, appliedCount: 0, droppedCount: 0, pendingCount: 1, reason: 'pending' },
                },
              },
            },
          },
        },
        settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now) } },
      };
    },
  },
  {
    id: 'meal-coalescing', title: 'Bianca: ongoing lunch coalescing & snack-then-lunch', kins: [bianca],
    build: (now, tz) => {
      const t = clockFor(now);
      const base = roughDay(now);
      return {
        status: {
          v: 1,
          runVersion: APP_VERSION,
          kins: {
            [bianca.id]: {
              ...base,
              away: null,
              needs: { ...base.needs, hunger: { ...base.needs.hunger, value: 78 } },
              engine: {
                at: t.ago(5),
                lastUserActivityAt: t.ago(5),
                awaySince: null,
                values: { ...Object.fromEntries(Object.entries(base.needs).map(([k, v]) => [k, v.value])), hunger: 78 },
                dailyIntake: 3,
                lastFood: 'pasta',
                lastMealAt: t.ago(5),
                scene: { mode: 'active', idleSteps: 0, lastReadAt: t.ago(5), nextReadAt: t.ahead(10) },
                sceneLog: {
                  checkpoint: null,
                  stamps: [
                    { k: 'meal', l: 'apple', t: t.ago(120), p: 'snack' },
                    { k: 'meal', l: 'pasta', t: t.ago(5) },
                  ],
                  marks: [],
                  pending: [],
                  activeMeal: { startedAt: t.ago(20), lastAt: t.ago(5), label: 'pasta', appliedPortion: 'light', appliedPts: 2, food: 'pasta' },
                  lastReadDiag: { at: t.ago(5), turnChanged: true, rawCount: 1, appliedCount: 1, droppedCount: 0, pendingCount: 0, reason: 'applied' },
                },
              },
            },
          },
        },
        settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now) } },
      };
    },
  },
  {
    id: 'away-autonomy', title: 'Bianca: offscreen away autonomy (unsent [away] summary)', kins: [bianca],
    build: (now, tz) => {
      const t = clockFor(now);
      const base = roughDay(now);
      const needs = {
        ...base.needs,
        hunger: { ...base.needs.hunger, value: 76, told: null, lastChargedRank: 0 },
        thirst: { ...base.needs.thirst, value: 74, told: null, lastChargedRank: 0 },
        bladder: { ...base.needs.bladder, value: 82, told: null, lastChargedRank: 0 },
        hygiene: { ...base.needs.hygiene, value: 94, told: null, lastChargedRank: 0 },
        fun: { ...base.needs.fun, value: 68, told: null, lastChargedRank: 0 },
      };
      return {
        status: {
          v: 1,
          runVersion: APP_VERSION,
          kins: {
            [bianca.id]: {
              ...base,
              inChatSince: null,
              needs,
              away: {
                from: t.ago(240),
                to: t.ago(15),
                toldAt: null,
                items: [
                  { at: t.ago(180), kind: 'hygiene', what: 'Took a shower', event: true },
                  { at: t.ago(120), kind: 'meal', what: 'Had lunch', event: true },
                  { at: t.ago(90), kind: 'drink', what: 'Drank a glass of water', event: true },
                  { at: t.ago(45), kind: 'fun', what: 'Read for a bit', event: true },
                ],
                alsoSent: [],
              },
              engine: {
                at: t.ago(15),
                lastUserActivityAt: t.ago(300),
                awaySince: t.ago(240),
                values: Object.fromEntries(Object.entries(needs).map(([k, v]) => [k, v.value])),
                scene: { mode: 'idle', idleSteps: 3, lastReadAt: t.ago(15), nextReadAt: t.ahead(15) },
              },
            },
          },
        },
        settings: { v: 1, kinId: bianca.id, theme: 'warm', tz, tellBody: true, profiles: { [bianca.id]: biancaProfile(now) } },
      };
    },
  },
];

/** What the stand-in Kin answers at first (editable in the harness): Bianca's JSON v2, with desire invalid so retry shows. */
export const ANSWERS = {
  bootstrap: JSON.stringify({
    full_meal: { h: 3, portion: 'normal' },
    food: { name: 'pasta with chicken', h: 3, portion: 'normal', profile: 'balanced' },
    drink: { name: 'iced coffee', h: 1, amount: 'glass', type: 'caffeinated', alcohol: 'none' },
    sleep: { state: 'awake', slept_h: 6, ended_h: 4, quality: 'okay', naps_h: 0 },
    bathroom_h: 1.5,
    hygiene: { shower_h: 26, since: 'ordinary' },
    social: { state: 'alone', h: 1, mode: 'none', tone: 'none' },
    fun: 'okay',
    mental: 'fresh',
    desire: 'depends on the day',
    health: 'healthy',
  }),
  again: '{"desire":"low"}',
  mood: '{"mood":"irritated","intensity":6,"about":"someone else","cause":"my sister cancelled our lunch again","last_from_person":0,"last_msg":{"by":"person","tail":"see you after work then"}}',
};

/** A few lines of chat the stand-in Kin quotes as the newest message, in turn (the person, then the Kin). */
const CHAT_LINES = [
  ['person', 'how was the rest of your day'],
  ['kin', 'long, but better now that you are here'],
  ['person', 'did you ever call your sister back'],
  ['kin', 'not yet, I keep putting it off'],
  ['person', 'want to get takeout tonight'],
  ['kin', 'yes please, the thai place again'],
];

/**
 * The stand-in Kin's answer to the scene read, from the text box (`text`) and the chat: `chatting`, a new newest
 * message at every read and the person writing just now; `quiet`, the newest message as it was when the chat stopped
 * and the person's last message growing older; `written`, the text box as it is. Not JSON: as it is (a Kin that
 * answered in roleplay).
 * @param {string} text @param {{ mode: string, chat: { turn: number, quietSince: number|null } , now: number }} at
 */
export function standInScene(text, { mode, chat, now }) {
  let v;
  try { v = JSON.parse(text); } catch { return text; }
  if (!v || typeof v !== 'object' || mode === 'written') return text;
  if (mode === 'chatting') {
    chat.turn += 1;
    chat.quietSince = null;
    const [by, line] = CHAT_LINES[chat.turn % CHAT_LINES.length];
    return JSON.stringify({ ...v, last_from_person: 0, last_msg: { by, tail: `${line} (${chat.turn})` } });
  }
  if (chat.quietSince === null) chat.quietSince = now;
  const h = (now - chat.quietSince) / 3600e3;
  const [by, line] = CHAT_LINES[chat.turn % CHAT_LINES.length];
  return JSON.stringify({ ...v, last_from_person: h >= 48 ? 'none' : Math.round(h * 2) / 2, last_msg: { by, tail: `${line} (${chat.turn})` } });
}
