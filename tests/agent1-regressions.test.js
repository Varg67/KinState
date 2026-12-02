// Complete regression suite exercising real KinState production functions against every bug proved by Agent 1:
// Global Fixes G1–G5 and Needs 1–10 edge cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import { uiVal, bandOf, alcoholStateOf } from '../src/core/needs.js';
import { normalizeProfile, normalizeEntry } from '../src/core/state.js';
import {
  STANDARD_DRINKS, CAFFEINE_BASE, rateOf, simulate, nextChanges,
  applyMeal, applyDrink, applySessionCredit, applyFunActivity, applySocialActivity,
  applyHygiene, applyIntimacy, computeDailyBalance, isHungover,
} from '../src/core/engine.js';
import { readAnswer, startingValues } from '../src/core/bootstrap.js';
import { bodyNote, hygieneFact, FINE } from '../src/core/notes.js';
import { emptyEngine, bootstrapRecord, startTracking } from '../src/core/tracker.js';
import { BOOTSTRAP_JSON } from './support/fake-kindroid.js';

const TZ = 'UTC';
const prof = (p = {}) => normalizeProfile(p);
const eng = (extra = {}) => ({ ...emptyEngine(), ...extra });
const needState = (value, extra = {}) => ({
  value, rate: 5, factors: [], next: null, recent: [], told: null, updatesToday: 0, updatesMax: 6, lastChargedRank: 0, ...extra,
});

test('G1 & Bladder B-1: returning to FINE costs 0 updatesToday and is never blocked at updatesMax', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  let b = needState(100, { updatesMax: 6 });
  let lastNote = null;
  for (let trip = 1; trip <= 6; trip++) {
    b = { ...b, value: 22 };
    const down = bodyNote({ needs: { bladder: b }, note: lastNote, bladderToldAt: null, now, tz: TZ });
    assert.ok(down);
    b = {
      ...b,
      told: { text: down.toldFacts.bladder, at: now.toISOString() },
      updatesToday: b.updatesToday + (down.causes.includes('bladder') ? 1 : 0),
      lastChargedRank: down.nextRanks.bladder,
    };
    lastNote = { text: down.text, at: now.toISOString() };

    b = { ...b, value: 100 };
    const up = bodyNote({ needs: { bladder: b }, note: lastNote, bladderToldAt: now.toISOString(), now: new Date(now.getTime() + 60000), tz: TZ });
    assert.ok(up, `trip ${trip} recovery to FINE must never be blocked`);
    assert.deepEqual(up.causes, []);
    assert.equal(up.revoke, true);
    assert.equal(up.ttl, 0);
    b = {
      ...b,
      told: { text: up.toldFacts.bladder, at: now.toISOString() },
      updatesToday: b.updatesToday + (up.causes.includes('bladder') ? 1 : 0),
      lastChargedRank: up.nextRanks.bladder,
    };
    lastNote = { text: up.text, at: now.toISOString(), revoke: up.revoke, ttl: up.ttl };
  }
  assert.equal(b.updatesToday, 6);
  assert.equal(b.told.text, FINE);
  assert.equal(lastNote.text, '');
  assert.equal(lastNote.revoke, true);
  assert.equal(lastNote.ttl, 0);
});

