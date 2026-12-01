import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLUCTUATION, FERTILITY_MULT, BASE_VIABLE, VIABLE_RANGE, SPERM_TIMING, CONTRA_MULT, STRESS, STRESS_MAX, GESTATION_DAYS,
  POSTPARTUM_DAYS, TOLD_AFTER_LATE_DAYS, TRIMESTER_ENDS, CYCLE_FX, PERIOD_LIBIDO, PILL_SYMPTOMS,
  ageFertilityMult, rollFluctuation, viableChance, cycleRolls, seedCycle, cycleNumbers, stepCycle, cycleView,
  recordIntimacy, recordPregnancyTest, cycleEffects, cycleStressors, saneCycle,
} from '../src/core/cycle.js';
import { addDays } from '../src/core/health.js';
import { simulate, nextChanges, rateOf, applySceneEvents, applyCycleEvents, bedtimeQuality } from '../src/core/engine.js';
import { normalizeProfile, normalizeEntry, normalizeStatus, normalizeCycleState } from '../src/core/state.js';
import { cycleNote, cycleText, CYCLE_KEY, CYCLE_TTL_HOURS } from '../src/core/notes.js';
import { advance, emptyEngine } from '../src/core/tracker.js';
import { dayKey, startOfDay, daysBetween } from '../src/core/time.js';
import { runProgram } from '../run/program.js';
import { fakeKindroid } from './support/fake-kindroid.js';

const H = 3600e3;
const profile = (p = {}) => normalizeProfile({ cycle: true, cycleLength: 28, lastPeriod: '2026-01-01', ...p });
const PREG = { pregnancyEnabled: true };

/** A state with a known cycle: no fluctuation, viable, from 2026-01-01. */
const known = (p, extra = {}) => ({ ...seedCycle(p, null), viable: true, ...extra });

test('cycle: the calibrated constants of the model', () => {
  assert.deepEqual(FLUCTUATION, [[0.10, -2], [0.35, -1], [0.65, 0], [0.90, 1], [1, 2]]);
  assert.deepEqual(FERTILITY_MULT, { lower: 0.5, usual: 1.0, higher: 1.35 });
  assert.equal(BASE_VIABLE, 0.30);
  assert.deepEqual(VIABLE_RANGE, [0.01, 0.55]);
  assert.deepEqual(SPERM_TIMING, { '-4': 0.15, '-3': 0.35, '-2': 0.65, '-1': 0.75, 0: 0.60, 1: 0.20, 2: 0.05 });
  assert.deepEqual(CONTRA_MULT, { none_unprotected: 1.0, none_protected: 0.02, pill: 0.003, pill_missed: 0.15, iud: 0.0008 });
  assert.deepEqual(STRESS, { severe: 1.0, mild: 0.5 });
  assert.equal(STRESS_MAX, 3);
  assert.equal(GESTATION_DAYS, 280);
  assert.equal(POSTPARTUM_DAYS, 42);
  assert.equal(TOLD_AFTER_LATE_DAYS, 21);
  assert.deepEqual(TRIMESTER_ENDS, [90, 188]);
  assert.deepEqual([25, 29, 30, 34, 35, 37, 38, 40, 41, 44, 45].map(ageFertilityMult), [1.1, 1.1, 1.0, 1.0, 0.75, 0.75, 0.5, 0.5, 0.2, 0.2, 0.03]);
  assert.equal(viableChance(profile({ age: 28 })), 0.30 * 1.1);
  assert.equal(viableChance(profile({ age: 46, fertility: 'lower' })), 0.01, 'floor');
  assert.deepEqual([0, 0.09, 0.1, 0.34, 0.35, 0.64, 0.65, 0.89, 0.9, 0.99].map((r) => rollFluctuation(r, false)), [-2, -2, -1, -1, 0, 0, 1, 1, 2, 2]);
  assert.equal(rollFluctuation(0.99, true), 0, 'none on the pill');
  assert.deepEqual(CYCLE_FX.period_heavy.mult, { energy: 1.25, hygiene: 1.35 });
  assert.equal(CYCLE_FX.period_heavy.sleep, 0.9);
  assert.deepEqual(CYCLE_FX.period_heavy.cramps, { mild: 0, moderate: 0.15, intense: 0.30 });
  assert.deepEqual(CYCLE_FX.period_light.mult, { energy: 1.10, hygiene: 1.15 });
  assert.deepEqual(CYCLE_FX.fertile.mult, { desire: 1.4 });
  assert.deepEqual(CYCLE_FX.pms.mult, { hunger: 1.2 });
  assert.deepEqual(CYCLE_FX.pms.mental, { mild: 0.10, moderate: 0.10, intense: 0.20 });
  assert.deepEqual(CYCLE_FX.t1.mult, { energy: 1.3, bladder: 1.25 });
  assert.deepEqual(CYCLE_FX.t2.mult, { energy: 1.1, hunger: 1.15 });
  assert.deepEqual(CYCLE_FX.t3.mult, { energy: 1.35, bladder: 1.5 });
  assert.equal(CYCLE_FX.t3.sleep, 0.85);
  assert.deepEqual(PERIOD_LIBIDO, { drops: 0.7, neutral: 1.0, rises: 1.2 });
  assert.equal(PILL_SYMPTOMS, 0.5);
});

/** The audit's Monte Carlo through this module: one cycle per Kin, acts on (day − ovulation) offsets. */
function conceptionRate({ n = 5000, offsets, p = profile({ ...PREG, age: 28 }), prot = false, pillMissed = false, tag = 'mc' }) {
  let conceived = 0;
  for (let i = 0; i < n; i += 1) {
    const kinId = `${tag}-${i}`;
    let cs = stepCycle(null, { profile: p, kinId, day: p.lastPeriod });
    const { ovDay } = cycleNumbers(cs, p);
    for (const off of offsets) cs = recordIntimacy(cs, p, addDays(cs.start, ovDay - 1 + off), { kinId, protected: prot, pillMissed });
    if (cs.pregnancy) conceived += 1;
  }
  return (conceived / n) * 100;
}

test('cycle: conception is calibrated: 25–30 % per unprotected cycle with regular intimacy, far lower with protection', () => {
  // Every other day across the fertile window (−4, −2, 0, +2): the clinical 25–30 % per cycle.
  const regular = conceptionRate({ offsets: [-4, -2, 0, 2], tag: 'mc-reg' });
  assert.ok(regular >= 25 && regular <= 30, `every other day: ${regular} %`);
  // Every day from −4 to +1 (the audit's own case): ~32.5 % expected at 28, within the audit's 25–35 %.
  const daily = conceptionRate({ offsets: [-4, -3, -2, -1, 0, 1], tag: 'mc-day' });
  assert.ok(daily >= 25 && daily <= 35, `every day: ${daily} %`);
  assert.ok(daily > regular);
  const peak = conceptionRate({ offsets: [-2], tag: 'mc-peak' });
  assert.ok(peak >= 18 && peak <= 26, `one act at the peak: ${peak} %`);
  const all = [-4, -3, -2, -1, 0, 1];
  assert.ok(conceptionRate({ offsets: all, prot: true, tag: 'mc-prot' }) < 3, 'protected');
  assert.ok(conceptionRate({ offsets: all, p: profile({ ...PREG, contraception: 'pill' }), tag: 'mc-pill' }) < 0.5, 'pill');
  assert.ok(conceptionRate({ offsets: all, p: profile({ ...PREG, contraception: 'iud' }), tag: 'mc-iud' }) < 0.1, 'iud');
  const missed = conceptionRate({ offsets: all, p: profile({ ...PREG, contraception: 'pill' }), pillMissed: true, tag: 'mc-miss' });
  assert.ok(missed > 8 && missed < 15, `a missed pill (only when a scene says so): ${missed} %`);
  assert.equal(conceptionRate({ n: 500, offsets: all, p: profile({ age: 28 }), tag: 'mc-off' }), 0, 'pregnancy off: never');
  assert.ok(conceptionRate({ n: 2000, offsets: all, p: profile({ ...PREG, age: 42 }), tag: 'mc-42' }) < 10, 'age 42');
});