test('G2, Bladder 30m grace, Sleep pause, AlcoholTold, and Maslow lastChargedRank in notes.js', () => {
  const now = new Date('2026-11-29T18:00:00Z');
  const engine = eng({
    lastMealAt: '2026-11-29T14:00:00Z',
    alcoholUnits: 2.4,
    alcoholTold: FINE,
  });
  const needs = {
    hunger: needState(38),
    bladder: needState(12, { told: { text: 'Needs to go badly', at: '2026-11-29T17:50:00Z' }, lastChargedRank: 2 }),
    fun: needState(40, { told: { text: 'Needs a distraction', at: '2026-11-29T17:00:00Z' }, updatesToday: 1, updatesMax: 4, lastChargedRank: 1 }),
  };

  // Bladder is in 30m grace (10m elapsed): frozen at 'Needs to go badly'; Maslow suppresses Fun (mild) because Bladder is strong (12)
  const n1 = bodyNote({ needs, note: null, bladderToldAt: '2026-11-29T17:50:00Z', engine, now, tz: TZ });
  assert.ok(n1);
  assert.match(n1.text, /Hunger: hungry \(last ate 4 h ago\)/);
  assert.match(n1.text, /Bladder: needs to go badly/, 'frozen to previous fact during 30m grace');
  assert.match(n1.text, /Alcohol: tipsy/);
  assert.doesNotMatch(n1.text, /Fun:/, 'mild secondary suppressed by Maslow');
  assert.equal(n1.toldFacts.hunger, 'Hungry', 'G2: canonical key only without timestamp');
  assert.equal(n1.nextRanks.fun, 1, 'Maslow hide preserves lastChargedRank=1');
  assert.equal(n1.alcoholTold, 'Tipsy');

  // Unhiding Fun after Bladder recovers costs 0 updatesToday
  const afterBathroom = {
    hunger: { ...needs.hunger, value: 80, told: { text: 'Hungry', at: now.toISOString() }, lastChargedRank: 1 },
    bladder: { ...needs.bladder, value: 100, told: { text: 'Needs to go badly', at: now.toISOString() }, lastChargedRank: 2 },
    fun: { ...needs.fun, value: 40, told: { text: FINE, at: now.toISOString() }, updatesToday: 4, updatesMax: 4, lastChargedRank: 1 },
  };
  const n2 = bodyNote({ needs: afterBathroom, note: { text: n1.text, at: now.toISOString() }, bladderToldAt: '2026-11-29T17:50:00Z', engine: { ...engine, alcoholTold: 'Tipsy' }, now: new Date('2026-11-29T18:05:00Z'), tz: TZ });
  assert.ok(n2);
  assert.match(n2.text, /Fun: needs a distraction/, 'unhidden even when updatesToday === updatesMax because rank 1 was already charged');
  assert.equal(n2.causes.includes('fun'), false, 'unhiding previously charged band costs 0');

  // Sleep pause sends short sleep note without touching non-bladder keys, while urgent bladder (< 15) breaks through
  const urgentSleepNote = bodyNote({
    needs,
    note: { text: n1.text, at: now.toISOString() },
    bladderToldAt: null,
    engine: eng({ asleep: true, sleepSince: '2026-11-29T23:00:00Z' }),
    now: new Date('2026-11-29T23:05:00Z'),
    tz: TZ,
  });
  assert.equal(urgentSleepNote.text, '[body, 11:05 PM] Currently asleep (since 11:00 PM) · Bladder: at the limit · You can act on this naturally in the scene or mention it if it fits.');

  const calmSleepNote = bodyNote({
    needs: { ...needs, bladder: needState(60) },
    note: { text: n1.text, at: now.toISOString() },
    bladderToldAt: null,
    engine: eng({ asleep: true, sleepSince: '2026-11-29T23:00:00Z' }),
    now: new Date('2026-11-29T23:05:00Z'),
    tz: TZ,
  });
  assert.equal(calmSleepNote.text, '[body, 11:05 PM] Currently asleep (since 11:00 PM).');
  assert.deepEqual(calmSleepNote.changed, []);
  assert.deepEqual(calmSleepNote.causes, []);

  // Social pressing note includes dynamic "alone for X h" suffix from engine.lastSocialAt
  const socNote = bodyNote({
    needs: { social: needState(38) },
    note: null,
    bladderToldAt: null,
    engine: eng({ lastSocialAt: '2026-11-29T12:00:00Z' }),
    now,
    tz: TZ,
  });
  assert.equal(socNote.text, '[body, 6:00 PM] Social: wants company (alone for 6 h)');
});