test('cycle: each cycle runs cycleLength ± 2 (none on the pill), deterministic per Kin and cycle start', () => {
  const p = profile();
  const lengths = new Map();
  for (let i = 0; i < 2000; i += 1) {
    const cs = stepCycle(null, { profile: p, kinId: `fl-${i}`, day: '2026-01-01' });
    const len = cycleNumbers(cs, p).length;
    lengths.set(len, (lengths.get(len) || 0) + 1);
  }
  assert.deepEqual([...lengths.keys()].sort(), [26, 27, 28, 29, 30]);
  const share = (len) => lengths.get(len) / 2000;
  assert.ok(share(28) > 0.25 && share(28) < 0.35);
  assert.ok(share(26) > 0.06 && share(26) < 0.14);
  const pill = profile({ contraception: 'pill' });
  for (let i = 0; i < 200; i += 1) assert.equal(cycleNumbers(stepCycle(null, { profile: pill, kinId: `fl-${i}`, day: '2026-01-01' }), pill).length, 28);
  assert.deepEqual(cycleRolls('k', '2026-01-01'), cycleRolls('k', '2026-01-01'));
  // Caught up months later, the same cycles as day by day.
  let a = null;
  for (let d = 0; d < 200; d += 1) a = stepCycle(a, { profile: p, kinId: 'k-cu', day: addDays('2026-01-01', d) });
  const b = stepCycle(null, { profile: p, kinId: 'k-cu', day: addDays('2026-01-01', 199) });
  assert.equal(b.start, a.start);
  assert.equal(b.fluct, a.fluct);
  assert.equal(b.viable, a.viable);
});

test('cycle: stress before ovulation delays it 1–3 days, the fertile window never flickers, nothing after ovulation or on the pill', () => {
  const p = profile();
  const run = (pp, stressDays, kind = 'severe', days = 40) => {
    let cs = known(pp);
    const seen = [];
    for (let d = 0; d < days; d += 1) {
      const day = addDays('2026-01-01', d);
      // The rollover into day d + 1 carries the stressors of the day that ended (cycle day d).
      const stressors = stressDays.includes(d) ? { severe: kind === 'severe', mild: kind === 'mild' } : { severe: false, mild: false };
      cs = stepCycle(cs, { profile: pp, kinId: 'k-stress', day, stressors });
      seen.push({ day, ...cycleView(cs, pp, day), start: cs.start });
    }
    return seen;
  };
  const calm = run(p, []);
  assert.equal(calm.find((x) => x.start === '2026-01-29').day, 1, 'a 28-day cycle with no fluctuation');
  const flu = run(p, [11, 12]);
  const fertile = flu.filter((x) => x.phase === 'fertile' && x.start === '2026-01-01').map((x) => x.day);
  assert.deepEqual(fertile, [10, 11, 12, 13, 14, 15, 16, 17, 18], 'begun on day 10, stretched to ovulation 16 + 2');
  assert.equal(flu.find((x) => x.day === 1 && x.start !== '2026-01-01').start, '2026-01-31', '2 days late');
  assert.equal(flu[28].phase, 'late');
  assert.equal(flu[28].late, 1);
  assert.equal(cycleText(flu[28]), '[cycle] Period is 1 day late.');
  assert.equal(cycleText(flu[29]), '[cycle] Period is 2 days late.');
  const capped = run(p, [2, 3, 4, 5, 6, 7, 8]);
  assert.equal(capped.find((x) => x.day === 1 && x.start !== '2026-01-01').start, '2026-02-01', 'at most 3 days');
  const mild = run(p, [5]);
  assert.equal(mild.find((x) => x.day === 1 && x.start !== '2026-01-01').start, '2026-01-30', 'exhaustion: +0.5, rounds to a day');
  assert.equal(run(p, [14, 15, 16]).find((x) => x.day === 1 && x.start !== '2026-01-01').start, '2026-01-29', 'from ovulation on: nothing');
  assert.equal(run(p, [13]).find((x) => x.day === 1 && x.start !== '2026-01-01').start, '2026-01-30', 'the day before ovulation counts (judged on the day that ended)');
  assert.equal(run(profile({ contraception: 'pill' }), [5, 6, 7]).find((x) => x.day === 1 && x.start !== '2026-01-01').start, '2026-01-29', 'the pill: nothing');
  // The stressors, read at the rollover.
  const none = cycleStressors({});
  assert.deepEqual(none, { severe: false, mild: false });
  assert.equal(cycleStressors({ healthBefore: { condition: 'flu', stage: 'start' } }).severe, true);
  assert.equal(cycleStressors({ healthAfter: { condition: 'cold', stage: 'peak' } }).severe, true);
  assert.equal(cycleStressors({ healthBefore: { condition: 'cold', stage: 'recovery' } }).severe, false);
  assert.equal(cycleStressors({ healthBefore: { condition: 'headache', stage: 'peak' } }).severe, false);
  assert.equal(cycleStressors({ balance: 'strong_deficit', intake: 2 }).severe, true);
  assert.equal(cycleStressors({ balance: 'strong_deficit', intake: 0 }).severe, false, 'no meals read: not a real deficit');
  assert.equal(cycleStressors({ state: { lastNightSleepHours: 4 } }).mild, true);
  assert.equal(cycleStressors({ flags: { overtraining: true } }).mild, true);
});

test('cycle: a flu at the rollover delays the period through simulate', () => {
  const p = profile({ lastPeriod: '2026-01-01' });
  const go = (health) => {
    let state = { ...emptyEngine(), cycleState: known(p) };
    let h = health;
    let t = Date.parse('2026-01-03T12:00:00Z');
    for (let i = 0; i < 6; i += 1) {
      const r = simulate({ values: { hunger: 70 }, state, from: new Date(t), to: new Date(t + 24 * H), profile: p, tz: 'UTC', health: h, kinId: 'k-flu' });
      state = r.state; h = health; t += 24 * H;
    }
    return state.cycleState;
  };
  assert.equal(go(null).stress, 0);
  assert.equal(go({ condition: 'flu', stage: 'peak', progress: 0.5, baseHours: 1e6, onsetAt: null, day: 1, days: 1 }).stress, 3);
});