test('G3, G4 & G5: clamp before sleep, uiVal threshold consistency, and post-sleep nextChanges tracking', () => {
  // G3: light appetite (0.8) * flu (0.6) * rich (0.9) = 4.32 -> clamped to 5 awake -> 2.5 asleep (NOT 5 asleep!)
  const asleepMin = rateOf('hunger', {
    asleep: true,
    sleepQuality: 1,
    values: { hunger: 70 },
    health: { condition: 'flu', stage: 'peak' },
    phase: null,
    profile: prof({ appetite: 'light' }),
    state: eng({ mealProfile: 'rich', mealProfileUntil: '2026-11-29T15:00:00Z' }),
    at: new Date('2026-11-29T13:00:00Z'),
  });
  assert.equal(asleepMin.perHour, -2.5);

  // G4: 29.6 rounds to 30 ('mild'), so starvingSince must NOT start at 29.6
  assert.equal(bandOf(29.6), 'mild');
  assert.equal(uiVal(29.6) < 30, false);
  const stepAt296 = simulate({
    values: { hunger: 30.44 }, // drops ~0.833 to 29.6067 -> uiVal is 30
    state: eng(),
    from: new Date('2026-11-29T12:00:00Z'),
    to: new Date('2026-11-29T12:05:00Z'),
    profile: prof(),
    tz: TZ,
    health: null,
  });
  assert.equal(uiVal(stepAt296.values.hunger), 30);
  assert.equal(stepAt296.state.starvingSince, null);

  // G5: Energy starts at 38 ('mild') at 22:50, sleeps 23:00–07:00 up to 100 ('ok'), then drops back to 'Tired' next evening
  const next = nextChanges({
    values: { energy: 38 },
    state: eng(),
    now: new Date('2026-11-29T22:50:00Z'),
    profile: prof({ sleepFrom: '23:00', sleepTo: '07:00' }),
    tz: TZ,
    health: null,
  });
  assert.equal(next.energy.text, 'Tired');
});

test('Need 1 (Hunger): daily balance appetite scaling, partial-day skip, and Bootstrap full_meal + food edge cases', () => {
  assert.equal(computeDailyBalance(7.0, prof({ appetite: 'light' }), { fitnessMult: 0.9 }), 'balanced');
  assert.equal(computeDailyBalance(11.6, prof({ appetite: 'big-eater' })), 'balanced');

  // Partial day (< 18h tracked) at midnight rollover is skipped
  const partialRoll = simulate({
    values: { hunger: 80 },
    state: eng({ dailyIntake: 0, dayTrackedMin: 60, day: '2026-11-28' }),
    from: new Date('2026-11-28T23:50:00Z'),
    to: new Date('2026-11-29T00:10:00Z'),
    profile: prof(),
    tz: TZ,
    health: null,
  });
  assert.equal(partialRoll.state.lastBalanceStep, null);

  // Full day (>= 18h tracked) records balance step and resets dailyIntake
  const fullRoll = simulate({
    values: { hunger: 80 },
    state: eng({ dailyIntake: 10, dayTrackedMin: 19 * 60, day: '2026-11-28' }),
    from: new Date('2026-11-28T23:50:00Z'),
    to: new Date('2026-11-29T00:10:00Z'),
    profile: prof(),
    tz: TZ,
    health: null,
  });
  assert.equal(fullRoll.state.lastBalanceStep, 'balanced');
  assert.equal(fullRoll.state.dailyIntake, 0);

  // Bootstrap H-3 edge cases
  const at = new Date('2026-11-29T18:00:00Z');
  assert.equal(startingValues({ full_meal: { h: 3, portion: 'normal' }, food: { name: 'pasta', h: 2.9, portion: 'normal', profile: 'balanced' } }, at).answers.hunger.start, 61);
  assert.equal(startingValues({ full_meal: { h: 1.5, portion: 'normal' }, food: { name: 'candy', h: 5, portion: 'snack', profile: 'sugary' } }, at).answers.hunger.start, 75);
  assert.equal(startingValues({ full_meal: { h: 6, portion: 'normal' }, food: { name: 'waffles', h: 6, portion: 'normal', profile: 'sugary' } }, at).answers.hunger.start, 26);
});

test('Need 2 (Thirst, Alcohol & Caffeine): complete 4×3 matrix, ingestion-only empty-stomach ×1.3, and hangover rules', () => {
  for (const alc of ['light', 'medium', 'strong']) {
    for (const amt of ['sip', 'glass', 'bottle', 'large']) {
      assert.ok(Number.isFinite(STANDARD_DRINKS[alc][amt]), `${alc}.${amt}`);
    }
  }
  for (const amt of ['sip', 'glass', 'bottle', 'large']) assert.ok(Number.isFinite(CAFFEINE_BASE[amt]));

  // T-2: Empty-stomach ×1.3 at ingestion only; eating later does not retroactively drop alcoholUnits
  const values = { hunger: 30, thirst: 70, bladder: 80, energy: 70, mental: 70 };
  const state = eng();
  const t0 = new Date('2026-11-29T21:00:00Z');
  applyDrink({ values, state, profile: prof(), amount: 'large', type: 'alcoholic', alcohol: 'light', drink: 'beer', at: t0 });
  assert.equal(state.alcoholUnits, 3.9); // 3.0 * 1.3

  const after10m = simulate({ values, state, from: t0, to: new Date('2026-11-29T21:10:00Z'), profile: prof(), tz: TZ, health: null });
  assert.equal(after10m.state.alcoholUnits, 3.75);
  applyMeal({ values: after10m.values, state: after10m.state, portion: 'normal', food: 'pizza', at: new Date('2026-11-29T21:10:00Z') });
  assert.equal(after10m.state.alcoholUnits, 3.75, 'eating does not snap alcoholUnits down');

  // T-3: Drank 4.5u at 21:00, bed at 01:00 (0.9u at bed), wakes at 07:00 (0u) -> MUST be Hungover and Thirst -15!
  const partyNight = simulate({
    values: { thirst: 80, energy: 40 },
    state: eng({ alcoholUnits: 4.5, alcoholPeakUnits: 4.5, alcoholAt: '2026-11-29T21:00:00Z' }),
    from: new Date('2026-11-29T21:00:00Z'),
    to: new Date('2026-11-30T07:05:00Z'),
    profile: prof({ sleepFrom: '01:00', sleepTo: '07:00' }),
    tz: TZ,
    health: null,
  });
  assert.equal(isHungover(partyNight.state, Date.parse('2026-11-30T07:05:00Z')), true);
  assert.equal(alcoholStateOf(partyNight.state.alcoholUnits, true), 'Hungover');

  // 1-hour nap at 5.5u -> wakes at 4.6u (Drunk), NOT simultaneously Hungover
  const shortNap = simulate({
    values: { thirst: 80, energy: 40 },
    state: eng({ alcoholUnits: 5.5, alcoholPeakUnits: 5.5, alcoholAt: '2026-11-29T14:00:00Z' }),
    from: new Date('2026-11-29T14:00:00Z'),
    to: new Date('2026-11-29T15:05:00Z'),
    profile: prof({ sleepFrom: '14:00', sleepTo: '15:00' }),
    tz: TZ,
    health: null,
  });
  assert.equal(isHungover(shortNap.state, Date.parse('2026-11-29T15:05:00Z')), false);
  assert.equal(alcoholStateOf(shortNap.state.alcoholUnits, false), 'Drunk');
});