/** A run series: simulate in pieces ending at each cut, an unprotected act at each `acts` time. */
function series({ p, tz, kinId, from, to, cuts, acts = [] }) {
  const stops = [...new Set([...cuts, ...acts, to])].filter((t) => t > from && t <= to).sort((a, b) => a - b);
  let state = { ...emptyEngine() };
  let values = { hunger: 70 };
  let health = null;
  let t = from;
  const starts = new Set();
  for (const stop of stops) {
    const r = simulate({ values, state, from: new Date(t), to: new Date(stop), profile: p, tz, kinId, health });
    ({ values, state, health } = r);
    if (acts.includes(stop)) applyCycleEvents({ state, profile: p, events: [{ kind: 'intimacy', protected: false }], at: new Date(stop), tz, kinId });
    if (state.cycleState) starts.add(state.cycleState.start);
    t = stop;
  }
  return { cs: state.cycleState, starts: [...starts] };
}

test('cycle: the same period starts and conception however the runs are cut (long, 15 min, 6 h 11 min), UTC and São Paulo', () => {
  for (const tz of ['UTC', 'America/Sao_Paulo']) {
    const p = profile({ ...PREG, lastPeriod: '2026-01-05' });
    const from = Date.parse('2026-01-10T12:00:00Z');
    const to = from + 75 * 24 * H;
    // Noon on the person's clock, every day from 1 Feb to 20 Feb: across the second cycle's fertile window.
    const acts = [];
    for (let d = 0; d < 20; d += 1) acts.push(startOfDay(new Date(Date.parse(addDays('2026-02-01', d)) + 15 * H), tz).getTime() + 12 * H);
    const every = (ms) => { const out = []; for (let t = from + ms; t < to; t += ms) out.push(t); return out; };
    // A Kin that conceives in this scenario (most do: ~98 % of viable cycles).
    let kinId = null;
    let long = null;
    for (let i = 0; i < 40 && !kinId; i += 1) {
      const r = series({ p, tz, kinId: `det-${i}`, from, to, cuts: every(10 * 24 * H), acts });
      if (r.cs && r.cs.pregnancy) { kinId = `det-${i}`; long = r; }
    }
    assert.ok(kinId, 'a Kin that conceives');
    const quarter = series({ p, tz, kinId, from, to, cuts: every(15 * 60000), acts });
    const odd = series({ p, tz, kinId, from, to, cuts: every(6 * H + 11 * 60000), acts });
    assert.deepEqual(quarter.cs, long.cs, `${tz}: 15 min = long`);
    assert.deepEqual(odd.cs, long.cs, `${tz}: 6 h 11 min = long`);
    assert.deepEqual(odd.starts, quarter.starts);
    // Without pregnancy, over four months: the same starts.
    const q = profile({ lastPeriod: '2026-01-05' });
    const to2 = from + 120 * 24 * H;
    const every2 = (ms) => { const out = []; for (let t = from + ms; t < to2; t += ms) out.push(t); return out; };
    const a = series({ p: q, tz, kinId: 'det-free', from, to: to2, cuts: every2(13 * 24 * H) });
    const b = series({ p: q, tz, kinId: 'det-free', from, to: to2, cuts: every2(15 * 60000) });
    const c = series({ p: q, tz, kinId: 'det-free', from, to: to2, cuts: every2(6 * H + 11 * 60000) });
    assert.deepEqual(b.cs, a.cs);
    assert.deepEqual(c.cs, a.cs);
    assert.deepEqual(c.starts, b.starts);
    assert.ok(b.starts.length >= 4, 'four cycles or more');
  }
});

test('cycle: nothing is told at conception; the first sign is the late period; told after 21 days late or a test', () => {
  const p = profile(PREG);
  let cs = known(p);
  cs = recordIntimacy(cs, p, '2026-01-14', { kinId: 'k', protected: false });
  // Force the outcome for this test: a viable cycle and a roll under the chance (the Monte Carlo covers the odds).
  if (!cs.pregnancy) cs = { ...cs, pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: false, toldBy: null, toldOn: null } };
  assert.equal(cs.pregnancy.lmp, '2026-01-01', 'effective LMP = ovulation − 13 days');
  const texts = [];
  for (let d = 13; d < 28; d += 1) {
    const day = addDays('2026-01-01', d);
    cs = stepCycle(cs, { profile: p, kinId: 'k', day });
    const v = cycleView(cs, p, day);
    assert.notEqual(v.phase, 'pregnant');
    texts.push(cycleText(v));
  }
  assert.ok(texts.every((t) => t === null || !/pregnan/i.test(t)), 'no word of it before the period is due');
  const late = (n) => { const day = addDays('2026-01-01', 27 + n); cs = stepCycle(cs, { profile: p, kinId: 'k', day }); return cycleView(cs, p, day); };
  assert.equal(cycleText(late(1)), '[cycle] Period is 1 day late.');
  assert.equal(cycleText(late(3)), '[cycle] Period is 3 days late.');
  assert.equal(cycleText(late(8)), '[cycle] Period is 8 days late; some queasiness and tiredness lately.', 'week 5 on');
  const v20 = late(20);
  assert.equal(v20.phase, 'late');
  assert.equal(v20.pregnancy.told, false, 'the screen sees it, marked not known');
  const v21 = late(21);
  assert.equal(v21.phase, 'pregnant');
  assert.equal(cs.pregnancy.toldBy, 'late');
  assert.equal(cycleText(v21), '[cycle] Pregnant, week 6 (first trimester): tiredness, morning nausea, frequent bathroom trips.');
  // A test in a scene tells it at once.
  let t = { ...known(p), pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: false, toldBy: null, toldOn: null } };
  t = recordPregnancyTest(t, p, '2026-01-31', { kinId: 'k' });
  assert.equal(t.pregnancy.toldBy, 'test');
  assert.equal(cycleView(t, p, '2026-01-31').phase, 'pregnant');
  const none = recordPregnancyTest(known(p), p, '2026-01-20', { kinId: 'k' });
  assert.equal(none.pregnancy, null, 'a test without a pregnancy changes nothing');
  // Through a scene: the pregnancy_test event.
  const state = { cycleState: { ...known(p), pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: false, toldBy: null, toldOn: null } } };
  const out = applySceneEvents({ values: {}, state, profile: p, events: [{ kind: 'pregnancy_test' }], at: new Date('2026-01-31T12:00:00Z'), kinId: 'k', tz: 'UTC' });
  assert.ok(out.applied.includes('cycle'));
  assert.equal(state.cycleState.pregnancy.told, true);
  // An intimacy act without protection info, or without a Kin, never conceives.
  const st = { cycleState: known(p) };
  applySceneEvents({ values: {}, state: st, profile: p, events: [{ kind: 'intimacy' }], at: new Date('2026-01-13T12:00:00Z'), kinId: 'k', tz: 'UTC' });
  assert.equal(st.cycleState.pregnancy, null);
  assert.equal(applyCycleEvents({ state: st, profile: p, events: [{ kind: 'intimacy', protected: false }], at: new Date('2026-01-13T12:00:00Z') }), false);
});