test('Need 3 (Energy): exhaustion pass-out ignores schedule wake-up (no 07:00 faint loop), awakeOverride holds night wakefulness, and caffeine 50% loan repays cleanly', () => {
  // (a) Crashing at 06:00 with Energy=0 inside schedule window sets sleepSource='exhaustion', ignores 07:00 alarm, wakes once >= 35
  const morningCrash = simulate({
    values: { energy: 0 },
    state: eng({ awakeSince: '2026-11-28T10:00:00Z' }),
    from: new Date('2026-11-29T06:00:00Z'),
    to: new Date('2026-11-29T10:30:00Z'),
    profile: prof({ sleepFrom: '23:00', sleepTo: '07:00', sleepTrait: 'light-sleeper' }),
    tz: TZ,
    health: null,
  });
  assert.equal(morningCrash.events.length, 1, 'wakes up once after recovering, never loops');
  // Wakes when the shown value reaches 35 (10:05), then 25 minutes awake.
  assert.equal(morningCrash.events[0].at, '2026-11-29T10:05:00.000Z');
  assert.ok(uiVal(morningCrash.values.energy) >= 32);

  // (b) Awake at 06:00 with awakeOverride=true and Energy=0 -> passes out at 06:40, ignores 07:00 alarm, wakes once around 10:50
  const overridePassOut = simulate({
    values: { energy: 0 },
    state: eng({ awakeOverride: true, awakeSince: '2026-11-28T10:00:00Z' }),
    from: new Date('2026-11-29T06:00:00Z'),
    to: new Date('2026-11-29T11:00:00Z'),
    profile: prof({ sleepFrom: '23:00', sleepTo: '07:00', sleepTrait: 'light-sleeper' }),
    tz: TZ,
    health: null,
  });
  assert.equal(overridePassOut.events.length, 1);
  // Wakes when the shown value reaches 35 (10:45), then 15 minutes awake.
  assert.ok(uiVal(overridePassOut.values.energy) >= 32);

  // Bootstrap sleep.state='awake' at 03:40Z (inside 23:00..07:00 schedule) stays awake via awakeOverride instead of flipping to asleep
  const askAt = new Date('2026-11-29T03:40:00Z');
  const bRec = bootstrapRecord({ facts: readAnswer(BOOTSTRAP_JSON), at: askAt, profile: prof() });
  const bootEntry = normalizeEntry({ name: 'Bianca', phase: 'bootstrap', bootstrap: bRec });
  const tracked = startTracking(bootEntry, { profile: prof(), tz: TZ, now: new Date('2026-11-29T03:40:01Z') });
  assert.equal(tracked.engine.asleep, false);
  assert.equal(tracked.engine.awakeOverride, true);

  // E-2: Caffeine diminishing doses (1.0 / 0.6 / 0.3 / 0) and exact 50% loan repayment over 1.5h after +4h
  const cVals = { thirst: 60, bladder: 80, energy: 50, mental: 60 };
  const cState = eng();
  const cAt = new Date('2026-11-29T08:00:00Z');
  const d1 = applyDrink({ values: cVals, state: cState, profile: prof(), amount: 'sip', type: 'caffeinated', at: cAt });
  assert.equal(d1.energyGain, 5);
  assert.equal(cState.caffeineLoan, 2.5);

  const afterCrash = simulate({
    values: { energy: 80 },
    state: eng({ caffeineAt: cAt.toISOString(), caffeineLoan: 5, caffeineCrashAt: '2026-11-29T12:00:00Z', caffeineDosesSinceSleep: 1 }),
    from: new Date('2026-11-29T12:00:00Z'),
    to: new Date('2026-11-29T13:30:00Z'),
    profile: prof(),
    tz: TZ,
    health: null,
  });
  // 1.5h awake at 5/h (-7.5) + 5.0 caffeine loan repaid = -12.5 -> 67.5
  assert.equal(afterCrash.values.energy, 67.5);
  assert.equal(afterCrash.state.caffeineLoan, 0);
});

test('Need 5 (Hygiene) & Need 6 (Fun): soilState prevents 50<->49 oscillation, and delta-crediting caps ongoing sessions', () => {
  assert.equal(hygieneFact(74, 'sweaty'), 'Sweaty from exertion');
  assert.equal(hygieneFact(49, 'sweaty'), 'Sweaty from exertion');
  assert.equal(hygieneFact(72, 'dirty'), 'Got dirty, needs to wash up');

  const hVals = { hygiene: 50, bladder: 40, mental: 60 };
  const hState = eng({ soilState: 'sweaty' });
  applyHygiene({ values: hVals, state: hState, action: 'shower', at: new Date('2026-11-29T12:00:00Z') });
  assert.equal(hVals.hygiene, 100);
  assert.equal(hVals.bladder, 40, 'a shower is for Hygiene: the bladder is left alone');
  assert.equal(hVals.mental, 68);
  assert.equal(hState.soilState, 'clean');

  // F-1: 2h loved movie across 7 cron checks credits +60 total (40 -> 100), never +225
  const fVals = { fun: 40, mental: 50, energy: 80 };
  const fState = eng();
  const durations = ['short', 'medium', 'medium', 'medium', 'medium', 'medium', 'long'];
  durations.forEach((dur, i) => {
    applyFunActivity({
      values: fVals,
      state: fState,
      engagement: 'loved',
      duration: dur,
      at: new Date(Date.parse('2026-11-29T19:00:00Z') + i * 15 * 60000),
    });
  });
  assert.equal(fVals.fun, 100);
  assert.equal(fState.funSession.credited, 40);
  assert.equal(applySessionCredit(fState.funSession, 'long', new Date('2026-11-29T20:40:00Z')).delta, 0);
});

test('Need 7 (Social) & Need 8 (Solitude): 30m holdover + >45m off-screen release recovers Solitude instead of draining to 0', () => {
  let values = { social: 60, solitude: 85 };
  let state = eng();
  const baseMs = Date.parse('2026-11-29T14:00:00Z');
  for (const m of [0, 20, 40]) {
    const t = new Date(baseMs + m * 60000);
    if (m > 0) {
      ({ values, state } = simulate({
        values, state,
        from: new Date(baseMs + (m - 20) * 60000),
        to: t,
        profile: prof({ personality: 'introvert' }),
        tz: TZ,
        health: null,
      }));
    }
    applySocialActivity({ values, state, mode: 'group', tone: 'casual', duration: m === 0 ? 'short' : 'medium', at: t });
  }
  assert.ok(values.solitude < 75, 'drained continuously across 20m message gaps');

  // User closes app for 6 hours -> Solitude stops draining after 30m, pauses 15m, then recovers to 100!
  const after6h = simulate({
    values, state,
    from: new Date(baseMs + 40 * 60000),
    to: new Date(baseMs + 400 * 60000),
    profile: prof({ personality: 'introvert' }),
    tz: TZ,
    health: null,
  });
  assert.equal(after6h.values.solitude, 100);
});

test('Need 9 (Mental) & Need 10 (Desire): max(scene, tense), quiet_rest / m_corpo, and Desire clamp before physical brakes', () => {
  const t = new Date('2026-11-29T15:00:00Z');
  // M-1: intense_strain (1.8) + tense (1.6) uses max(1.8, 1.6) = 1.8 -> -6.3/h, NOT -10.08/h
  const argRate = rateOf('mental', {
    asleep: false,
    sleepQuality: 1,
    values: { energy: 80 },
    health: null,
    phase: null,
    profile: prof(),
    state: eng({ cognitiveMode: 'intense_strain', lastChatActivityAt: t.toISOString(), socialMode: 'in_person', socialTone: 'tense' }),
    at: t,
  });
  assert.equal(argRate.perHour, -6.3);

  // Quiet rest under severe flu + hangover + low Energy (m_corpo 1.63) recovers at +4.89/h; with Bladder < 15, none
  const restMoment = (bladder) => ({
    asleep: false,
    sleepQuality: 1,
    values: { bladder, energy: 20 },
    health: { condition: 'flu', stage: 'peak' },
    phase: null,
    profile: prof(),
    state: eng({ cognitiveMode: 'quiet_rest', hungoverUntil: '2026-11-29T18:00:00Z', alcoholUnits: 0 }),
    at: t,
  });
  assert.equal(rateOf('mental', restMoment(50)).perHour, 4.89);
  assert.equal(rateOf('mental', restMoment(10)).perHour, 0);

  // D-1: Healthy 62yo low-libido on period stays >= 0.3 (-0.63/h), while Flu + Energy<15 + Bladder<15 drops to -0.036/h
  assert.equal(rateOf('desire', {
    asleep: false, sleepQuality: 1, values: { energy: 80 }, health: null, phase: 'period',
    profile: prof({ libido: 'low', age: 62 }), state: eng(), at: t,
  }).perHour, -0.63);

  assert.equal(rateOf('desire', {
    asleep: false, sleepQuality: 1, values: { energy: 10, bladder: 8 }, health: { condition: 'flu', stage: 'peak' }, phase: null,
    profile: prof({ libido: 'medium', age: 35 }), state: eng(), at: t,
  }).perHour, -0.036);

  assert.equal(rateOf('desire', {
    asleep: false, sleepQuality: 1, values: { energy: 10 }, health: null, phase: null,
    profile: prof({ libido: 'medium', age: 35 }), state: eng(), at: t,
  }).perHour, -0.6);

  // Intimacy sets refractory period and applies cross-need changes
  const iVals = { desire: 20, energy: 70, hygiene: 80, thirst: 70, mental: 60, fun: 50 };
  const iState = eng();
  applyIntimacy({ values: iVals, state: iState, profile: prof({ libido: 'medium', age: 35 }), at: t });
  assert.equal(iVals.desire, 100);
  assert.equal(rateOf('desire', {
    asleep: false, sleepQuality: 1, values: iVals, health: null, phase: null,
    profile: prof({ libido: 'medium', age: 35 }), state: iState, at: new Date(t.getTime() + 3600e3),
  }).perHour, 0);
});