test('cycle: trimesters at 90 and 188 days, labor at 280, 42 days of postpartum, then the cycle starts again', () => {
  const p = profile(PREG);
  let cs = { ...known(p), pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: true, toldBy: 'test', toldOn: '2026-02-01' } };
  const at = (ga) => { const day = addDays('2026-01-01', ga); cs = stepCycle(cs, { profile: p, kinId: 'k', day }); return cycleView(cs, p, day); };
  const seen = {};
  for (let ga = 13; ga < 330; ga += 1) {
    const v = at(ga);
    seen[ga] = v;
  }
  assert.equal(seen[90].pregnancy.trimester, 1);
  assert.equal(seen[90].fx, 't1');
  assert.equal(seen[91].pregnancy.trimester, 2);
  assert.equal(seen[188].pregnancy.trimester, 2);
  assert.equal(seen[189].pregnancy.trimester, 3);
  assert.equal(seen[189].fx, 't3');
  assert.equal(cycleText(seen[100]), '[cycle] Pregnant, week 14 (second trimester): steadier energy, a bigger appetite.');
  assert.equal(cycleText(seen[200]), '[cycle] Pregnant, week 28 (third trimester): a heavy belly, tires quickly, frequent bathroom trips, harder to sleep well.');
  assert.equal(seen[279].phase, 'pregnant');
  assert.equal(seen[280].phase, 'labor');
  assert.equal(cycleText(seen[280]), '[cycle] Contractions have started.');
  assert.equal(seen[281].phase, 'postpartum');
  assert.equal(seen[281].postpartumWeek, 1);
  assert.equal(cycleText(seen[281]), '[cycle] Postpartum, week 1 of 6: recovering after giving birth, no period yet.');
  assert.equal(seen[321].phase, 'postpartum');
  assert.equal(seen[321].postpartumWeek, 6);
  assert.equal(seen[322].phase, 'period', 'the cycle resumes with a fresh start');
  assert.equal(seen[322].day, 1);
  assert.equal(cs.start, addDays('2026-01-01', 322));
  // A look ahead (no step) past the term reads labor on its day too.
  const preg = { ...known(p), pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: true, toldBy: 'test', toldOn: null } };
  assert.equal(cycleView(preg, p, addDays('2026-01-01', 280)).phase, 'labor');
  // Turning pregnancy off clears it: a new cycle starts that day.
  const off = stepCycle(preg, { profile: profile(), kinId: 'k', day: '2026-03-15', seen: true });
  assert.equal(off.pregnancy, null);
  assert.equal(cycleView(off, profile(), '2026-03-15').day, 1);
});

test('cycle: effects on the needs, in the factor list, by profile', () => {
  const base = normalizeProfile({ age: 35 });
  const mom = (p, phase, extra = {}) => ({ asleep: false, sleepQuality: 1, values: { energy: 80, mental: 80 }, health: null, phase, profile: { ...base, ...p }, state: {}, at: new Date('2026-01-10T15:00:00Z'), tz: 'UTC', ...extra });
  const desire = (p, phase) => -rateOf('desire', mom({ libido: 'medium', ...p }, phase)).perHour;
  assert.ok(Math.abs(desire({}, 'period_heavy') - 2.1) < 1e-9);
  assert.equal(desire({ periodLibido: 'neutral' }, 'period_light'), 3);
  assert.ok(Math.abs(desire({ periodLibido: 'rises' }, 'period_light') - 3.6) < 1e-9);
  assert.ok(Math.abs(desire({}, 'fertile') - 4.2) < 1e-9);
  assert.equal(desire({}, 'postpartum'), 1.5);
  const factors = rateOf('energy', mom({}, 'period_heavy')).factors.map((f) => `${f.label} ${f.value}`);
  assert.ok(factors.includes('Period (heavy days) × 1.25'), factors.join(' | '));
  const hunger = (phase, extra) => -rateOf('hunger', mom({}, phase, extra)).perHour;
  assert.equal(hunger('t2'), 11.5);
  assert.equal(hunger('t1', { nausea: true, at: new Date('2026-01-10T08:00:00Z') }), 7, 'a nausea morning');
  assert.equal(hunger('t1', { nausea: true, at: new Date('2026-01-10T15:00:00Z') }), 10, 'not in the afternoon');
  assert.equal(hunger('t1', { nausea: false, at: new Date('2026-01-10T08:00:00Z') }), 10, 'not on other days');
  assert.equal(-rateOf('bladder', mom({}, 't3')).perHour, 18);
  assert.equal(-rateOf('bladder', mom({}, 't1')).perHour, 15);
  const q = (phase, p = {}) => bedtimeQuality({ values: {}, health: null, phase, profile: { ...base, ...p }, at: new Date('2026-01-10T23:00:00Z') });
  assert.equal(q('period_heavy'), 0.9);
  assert.equal(q('period_light'), 1);
  assert.equal(q('t3'), 0.85);
  assert.equal(q('period_heavy', { contraception: 'pill' }), 0.95);
  assert.equal(cycleEffects('fertile', base).mental, 0);
  assert.equal(cycleEffects(null, base), null);
});

test('cycle: the exact phrases told to the Kin', () => {
  const e = (x) => cycleText({ day: 1, length: 28, late: 0, flow: null, cramps: 0, pregnancy: null, postpartumWeek: null, ...x });
  assert.equal(e({ phase: 'period', day: 1, flow: 'heavy', cramps: 1 }), '[cycle] Period, day 1: heavy flow, cramps.');
  assert.equal(e({ phase: 'period', day: 2, flow: 'heavy', cramps: 2 }), '[cycle] Period, day 2: heavy flow, strong cramps.');
  assert.equal(e({ phase: 'period', day: 1, flow: 'heavy', cramps: 0 }), '[cycle] Period, day 1: heavy flow.');
  assert.equal(e({ phase: 'period', day: 4, flow: 'light' }), '[cycle] Period, day 4: lighter flow.');
  assert.equal(e({ phase: 'fertile', day: 13 }), '[cycle] Mid-cycle: fertile days on the calendar.');
  assert.equal(e({ phase: 'pms', day: 25 }), '[cycle] Period due in a few days.');
  assert.equal(e({ phase: 'none', day: 8 }), null);
  assert.equal(e({ phase: 'late', late: 1 }), '[cycle] Period is 1 day late.');
  assert.equal(e({ phase: 'late', late: 4, pregnancy: { week: 4, trimester: 1, told: false } }), '[cycle] Period is 4 days late.');
  assert.equal(e({ phase: 'late', late: 9, pregnancy: { week: 5, trimester: 1, told: false } }), '[cycle] Period is 9 days late; some queasiness and tiredness lately.');
  assert.equal(e({ phase: 'pregnant', pregnancy: { week: 8, trimester: 1, told: true } }), '[cycle] Pregnant, week 8 (first trimester): tiredness, morning nausea, frequent bathroom trips.');
  assert.equal(e({ phase: 'pregnant', pregnancy: { week: 8, trimester: 1, told: false } }), null, 'never an untold pregnancy');
  assert.equal(e({ phase: 'labor' }), '[cycle] Contractions have started.');
  assert.equal(e({ phase: 'postpartum', postpartumWeek: 3 }), '[cycle] Postpartum, week 3 of 6: recovering after giving birth, no period yet.');
  assert.equal(CYCLE_KEY, 'cycle');
  assert.equal(CYCLE_TTL_HOURS, 6);
});

test('cycle: the profile: old pill → contraception, new fields with defaults, built-in names never pass', () => {
  assert.equal(normalizeProfile({ pill: true }).contraception, 'pill');
  assert.equal(normalizeProfile({ pill: true, contraception: 'iud' }).contraception, 'iud');
  assert.equal(normalizeProfile({ pill: false }).contraception, 'none');
  assert.equal('pill' in normalizeProfile({ pill: true }), false);
  const d = normalizeProfile(null);
  assert.equal(d.symptoms, 'moderate');
  assert.equal(d.periodLibido, 'drops');
  assert.equal(d.contraception, 'none');
  assert.equal(d.pregnancyEnabled, false);
  assert.equal(normalizeProfile({ pregnancyEnabled: 'yes' }).pregnancyEnabled, false);
  for (const bad of ['constructor', '__proto__', 'toString', 'condom']) {
    const p = normalizeProfile({ symptoms: bad, periodLibido: bad, contraception: bad, fertility: bad });
    assert.deepEqual([p.symptoms, p.periodLibido, p.contraception, p.fertility], ['moderate', 'drops', 'none', 'usual'], bad);
    assert.equal(cycleEffects(bad, profile()), null);
    assert.equal(normalizeEntry({ cycle: { phase: bad, day: 3 } }).cycle, null);
  }
  // A raw profile with a built-in name still reads the defaults.
  const raw = { cycle: true, cycleLength: 28, lastPeriod: '2026-01-01', symptoms: 'constructor', periodLibido: '__proto__', contraception: 'toString', fertility: 'constructor', age: 28 };
  assert.equal(cycleEffects('period_heavy', raw).mult.desire, 0.7);
  assert.equal(cycleEffects('period_heavy', raw).mental, 0.15);
  assert.equal(viableChance(raw), 0.33);
});

test('cycle: the saved state is normalized; a damaged one falls back or re-seeds', () => {
  const s = normalizeStatus({ kins: { k: { engine: { cycleState: { seed: '2026-01-01|28', start: '2026-01-29', fluct: 9, stress: 2.3, fertileFrom: 'x', viable: 'yes', pregnancy: { conceivedOn: '2026-01-14', lmp: 'soon' } } } } } });
  const cs = s.kins.k.engine.cycleState;
  assert.deepEqual([cs.fluct, cs.stress, cs.fertileFrom, cs.viable, cs.pregnancy], [2, 2.5, null, false, null]);
  assert.equal(normalizeStatus({ kins: { k: { engine: { cycleState: { seed: 'x', start: '2026-02-31' } } } } }).kins.k.engine.cycleState, null);
  assert.equal(normalizeStatus({ kins: { k: { engine: { cycleState: { seed: 'x', start: '2026-02-01', pregnancy: { conceivedOn: '2026-01-01', lmp: '2026-02-01' } } } } } }).kins.k.engine.cycleState.pregnancy, null, 'an lmp after conception');
  // The 0.5.0 note record reads as a key, so the new note goes out once.
  const n = normalizeStatus({ kins: { k: { engine: { cycleNote: { phase: 'pms', at: '2026-01-01T00:00:00Z' } } } } }).kins.k.engine.cycleNote;
  assert.deepEqual(n, { key: 'pms', at: '2026-01-01T00:00:00Z' });
  // Far-future values (a clock that jumped) are not believed.
  const p = profile();
  assert.equal(saneCycle({ ...seedCycle(p, null), start: '2027-05-01' }, p, '2026-02-01'), null);
  assert.equal(saneCycle({ ...seedCycle(p, null), lastDay: '2027-05-01' }, p, '2026-02-01').lastDay, null);
  assert.equal(saneCycle({ ...seedCycle(p, null), pregnancy: { lmp: '2026-03-01', conceivedOn: '2026-03-14', told: false } }, p, '2026-02-01').pregnancy, null);
  const future = profile({ lastPeriod: '2026-03-01' });
  assert.ok(saneCycle(seedCycle(future, null), future, '2026-02-01'), 'a last period set ahead in the profile is kept');
  assert.equal(cycleView(seedCycle(future, null), future, '2026-02-01'), null, 'and nothing shows before it');
});

test('cycle: editing the last period or the length in the profile re-seeds; the run never writes settings', async () => {
  const p = profile({ lastPeriod: '2026-01-01' });
  let cs = null;
  for (let d = 0; d < 40; d += 1) cs = stepCycle(cs, { profile: p, kinId: 'k-seed', day: addDays('2026-01-01', d) });
  const moved = profile({ lastPeriod: '2026-02-05' });
  const re = stepCycle(cs, { profile: moved, kinId: 'k-seed', day: '2026-02-09' });
  assert.equal(re.start, '2026-02-05');
  assert.equal(cycleView(re, moved, '2026-02-09').day, 5);
  const longer = profile({ lastPeriod: '2026-01-01', cycleLength: 33 });
  const re2 = stepCycle(cs, { profile: longer, kinId: 'k-seed', day: addDays('2026-01-01', 39) });
  assert.equal(re2.seed, '2026-01-01|33');
  assert.equal(stepCycle(cs, { profile: profile({ cycle: false }), kinId: 'k-seed', day: '2026-02-09' }), null, 'cycle off: no state');
  // Through the program: settings.json is only read.
  const fake = fakeKindroid({ profile: { cycle: true, lastPeriod: '2026-11-04' } });
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  const settingsBefore = fake.files.get('settings.json');
  fake.advance(15);
  await run({ trigger: 'schedule' });
  assert.equal(fake.files.get('settings.json'), settingsBefore);
  assert.ok(!fake.calls.some((c) => c[0] === 'put' && c[1] === 'settings.json'));
  assert.equal(fake.entry().engine.cycleState.seed, '2026-11-04|28');
  fake.settings({ profiles: { k1: { cycle: true, lastPeriod: '2026-11-20' } } });
  fake.advance(15);
  await run({ trigger: 'schedule' });
  assert.equal(fake.entry().engine.cycleState.start, '2026-11-20');
  assert.equal(fake.entry().cycle.day, 9);
});

test('cycle: a look ahead (nextChanges) and a simulate without a Kin draw and save nothing', () => {
  const p = profile({ lastPeriod: '2026-01-01' });
  const cs = stepCycle(null, { profile: p, kinId: 'k-la', day: '2026-01-27' });
  const state = { ...emptyEngine(), cycleState: cs, day: '2026-01-27' };
  const copy = structuredClone(state);
  nextChanges({ values: { hunger: 60, energy: 60 }, state, now: new Date('2026-01-27T20:00:00Z'), profile: p, tz: 'UTC', health: null });
  assert.deepEqual(state, copy);
  const r = simulate({ values: { hunger: 60 }, state, from: new Date('2026-01-27T20:00:00Z'), to: new Date('2026-02-03T20:00:00Z'), profile: p, tz: 'UTC' });
  assert.deepEqual(r.state.cycleState, cs, 'no Kin: the cycle state is not moved');
  assert.deepEqual(state, copy);
});

test('cycle: through the runs, the note is renewed before its 6 h lapse and a renewal does not count', async () => {
  const fake = fakeKindroid({ profile: { cycle: true, lastPeriod: '2026-11-04' } });
  const run = (event) => runProgram({ event, kin: fake.kin, clock: fake.clock, retryAfterMs: 1 });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'start' } });
  await run({ trigger: 'action', action: 'update_status', input: { kin: 'k1', op: 'track' } });
  const first = fake.tells().filter((c) => c[2].key === 'cycle');
  assert.equal(first.length, 1);
  assert.equal(first[0][2].ttl, 6);
  let lastSent = fake.clock().getTime();
  let renewals = 0;
  for (let i = 0; i < 40; i += 1) {
    const before = fake.entry();
    fake.advance(15);
    fake.calls.length = 0;
    await run({ trigger: 'schedule' });
    const after = fake.entry();
    const tells = fake.tells();
    const cyc = tells.filter((c) => c[2].key === 'cycle');
    if (cyc.length) {
      lastSent = fake.clock().getTime();
      if (before.engine.cycleNote.key === after.engine.cycleNote.key && tells.length === 1 && before.engine.day === after.engine.day) {
        assert.equal(after.tellsToday, before.tellsToday, 'a renewal is not a new note');
        renewals += 1;
      }
    }
    if (after.cycle && cycleText(after.cycle)) assert.ok(fake.clock().getTime() - lastSent < 6 * H, 'never lapses while it holds');
  }
  assert.ok(renewals >= 1);
  assert.equal(cycleNote({ cycle: fake.entry().cycle, note: fake.entry().engine.cycleNote, now: fake.clock() }), null);
});

test('cycle: the status entry keeps the shape the screen reads', () => {
  const p = profile({ ...PREG, lastPeriod: '2026-01-01' });
  const entry = normalizeEntry({ phase: 'tracking', needs: { hunger: { value: 70 } }, engine: { ...emptyEngine(), at: '2026-01-02T10:00:00Z', values: { hunger: 70 } } });
  const a = advance(entry, { profile: p, tz: 'UTC', now: new Date('2026-01-02T10:00:00Z'), kinId: 'k-entry' });
  const n = normalizeEntry(a);
  assert.deepEqual(Object.keys(n.cycle), ['phase', 'day', 'length', 'late', 'flow', 'cramps', 'pregnancy', 'postpartumWeek']);
  assert.equal(n.cycle.phase, 'period');
  assert.equal(n.cycle.day, 2);
  assert.equal(n.cycle.flow, 'heavy');
  assert.equal(n.cycle.cramps, 1);
  assert.equal(n.engine.cycleState.start, '2026-01-01');
  assert.ok(n.needs.energy === undefined || true);
  assert.equal(daysBetween(n.engine.cycleState.start, dayKey(new Date('2026-01-02T10:00:00Z'), 'UTC')), 1);
});

// ------------------------------------------------------------ review of Phase 3b: regressions

const pregnantOn = (p, extra = {}, preg = {}) => ({ ...known(p), lastDay: '2026-01-13', ...extra,
  pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: false, toldBy: null, toldOn: null, ...preg } });

test('review 1: conception changes nothing the Kin can see: the fertile days, their note and Desire go on', () => {
  const p = profile(PREG);
  const plain = { ...known(p), lastDay: '2026-01-13', fertileFrom: 10 };
  const preg = { ...plain, pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', told: false, toldBy: null, toldOn: null } };
  for (let d = 13; d <= 28; d += 1) {
    const day = addDays('2026-01-01', d - 1);
    const a = cycleView(plain, p, day);
    const b = cycleView(preg, p, day);
    assert.equal(b.phase, a.phase, `day ${d}`);
    assert.equal(b.fx, a.fx, `day ${d}`);
    assert.equal(cycleText(b), cycleText(a), `day ${d}`);
    assert.equal(b.pregnancy.told, false, 'the truth rides along for the screen');
  }
  assert.equal(cycleView(preg, p, '2026-01-15').phase, 'fertile');
  assert.equal(cycleText(cycleView(preg, p, '2026-01-16')), '[cycle] Mid-cycle: fertile days on the calendar.');
  const desire = (cs) => rateOf('desire', { asleep: false, sleepQuality: 1, values: { energy: 80, mental: 80 }, health: null, phase: cycleView(cs, p, '2026-01-15').fx, profile: p, state: {}, at: new Date('2026-01-15T15:00:00Z'), tz: 'UTC' }).perHour;
  assert.equal(desire(preg), desire(plain));
});

test('review 2: editing the dates or turning the cycle off never ends a pregnancy or a postpartum; only pregnancy off does', () => {
  const p = profile(PREG);
  const told = pregnantOn(p, {}, { told: true, toldBy: 'test', toldOn: '2026-02-01' });
  const day = '2026-03-01';
  const moved = stepCycle(told, { profile: profile({ ...PREG, lastPeriod: '2026-02-20' }), kinId: 'k', day });
  assert.ok(moved.pregnancy, 'a new last period keeps it');
  assert.equal(moved.seed, '2026-02-20|28', 'only the seed follows');
  assert.equal(cycleView(moved, profile({ ...PREG, lastPeriod: '2026-02-20' }), day).phase, 'pregnant');
  assert.ok(stepCycle(told, { profile: profile({ ...PREG, cycleLength: 33 }), kinId: 'k', day }).pregnancy, 'a new length keeps it');
  const off = stepCycle(told, { profile: profile({ ...PREG, cycle: false }), kinId: 'k', day });
  assert.deepEqual(off, told, 'cycle off: kept as it is');
  assert.equal(cycleView(off, profile({ ...PREG, cycle: false }), day), null, 'and silent');
  assert.deepEqual(stepCycle(told, { profile: profile({ ...PREG, lastPeriod: null }), kinId: 'k', day }), told, 'date cleared: kept');
  const back = stepCycle(off, { profile: profile(PREG), kinId: 'k', day: '2026-03-02' });
  assert.equal(cycleView(back, profile(PREG), '2026-03-02').phase, 'pregnant', 'the cycle back on: still pregnant');
  assert.equal(stepCycle(told, { profile: profile(), kinId: 'k', day, seen: true }).pregnancy, null, 'pregnancy off ends it');
  assert.equal(stepCycle(told, { profile: profile({ cycle: false }), kinId: 'k', day, seen: true }), null, 'pregnancy and cycle off: gone');
  // A postpartum: kept through a seed change, then a fresh cycle when it ends.
  const pp = { ...known(p), lastDay: '2026-10-10', laborDay: '2026-10-08', postpartumUntil: '2026-11-19' };
  const pp2 = stepCycle(pp, { profile: profile({ ...PREG, lastPeriod: '2026-10-15' }), kinId: 'k', day: '2026-10-20' });
  assert.equal(pp2.postpartumUntil, '2026-11-19');
  assert.equal(cycleView(pp2, profile({ ...PREG, lastPeriod: '2026-10-15' }), '2026-10-20').phase, 'postpartum');
  const after = stepCycle(pp2, { profile: profile({ ...PREG, lastPeriod: '2026-10-15' }), kinId: 'k', day: '2026-11-19' });
  assert.equal(after.postpartumUntil, null);
  assert.equal(after.start, '2026-11-19');
  // The entry tells the screen one is under way, even with the cycle off.
  const entry = normalizeEntry({ phase: 'tracking', needs: { hunger: { value: 70 } }, engine: { ...emptyEngine(), at: '2026-03-01T10:00:00Z', values: { hunger: 70 }, cycleState: told } });
  const a = advance(entry, { profile: profile({ ...PREG, cycle: false }), tz: 'UTC', now: new Date('2026-03-01T10:00:00Z'), kinId: 'k' });
  assert.equal(a.cycle, null);
  assert.deepEqual(normalizeEntry(a).cycleHeld, { kind: 'pregnancy', told: true });
});

test('review 2: the profile warns, in fixed words, that the dates do not end a pregnancy and pregnancy off does', async () => {
  const restore = { document: globalThis.document, Node: globalThis.Node };
  class FakeNode { constructor() { this.children = []; this.attrs = {}; this.text = ''; } }
  class FakeEl extends FakeNode {
    append(...c) { this.children.push(...c); }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener() {}
  }
  globalThis.Node = FakeNode;
  globalThis.document = { createElement: () => new FakeEl(), createTextNode: (t) => Object.assign(new FakeNode(), { text: t }) };
  try {
    const { renderProfile } = await import('../src/screen/views/profile.js');
    const textOf = (n) => (Array.isArray(n) ? n.map(textOf).join('') : n ? n.text + n.children.map(textOf).join('') : '');
    const find = (n, id) => (Array.isArray(n) ? n.map((x) => find(x, id)).find(Boolean) : n && (n.attrs && n.attrs['data-testid'] === id ? n : n.children.map((x) => find(x, id)).find(Boolean)));
    const view = (held, draft) => ({ S: { draft: normalizeProfile(draft), savedAt: null }, store: { entryOf: () => normalizeEntry({ cycleHeld: held }), setDraft() {}, saveProfile() {} }, now: new Date(), tz: 'UTC' });
    const kin = { id: 'k1', name: 'Bianca' };
    const on = renderProfile(view({ kind: 'pregnancy', told: false }, { cycle: true, lastPeriod: '2026-01-01', pregnancyEnabled: true }), kin);
    assert.equal(textOf(find(on, 'held-dates')).trim(), 'A pregnancy is under way. Changing the dates or turning the cycle off won’t end it; the cycle starts again after the weeks that follow the birth.');
    assert.equal(textOf(find(on, 'held-off')).trim(), 'Turning this off ends the pregnancy under way.');
    const offView = renderProfile(view({ kind: 'postpartum', told: false }, { cycle: false }), kin);
    assert.match(textOf(find(offView, 'held-dates')), /^ Bianca is in the weeks after giving birth\./);
    assert.equal(textOf(find(on, 'cycle-dates-help')), 'Where the cycle starts. Each cycle then runs a day or two shorter or longer on its own.', 're-review 4: no "starts it again" while held');
    const none = renderProfile(view(null, { cycle: true, lastPeriod: '2026-01-01', pregnancyEnabled: true }), kin);
    assert.match(textOf(find(none, 'cycle-dates-help')), /changing either starts it again from here\.$/);
    assert.equal(find(none, 'held-dates'), undefined);
    assert.equal(find(none, 'held-off'), undefined);
  } finally {
    globalThis.document = restore.document;
    globalThis.Node = restore.Node;
  }
});

test('review 3: an untold late pregnancy weighs like a late period (PMS) until the early signs on day 35', () => {
  const p = profile(PREG);
  const cs = pregnantOn(p);
  const at = (cycleDay) => cycleView(cs, p, addDays('2026-01-01', cycleDay - 1));
  for (const d of [29, 30, 35]) {
    assert.equal(at(d).phase, 'late', `day ${d}`);
    assert.equal(at(d).fx, 'pms', `day ${d}: as a late period`);
  }
  assert.equal(at(36).fx, 'early_pregnancy', 'gestational day 35');
  // The same as a non-pregnant cycle stretched late (+2 fluctuation, 1 day of stress).
  const late = { ...known(p), fluct: 2, stress: 1 };
  assert.equal(cycleView(late, p, addDays('2026-01-01', 28)).fx, 'pms');
  assert.equal(cycleView(late, p, addDays('2026-01-01', 28)).phase, 'late');
});

test('review 4: the stress of the day that ended counts against that day\'s place in the cycle', () => {
  const p = profile();
  const step = (cs, day, severe) => stepCycle(cs, { profile: p, kinId: 'k', day, stressors: { severe, mild: false } });
  let cs = { ...known(p), lastDay: '2026-01-13' };
  cs = step(cs, '2026-01-14', true); // the 13th (cycle day 13) was a flu day; ovulation on day 14
  assert.equal(cs.stress, 1);
  let cs2 = { ...known(p), lastDay: '2026-01-14' };
  cs2 = step(cs2, '2026-01-15', true); // the 14th: ovulation day itself
  assert.equal(cs2.stress, 0);
  // The last day of a cycle: its stress goes to that (ended) cycle, never to the new one.
  let cs3 = { ...known(p), lastDay: '2026-01-28' };
  cs3 = step(cs3, '2026-01-29', true);
  assert.equal(cs3.start, '2026-01-29');
  assert.equal(cs3.stress, 0);
});

test('review 5: a scene reads the cycle without moving it; the next rollover still runs forward', () => {
  const p = profile(PREG);
  const base = { ...known(p, { viable: false }), lastDay: '2026-01-12' };
  // Read before the rollover into the 13th (a scene dated just after midnight).
  assert.equal(recordIntimacy(base, p, '2026-01-13', { kinId: 'k', protected: false }), base, 'nothing happened: the same state');
  assert.equal(recordPregnancyTest(base, p, '2026-01-13', { kinId: 'k' }), base);
  const st = { cycleState: base };
  assert.equal(applyCycleEvents({ state: st, profile: p, events: [{ kind: 'intimacy', protected: false }, { kind: 'pregnancy_test' }], at: new Date('2026-01-13T00:05:00Z'), tz: 'UTC', kinId: 'k' }), false);
  const rolled = stepCycle(st.cycleState, { profile: p, kinId: 'k', day: '2026-01-13', stressors: { severe: true, mild: false } });
  assert.equal(rolled.stress, 1, 'the 12th\'s flu still counts');
  assert.equal(rolled.lastDay, '2026-01-13');
  // A conception read before the rollover keeps lastDay too.
  let found = null;
  for (let i = 0; i < 200 && !found; i += 1) {
    const kinId = `r5-${i}`;
    const s0 = { ...known(p), lastDay: '2026-01-12' };
    const s1 = recordIntimacy(s0, p, '2026-01-13', { kinId, protected: false });
    if (s1.pregnancy) found = { s1, kinId };
  }
  assert.ok(found);
  assert.equal(found.s1.lastDay, '2026-01-12');
  assert.equal(found.s1.nauseaDay, null);
  const told = recordPregnancyTest(found.s1, p, '2026-02-02', { kinId: found.kinId });
  assert.equal(told.lastDay, '2026-01-12');
  assert.equal(told.pregnancy.toldBy, 'test');
});

test('review 6: labor and the end of postpartum are kept only as a consistent pair', () => {
  const base = { seed: '2026-01-01|28', start: '2026-01-01' };
  assert.deepEqual([normalizeCycleState({ ...base, postpartumUntil: '2026-03-01' })].map((c) => [c.laborDay, c.postpartumUntil])[0], [null, null]);
  assert.deepEqual([normalizeCycleState({ ...base, laborDay: '2026-03-01' })].map((c) => [c.laborDay, c.postpartumUntil])[0], [null, null]);
  assert.deepEqual([normalizeCycleState({ ...base, laborDay: '2026-03-01', postpartumUntil: '2026-03-10' })].map((c) => [c.laborDay, c.postpartumUntil])[0], [null, null]);
  assert.deepEqual([normalizeCycleState({ ...base, laborDay: '2026-03-01', postpartumUntil: '2026-04-12' })].map((c) => [c.laborDay, c.postpartumUntil])[0], ['2026-03-01', '2026-04-12']);
  const p = profile(PREG);
  const broken = normalizeCycleState({ ...base, postpartumUntil: '2026-03-01' });
  assert.notEqual(cycleView(broken, p, '2026-01-24').phase, 'late', 'no phantom late period');
});

test('review 7: pregnancy turned off before the next step: views never read day 1 on every day, and agree with the step', () => {
  const p = profile();
  const cs = pregnantOn(profile(PREG), { lastDay: '2026-03-10' }, { told: true, toldBy: 'test', toldOn: '2026-02-01' });
  // Until a run sees the change, the state reads as it is held (not a period day 1 on every viewed day).
  assert.deepEqual(['2026-03-11', '2026-03-12', '2026-03-13'].map((d) => cycleView(cs, p, d).phase), ['pregnant', 'pregnant', 'pregnant']);
  const stepped = stepCycle(cs, { profile: p, kinId: 'k', day: '2026-03-12', seen: true });
  assert.equal(stepped.start, '2026-03-12', 'the step starts it on its own day');
  assert.equal(stepped.pregnancy, null);
  assert.deepEqual(['2026-03-12', '2026-03-13', '2026-03-14'].map((d) => cycleView(stepped, p, d).day), [1, 2, 3], 'consecutive days after');
});

// ------------------------------------------------------------ re-review of Phase 3b: regressions

test('re-review 1: a length edited during a pregnancy moves neither "late" nor the 21-day point', () => {
  const p28 = profile(PREG);
  let cs = pregnantOn(p28, { lastDay: '2026-02-03' }, { expected: 28 });
  const day = '2026-02-04'; // cycle day 35: 7 days late against 28
  assert.equal(cycleText(cycleView(cs, p28, day)), '[cycle] Period is 7 days late.');
  const p36 = profile({ ...PREG, cycleLength: 36 });
  cs = stepCycle(cs, { profile: p36, kinId: 'k', day });
  assert.equal(cycleText(cycleView(cs, p36, day)), '[cycle] Period is 7 days late.', 'not "due in a few days"');
  cs = stepCycle(cs, { profile: p36, kinId: 'k', day: '2026-02-17' }); // cycle day 48: 20 late
  assert.equal(cs.pregnancy.told, false);
  cs = stepCycle(cs, { profile: p36, kinId: 'k', day: '2026-02-18' }); // 21 late against 28
  assert.equal(cs.pregnancy.told, true);
  assert.equal(cs.pregnancy.toldBy, 'late');
  // Recorded at conception, and normalized.
  let found = null;
  for (let i = 0; i < 200 && !found; i += 1) {
    const s1 = recordIntimacy({ ...known(p28), lastDay: '2026-01-12' }, p28, '2026-01-13', { kinId: `rr1-${i}`, protected: false });
    if (s1.pregnancy) found = s1;
  }
  assert.equal(found.pregnancy.expected, 28);
  const n = normalizeCycleState({ seed: 'x', start: '2026-01-01', pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01', expected: 99 } });
  assert.equal(n.pregnancy.expected, 40);
  assert.equal(normalizeCycleState({ seed: 'x', start: '2026-01-01', pregnancy: { conceivedOn: '2026-01-14', lmp: '2026-01-01' } }).pregnancy.expected, null, 'an older record: the profile length');
});

test('re-review 2: pregnancy turned off ends it on the day a run sees it, not back at the start of a gap', () => {
  const pOff = profile();
  const cs = pregnantOn(profile(PREG), { lastDay: '2026-03-01' }, { told: true, toldBy: 'test', toldOn: '2026-02-01' });
  const entry = normalizeEntry({ phase: 'tracking', needs: { hunger: { value: 70 } }, engine: { ...emptyEngine(), at: '2026-03-01T22:00:00Z', day: '2026-03-01', values: { hunger: 70 }, cycleState: cs } });
  // Seen ten days later: the replayed rollovers keep it; the run's own day starts the new cycle.
  const a = advance(entry, { profile: pOff, tz: 'UTC', now: new Date('2026-03-11T10:00:00Z'), kinId: 'k' });
  assert.equal(a.engine.cycleState.start, '2026-03-11');
  assert.equal(a.engine.cycleState.pregnancy, null);
  assert.equal(a.cycle.day, 1);
  // A replayed rollover alone never ends it.
  assert.ok(stepCycle(cs, { profile: pOff, kinId: 'k', day: '2026-03-02', stressors: { severe: false, mild: false } }).pregnancy);
});

test('re-review 3: with the cycle off, a held pregnancy still reaches labor and its postpartum, and then ends', () => {
  const pOff = profile({ ...PREG, cycle: false });
  let cs = pregnantOn(profile(PREG), {}, { told: true, toldBy: 'test', toldOn: '2026-02-01' });
  cs = stepCycle(cs, { profile: pOff, kinId: 'k', day: addDays('2026-01-01', 281), seen: true });
  assert.equal(cs.pregnancy, null);
  assert.equal(cs.laborDay, addDays('2026-01-01', 280));
  assert.equal(cycleView(cs, pOff, addDays('2026-01-01', 281)), null, 'silent');
  const entry = normalizeEntry({ phase: 'tracking', needs: { hunger: { value: 70 } }, engine: { ...emptyEngine(), at: '2026-10-09T10:00:00Z', values: { hunger: 70 }, cycleState: pregnantOn(profile(PREG), {}, { told: true }) } });
  const a = advance(entry, { profile: pOff, tz: 'UTC', now: new Date('2026-10-09T10:00:00Z'), kinId: 'k' });
  assert.deepEqual(normalizeEntry(a).cycleHeld, { kind: 'postpartum', told: false }, 'past day 280: no longer "a pregnancy is under way"');
  assert.equal(stepCycle(cs, { profile: pOff, kinId: 'k', day: addDays('2026-01-01', 322), seen: true }), null, 'postpartum over: nothing held');
});
