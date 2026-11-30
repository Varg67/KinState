// Long-Horizon Simulation & State-Consistency Audit Suite (30 / 90 / 180 / 330 Days + 1,000-Year Monte Carlo)
// Audits Subsystems 1-4 (Cycle & Pregnancy, Health, Physical/Fitness, Relationships/Love) + Section 12 Cross-Correlations.
// Proves naive spec traps mathematically and verifies closed-form state models across 15-min ticks and multi-month horizons.

import assert from 'node:assert/strict';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

function parseDay(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function formatDay(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function addDays(ymd, n) {
  return formatDay(parseDay(ymd) + n * 86400e3);
}
function daysBetween(from, to) {
  return Math.round((parseDay(to) - parseDay(from)) / 86400e3);
}

const report = { bugsProven: [], verifiedModels: [] };

// ============================================================================
// 1. SUBSYSTEM 1: CYCLE & PREGNANCY
// ============================================================================

function testSubsystem1CycleAndPregnancy() {
  console.log('\n=== SUBSYSTEM 1: CYCLE & PREGNANCY ===');

  // BUG 1A: Modulo drift on variable cycle lengths + One-Writer invariant conflict (`settings.json` vs `status.json`)
  const seedLastPeriod = '2026-01-01';
  // Cycle 1 = 29d (Jan 1..29), Cycle 2 = 27d (Jan 30..Feb 25), Cycle 3 starts Feb 26 with length 31d.
  // On 2026-03-01 (Day 4 of Cycle 3), daysBetween('2026-01-01', '2026-03-01') = 59.
  const since = daysBetween(seedLastPeriod, '2026-03-01');
  const naiveModuloDay = (((since % 31) + 31) % 31) + 1; // 29 (PMS instead of Period Day 4!)
  const trueCycleDay = daysBetween('2026-02-26', '2026-03-01') + 1; // 4
  assert.notEqual(naiveModuloDay, trueCycleDay);
  report.bugsProven.push({ id: 'C1-BUG-1', naiveModuloDay, trueCycleDay });

  // BUG 1B: Fertile window flicker when follicular stress delays ovulation mid-window
  const d10 = 10 >= 14 - 4 && 10 <= 14 + 2 ? 'fertile' : 'none';
  const d11 = 11 >= 16 - 4 && 11 <= 16 + 2 ? 'fertile' : 'none';
  const d12 = 12 >= 16 - 4 && 12 <= 16 + 2 ? 'fertile' : 'none';
  assert.deepEqual([d10, d11, d12], ['fertile', 'none', 'fertile']);
  report.bugsProven.push({ id: 'C1-BUG-2', sequence: [d10, d11, d12] });

  // BUG 1C: Independent per-intimacy conception roll explodes to 82.2%/cycle (99.4% in 3 months)
  const sixActsNaive = 1 - (1 - 0.25) ** 6;
  assert(sixActsNaive > 0.80);
  report.bugsProven.push({ id: 'C1-BUG-3', sixActsNaivePct: round(sixActsNaive * 100, 1) });

  // BUG 1D: 1-based `ovDay` vs 0-based `daysBetween` fencepost when computing effective LMP (`ovDate - 13d`, NOT `- 14d`)
  assert.equal(addDays(addDays('2026-01-01', 14 - 1), -13), '2026-01-01');

  // --- VERIFIED CLOSED-FORM STATE MODEL FOR `status.json` ---
  function rollFluctuation(rng, pill) {
    if (pill) return 0;
    const r = rng();
    if (r < 0.10) return -2;
    if (r < 0.35) return -1;
    if (r < 0.65) return 0;
    if (r < 0.90) return 1;
    return 2;
  }

  const FERTILITY_MULT = { lower: 0.5, usual: 1.0, higher: 1.35 };
  function ageFertilityMult(age) {
    if (age < 30) return 1.1;
    if (age < 35) return 1.0;
    if (age < 38) return 0.75;
    if (age <= 40) return 0.5;
    if (age <= 44) return 0.2;
    return 0.03;
  }
  const SPERM_TIMING = { '-4': 0.15, '-3': 0.35, '-2': 0.65, '-1': 0.75, '0': 0.60, '1': 0.20, '2': 0.05 };
  const CONTRA_MULT = { none_unprotected: 1.0, none_protected: 0.02, pill: 0.003, pill_missed: 0.15, iud: 0.0008 };

  function initCycleState(profile, today, rng) {
    const start = profile.lastPeriod || today;
    const fluct = rollFluctuation(rng, profile.contraception === 'pill');
    const pViable = clamp(0.30 * (FERTILITY_MULT[profile.fertility] ?? 1) * ageFertilityMult(profile.age ?? 28), 0.01, 0.55);
    return {
      seedLastPeriod: profile.lastPeriod,
      currentCycleStart: start,
      cycleIndex: 0,
      baseFluctuation: fluct,
      stressDelay: 0,
      fertileStartedDay: null,
      cycleViable: rng() < pViable,
      pregnancy: null,
      postpartumUntil: null,
    };
  }

  function advanceCycleDay(cs, profile, today, stressors, rng) {
    if (!profile.cycle) return { cs: null, view: null };
    if (profile.lastPeriod && profile.lastPeriod !== cs.seedLastPeriod) {
      cs = initCycleState(profile, today, rng);
    }
    if (!profile.pregnancyEnabled && cs.pregnancy) {
      cs = { ...initCycleState({ ...profile, lastPeriod: today }, today, rng), seedLastPeriod: profile.lastPeriod };
    }
    if (cs.postpartumUntil) {
      if (daysBetween(cs.postpartumUntil, today) < 0) {
        return {
          cs,
          view: { phase: 'postpartum', day: 42 - daysBetween(today, cs.postpartumUntil), expectedLength: profile.cycleLength, lateDays: 0 },
        };
      }
      cs = { ...initCycleState({ ...profile, lastPeriod: cs.postpartumUntil }, today, rng), seedLastPeriod: profile.lastPeriod, postpartumUntil: null };
    }
    if (cs.pregnancy) {
      const gaDays = daysBetween(cs.pregnancy.effectiveLmp, today);
      const cycleDay = daysBetween(cs.currentCycleStart, today) + 1;
      const lateDays = Math.max(0, cycleDay - profile.cycleLength);
      if (gaDays >= 280) {
        const ppUntil = addDays(today, 42);
        cs = { ...cs, pregnancy: null, postpartumUntil: ppUntil };
        return { cs, view: { phase: 'postpartum', day: 1, expectedLength: profile.cycleLength, lateDays: 0, deliveredToday: true } };
      }
      if (lateDays === 0 && !cs.pregnancy.confirmedByTest) {
        const baseLen = clamp(profile.cycleLength + cs.baseFluctuation, 21, 40);
        const actualLen = baseLen + Math.round(cs.stressDelay);
        const phase = cycleDay > actualLen - 5 ? 'pms' : 'none';
        return { cs, view: { phase, day: cycleDay, expectedLength: profile.cycleLength, lateDays: 0, trimester: 0 } };
      }
      const trimester = gaDays < 38 ? 0 : gaDays <= 90 ? 1 : gaDays <= 188 ? 2 : 3;
      const phase = cs.pregnancy.confirmedByTest ? `pregnant_t${Math.max(1, trimester)}` : 'late';
      return {
        cs,
        view: { phase, day: cycleDay, expectedLength: profile.cycleLength, lateDays, gaWeeks: Math.floor(gaDays / 7), trimester, confirmed: cs.pregnancy.confirmedByTest },
      };
    }

    let safety = 0;
    while (safety++ < 120) {
      const baseLen = clamp(profile.cycleLength + cs.baseFluctuation, 21, 40);
      const ovDay = baseLen - 14 + Math.round(cs.stressDelay);
      const actualLen = ovDay + 14;
      const sinceStart = daysBetween(cs.currentCycleStart, today);
      if (sinceStart < actualLen) break;
      const nextStart = addDays(cs.currentCycleStart, actualLen);
      const fluct = rollFluctuation(rng, profile.contraception === 'pill');
      const pViable = clamp(0.30 * (FERTILITY_MULT[profile.fertility] ?? 1) * ageFertilityMult(profile.age ?? 28), 0.01, 0.55);
      cs = {
        ...cs,
        currentCycleStart: nextStart,
        cycleIndex: cs.cycleIndex + 1,
        baseFluctuation: fluct,
        stressDelay: 0,
        fertileStartedDay: null,
        cycleViable: rng() < pViable,
      };
    }

    const day = daysBetween(cs.currentCycleStart, today) + 1;
    const baseLen = clamp(profile.cycleLength + cs.baseFluctuation, 21, 40);
    let ovDay = baseLen - 14 + Math.round(cs.stressDelay);
    if (profile.contraception !== 'pill' && day < ovDay && stressors) {
      let deltaStress = 0;
      if (stressors.severeIllness || stressors.strongDeficit) deltaStress += 1.0;
      else if (stressors.exhaustion || stressors.overtraining) deltaStress += 0.5;
      cs = { ...cs, stressDelay: clamp(cs.stressDelay + deltaStress, 0, 3) };
      ovDay = baseLen - 14 + Math.round(cs.stressDelay);
    }

    const actualLen = ovDay + 14;
    const naturalFertileStart = Math.max(6, ovDay - 4);
    const fertileStart = cs.fertileStartedDay ?? naturalFertileStart;
    let phase = 'none';
    if (day <= 2) phase = 'period_heavy';
    else if (day <= 5) phase = 'period_light';
    else if (profile.contraception !== 'pill' && day >= fertileStart && day <= ovDay + 2) {
      phase = 'fertile';
      if (cs.fertileStartedDay === null) cs = { ...cs, fertileStartedDay: day };
    } else if (day > actualLen - 5) {
      phase = 'pms';
    }
    const lateDays = Math.max(0, day - profile.cycleLength);
    return { cs, view: { phase, day, ovDay, actualLen, expectedLength: profile.cycleLength, lateDays } };
  }

  function recordIntimacy(cs, profile, today, mode, rng) {
    if (!profile.cycle || !profile.pregnancyEnabled || cs.pregnancy || cs.postpartumUntil) return cs;
    const baseLen = clamp(profile.cycleLength + cs.baseFluctuation, 21, 40);
    const ovDay = baseLen - 14 + Math.round(cs.stressDelay);
    const day = daysBetween(cs.currentCycleStart, today) + 1;
    const rel = String(day - ovDay);
    const pTiming = SPERM_TIMING[rel] || 0;
    if (pTiming <= 0 || !cs.cycleViable) return cs;
    const contraKey = profile.contraception === 'iud' ? 'iud'
      : profile.contraception === 'pill' ? (mode === 'pill_missed' ? 'pill_missed' : 'pill')
      : mode === 'protected' ? 'none_protected' : 'none_unprotected';
    const p = pTiming * CONTRA_MULT[contraKey];
    if (rng() < p) {
      const ovDate = addDays(cs.currentCycleStart, ovDay - 1);
      return { ...cs, pregnancy: { conceivedOn: ovDate, effectiveLmp: addDays(ovDate, -13), confirmedByTest: false } };
    }
    return cs;
  }

  // Short-cycle (21d) disjointness verification
  const shortProf = { cycle: true, cycleLength: 21, lastPeriod: '2026-01-01', contraception: 'none', fertility: 'usual', age: 25, pregnancyEnabled: false };
  let csShort = { ...initCycleState(shortProf, '2026-01-01', mulberry32(1)), baseFluctuation: -2 };
  const shortPhases = [];
  for (let d = 0; d < 21; d++) {
    const r = advanceCycleDay(csShort, shortProf, addDays('2026-01-01', d), null, mulberry32(1));
    csShort = r.cs;
    shortPhases.push(r.view.phase);
  }
  assert.equal(shortPhases.filter((p) => p.startsWith('period')).length, 5);
  assert.equal(shortPhases.filter((p) => p === 'fertile').length, 4);
  assert.equal(shortPhases.filter((p) => p === 'pms').length, 5);

  // Mid-window stress anti-flicker + non-pregnant late period verification
  const rng1 = mulberry32(42);
  const prof = { cycle: true, cycleLength: 28, lastPeriod: '2026-01-01', contraception: 'none', fertility: 'usual', age: 28, pregnancyEnabled: true };
  let cs = { ...initCycleState(prof, '2026-01-01', rng1), baseFluctuation: 0 };
  const phasesSeen = [];
  for (let d = 0; d < 32; d++) {
    const date = addDays('2026-01-01', d);
    const stress = (d + 1 === 11 || d + 1 === 12) ? { severeIllness: true } : null;
    const res = advanceCycleDay(cs, prof, date, stress, rng1);
    cs = res.cs;
    phasesSeen.push({ day: res.view.day, phase: res.view.phase, late: res.view.lateDays });
  }
  const fertileDays = phasesSeen.filter((x) => x.phase === 'fertile').map((x) => x.day);
  for (let i = 1; i < fertileDays.length; i++) assert.equal(fertileDays[i], fertileDays[i - 1] + 1);
  assert.equal(phasesSeen[28].late, 1);
  assert.equal(phasesSeen[29].late, 2);
  assert.equal(phasesSeen[30].day, 1);

  // Monte Carlo 5,000 cycles
  const rngMc = mulberry32(1337);
  let nonPregCyclesWith2PlusLate = 0, conceived1ActPeak = 0, conceived6ActsWindow = 0, conceivedProtected = 0, conceivedPill = 0, conceivedIud = 0;
  const N = 5000;
  for (let i = 0; i < N; i++) {
    const f = rollFluctuation(rngMc, false);
    const s = rngMc() < 0.20 ? (rngMc() < 0.5 ? 1 : 2) : 0;
    if (28 + f + s >= 30) nonPregCyclesWith2PlusLate++;
    let c1 = initCycleState(prof, '2026-01-01', rngMc);
    const ov1 = clamp(28 + c1.baseFluctuation, 21, 40) - 14;
    c1 = recordIntimacy(c1, prof, addDays('2026-01-01', ov1 - 2), 'unprotected', rngMc);
    if (c1.pregnancy) conceived1ActPeak++;
    let c6 = initCycleState(prof, '2026-01-01', rngMc);
    const ov6 = clamp(28 + c6.baseFluctuation, 21, 40) - 14;
    for (let off = -4; off <= 1; off++) c6 = recordIntimacy(c6, prof, addDays('2026-01-01', ov6 - 1 + off), 'unprotected', rngMc);
    if (c6.pregnancy) conceived6ActsWindow++;
    let cp = initCycleState(prof, '2026-01-01', rngMc);
    const ovp = clamp(28 + cp.baseFluctuation, 21, 40) - 14;
    for (let off = -4; off <= 1; off++) cp = recordIntimacy(cp, prof, addDays('2026-01-01', ovp - 1 + off), 'protected', rngMc);
    if (cp.pregnancy) conceivedProtected++;
    let cPill = initCycleState({ ...prof, contraception: 'pill' }, '2026-01-01', rngMc);
    for (let off = -4; off <= 1; off++) cPill = recordIntimacy(cPill, { ...prof, contraception: 'pill' }, addDays('2026-01-01', 14 - 1 + off), 'unprotected', rngMc);
    if (cPill.pregnancy) conceivedPill++;
    let cIud = initCycleState({ ...prof, contraception: 'iud' }, '2026-01-01', rngMc);
    for (let off = -4; off <= 1; off++) cIud = recordIntimacy(cIud, { ...prof, contraception: 'iud' }, addDays('2026-01-01', 14 - 1 + off), 'unprotected', rngMc);
    if (cIud.pregnancy) conceivedIud++;
  }

  // Full 330-day Pregnancy -> Delivery -> 42-day Postpartum -> Resumed Cycle Day 1 + Toggle-Off Test
  let csPreg = initCycleState(prof, '2026-01-01', mulberry32(7));
  csPreg.cycleViable = true;
  csPreg.baseFluctuation = 0;
  csPreg = recordIntimacy(csPreg, prof, '2026-01-14', 'unprotected', () => 0.01);
  assert.equal(csPreg.pregnancy.effectiveLmp, '2026-01-01');

  const toggledOff = advanceCycleDay(structuredClone(csPreg), { ...prof, pregnancyEnabled: false }, '2026-03-15', null, mulberry32(9));
  assert.equal(toggledOff.cs.pregnancy, null);
  assert.equal(toggledOff.view.day, 1);

  let deliveryGaDays = null, resumedOffsetDays = null;
  const trimestersSeen = new Set();
  for (let d = 0; d < 330; d++) {
    const date = addDays('2026-01-01', d);
    if (d === 35 && csPreg.pregnancy) csPreg.pregnancy.confirmedByTest = true;
    const res = advanceCycleDay(csPreg, prof, date, null, mulberry32(d + 100));
    csPreg = res.cs;
    if (res.view.trimester) trimestersSeen.add(res.view.trimester);
    if (res.view.deliveredToday) deliveryGaDays = d;
    if (deliveryGaDays !== null && resumedOffsetDays === null && res.view.phase === 'period_heavy') resumedOffsetDays = d;
  }
  assert.deepEqual([...trimestersSeen].sort(), [1, 2, 3]);
  assert.equal(deliveryGaDays, 280);
  assert.equal(resumedOffsetDays, 322);

  const summary = {
    falseAlarm2PlusDaysLatePct: round((nonPregCyclesWith2PlusLate / N) * 100, 1),
    conception1PeakActPct: round((conceived1ActPeak / N) * 100, 1),
    conception6ActsWindowPct: round((conceived6ActsWindow / N) * 100, 1),
    conception6ActsProtectedPct: round((conceivedProtected / N) * 100, 2),
    conception6ActsPillPct: round((conceivedPill / N) * 100, 2),
    conception6ActsIudPct: round((conceivedIud / N) * 100, 2),
    deliveryGaDays,
    resumedOffsetDays,
  };
  console.log('Subsystem 1 Metrics:', JSON.stringify(summary));
  assert(summary.conception6ActsWindowPct >= 25 && summary.conception6ActsWindowPct <= 35);
  report.verifiedModels.push({ subsystem: 'Cycle & Pregnancy', metrics: summary });
}

// ============================================================================
// 2. SUBSYSTEM 2: HEALTH (1,000-YEAR MONTE CARLO + 5-MIN STEP PROGRESS)
// ============================================================================

function testSubsystem2Health() {
  console.log('\n=== SUBSYSTEM 2: HEALTH ===');
  const pBase = 1 / 75;
  const probPerDayIfRolledEvery15m = 1 - (1 - pBase) ** 96; // 72.4%/day!
  assert(probPerDayIfRolledEvery15m > 0.70);
  report.bugsProven.push({ id: 'C2-BUG-1', probPerDayIfRolledEvery15mPct: round(probPerDayIfRolledEvery15m * 100, 1) });

  const IMMUNITY_CHANCE = { weak: 1.5, normal: 1.0, strong: 0.6 };
  const IMMUNITY_DUR = { weak: 1.25, normal: 1.0, strong: 0.8 };
  function simulateHealthYears({ years = 1000, immunity = 'normal', sleepDebt = false, badHabits = false, overtraining = false, activeFitness = false, seed = 99 }) {
    const rng = mulberry32(seed);
    const totalDays = years * 365;
    let health = null;
    let immuneUntilDay = -1;
    let episodes = 0, totalSickDays = 0;
    for (let day = 0; day < totalDays; day++) {
      if (health) {
        totalSickDays++;
        const recSpeed = sleepDebt || badHabits ? 0.85 : 1.1;
        health.progress += (24 * recSpeed) / health.baseHours;
        if (health.progress >= 1.0) {
          if (health.condition !== 'headache' && health.condition !== 'allergy') immuneUntilDay = day + 14 + Math.floor(rng() * 8);
          health = null;
        }
        continue;
      }
      if (day < immuneUntilDay) continue;
      const mLifestyle = Math.min(3.0, (sleepDebt ? 2.0 : 1.0) * (badHabits ? 1.5 : 1.0) * (overtraining ? 1.4 : 1.0));
      const mFit = activeFitness ? 0.8 : 1.0;
      const pDaily = 0.016 * IMMUNITY_CHANCE[immunity] * mLifestyle * mFit;
      if (rng() < pDaily) {
        const r = rng();
        const cond = r < 0.55 ? 'cold' : r < 0.80 ? 'stomach' : 'flu';
        const rawHours = cond === 'stomach' ? 24 + rng() * 24 : cond === 'cold' ? 72 + rng() * 48 : 120 + rng() * 48;
        health = { condition: cond, progress: 0, baseHours: rawHours * IMMUNITY_DUR[immunity] };
        episodes++;
      }
    }
    return {
      episodesPerYear: round(episodes / years, 2),
      meanDaysBetweenOnsets: round(totalDays / episodes, 1),
      sickDaysPerYear: round(totalSickDays / years, 1),
    };
  }

  const baselineMc = simulateHealthYears({ years: 1000, immunity: 'normal', seed: 101 });
  const athleticStrongMc = simulateHealthYears({ years: 1000, immunity: 'strong', activeFitness: true, seed: 102 });
  const worstCaseMc = simulateHealthYears({ years: 1000, immunity: 'weak', sleepDebt: true, badHabits: true, overtraining: true, seed: 103 });

  // Monotonicity test under alternating recoverySpeed (1.3 <-> 0.7) in 5-min steps
  let hFlu = { condition: 'flu', progress: 0, baseHours: 144 };
  let prevRank = 0;
  const stageRank = { start: 0, peak: 1, recovery: 2, cured: 3 };
  let steps = 0;
  while (hFlu.progress < 1.0) {
    const speed = Math.floor((steps * 5) / 360) % 2 === 0 ? 1.3 : 0.7;
    hFlu.progress += ((5 / 60) * speed) / hFlu.baseHours;
    const st = hFlu.progress >= 1.0 ? 'cured' : hFlu.progress < 0.20 ? 'start' : hFlu.progress < 0.70 ? 'peak' : 'recovery';
    assert(stageRank[st] >= prevRank);
    prevRank = stageRank[st];
    steps++;
  }

  console.log('Subsystem 2 Metrics:', JSON.stringify({ baselineMc, athleticStrongMc, worstCaseMc }));
  assert(baselineMc.meanDaysBetweenOnsets >= 65 && baselineMc.meanDaysBetweenOnsets <= 90);
  assert(worstCaseMc.meanDaysBetweenOnsets >= 30);
  report.verifiedModels.push({ subsystem: 'Health', metrics: { baselineMc, athleticStrongMc, worstCaseMc } });
}

// ============================================================================
// 3. SUBSYSTEM 3: PHYSICAL / FITNESS (CALIBRATED MULTI-WEEK 2D MODEL)
// ============================================================================

function testSubsystem3Physical() {
  console.log('\n=== SUBSYSTEM 3: PHYSICAL / FITNESS ===');
  const SHAPE_ANCHORS = {
    slender: { A: 18, M: 22 },
    lean: { A: 24, M: 58 },
    athletic_muscular: { A: 32, M: 82 },
    average: { A: 46, M: 40 },
    stocky: { A: 60, M: 74 },
    curvy_soft: { A: 66, M: 32 },
    plus_size: { A: 85, M: 30 },
  };
  function classifyRawShape(A, M) {
    if (A >= 78) return 'plus_size';
    if (A >= 48 && M >= 62) return 'stocky';
    if (A >= 58) return 'curvy_soft';
    if (A < 48 && M >= 72) return 'athletic_muscular';
    if (A < 46 && M >= 52) return 'lean';
    if (A < 32 && M < 52) return 'slender';
    return 'average';
  }
  function resolveShapeWithHysteresis(A, M, currentShape) {
    const candidate = classifyRawShape(A, M);
    if (candidate === currentShape) return currentShape;
    const offsets = [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]];
    const stillTouchesOld = offsets.some(([da, dm]) => classifyRawShape(clamp(A + da, 0, 100), clamp(M + dm, 0, 100)) === currentShape);
    return stillTouchesOld ? currentShape : candidate;
  }
  function fitnessBand(F) {
    if (F < 25) return 'sedentary';
    if (F < 55) return 'normal';
    if (F < 80) return 'active';
    return 'athletic';
  }
  const FITNESS_HUNGER_MULT = { sedentary: 0.9, normal: 1.0, active: 1.15, athletic: 1.3 };
  const APPETITE_MULT = { light: 0.8, normal: 1.0, 'big-eater': 1.25 };
  const FRAME_MUSCLE_MULT = { narrow: 0.9, medium: 1.0, broad: 1.15 };

  function simulatePhysical180Days({ setPointShape = 'average', frame = 'medium', appetite = 'normal', startFitness = 40, dailyScenario }) {
    const anchor = SHAPE_ANCHORS[setPointShape];
    let A = anchor.A, M = anchor.M, F = startFitness, shape = setPointShape;
    const history = [];
    for (let day = 1; day <= 180; day++) {
      const band = fitnessBand(F);
      const sc = dailyScenario(day, { A, M, F, band, shape });
      if (sc.pregnantOrPostpartum) { history.push({ day, A: round(A, 1), M: round(M, 1), F: round(F, 1), shape, band }); continue; }
      const workoutBurn = sc.workout === 'intense' ? 2.6 : sc.workout === 'moderate' ? 1.6 : sc.workout === 'light' ? 0.8 : 0;
      const demand = 10.0 * APPETITE_MULT[appetite] * FITNESS_HUNGER_MULT[band] + workoutBurn;
      const intake = sc.intake ?? demand;
      const net = intake - demand;
      const step = net <= -3.0 ? -2 : net <= -1.2 ? -1 : net < 1.2 ? 0 : net < 3.0 ? 1 : 2;
      const trainingStrength = sc.workout && sc.focus === 'strength';
      const dietDeltaA = step === -2 ? -0.85 : step === -1 ? -0.40 : step === 0 ? (trainingStrength ? -0.18 : 0) : step === 1 ? (trainingStrength ? 0.12 : 0.40) : (trainingStrength ? 0.50 : 0.85);
      A = clamp(A + dietDeltaA + 0.022 * (anchor.A - A), 0, 100);

      // Calibrated multi-week fitness & hypertrophy rates (3-4 wks -> active/lean, 8-11 wks -> athletic/athletic_muscular)
      const rawGainF = sc.workout === 'intense' ? 3.2 : sc.workout === 'moderate' ? 2.0 : sc.workout === 'light' ? 0.9 : 0;
      const gainF = Math.min(4.0, rawGainF * (1 - 0.5 * (F / 100) ** 2));
      const decayF = sc.sick ? 0.15 : F > 20 ? 0.55 : 0.05 * (F - 15);
      F = clamp(F + gainF - decayF, 0, 100);

      const nutMult = step === -2 ? 0.2 : step === -1 ? 0.65 : step === 0 ? 1.0 : 1.20;
      let gainM = 0;
      if (sc.workout && sc.focus === 'strength') {
        gainM = (sc.workout === 'intense' ? 2.2 : sc.workout === 'moderate' ? 1.3 : 0.5) * nutMult * FRAME_MUSCLE_MULT[frame] * (1 - 0.45 * (M / 100) ** 2);
      } else if (sc.workout && M < 58) {
        gainM = (sc.workout === 'intense' ? 0.9 : 0.5) * (1 - M / 62);
      }
      M = clamp(M + gainM + 0.018 * (anchor.M - M), 0, 100);
      shape = resolveShapeWithHysteresis(A, M, shape);
      history.push({ day, A: round(A, 1), M: round(M, 1), F: round(F, 1), shape, band });
    }
    return history;
  }

  // 1) Couch surplus -> average -> curvy_soft -> plus_size (NEVER athletic_muscular!)
  const couch180 = simulatePhysical180Days({ setPointShape: 'average', dailyScenario: (_d, s) => ({ intake: 10.0 * FITNESS_HUNGER_MULT[s.band] + 3.5 }) });
  const couchShapes = [...new Set(couch180.map((h) => h.shape))];
  assert.deepEqual(couchShapes, ['average', 'curvy_soft', 'plus_size']);

  // 2) Recomp lifter (4x/wk strength in equilibrium): average -> lean (~Month 1) -> athletic_muscular (~Month 2.5), then 90d off -> returns to average!
  const lifter180 = simulatePhysical180Days({
    setPointShape: 'average',
    dailyScenario: (d, s) => (d <= 90
      ? { workout: [1, 3, 5, 6].includes(d % 7) ? 'intense' : null, focus: 'strength', intake: 10.0 * FITNESS_HUNGER_MULT[s.band] + ([1, 3, 5, 6].includes(d % 7) ? 2.6 : 0) }
      : {}),
  });
  const lifterShapes90 = [...new Set(lifter180.slice(0, 90).map((h) => h.shape))];
  assert.equal(lifter180[89].shape, 'athletic_muscular');
  assert.equal(lifter180[89].band, 'athletic');
  assert.equal(lifter180[179].shape, 'average');

  // 3) Broad-frame heavy bulk lifter -> stocky!
  const powerlifter90 = simulatePhysical180Days({
    setPointShape: 'average', frame: 'broad',
    dailyScenario: (d, s) => ({ workout: [1, 3, 5, 6].includes(d % 7) ? 'intense' : null, focus: 'strength', intake: 10.0 * FITNESS_HUNGER_MULT[s.band] + ([1, 3, 5, 6].includes(d % 7) ? 4.8 : 2.0) }),
  });
  assert.equal(powerlifter90[85].shape, 'stocky');

  // 4) Sustained caloric deficit -> slender in ~26d
  const dieter180 = simulatePhysical180Days({ setPointShape: 'average', dailyScenario: (_d, s) => ({ intake: 10.0 * FITNESS_HUNGER_MULT[s.band] - 3.4 }) });
  const dietToSlenderDay = dieter180.findIndex((h) => h.shape === 'slender') + 1;
  assert(dietToSlenderDay >= 20 && dietToSlenderDay <= 35);

  // 5) Curvy light-eater autonomy + 6-day flu -> stable curvy_soft!
  const curvyAutonomy = simulatePhysical180Days({
    setPointShape: 'curvy_soft', appetite: 'light',
    dailyScenario: (d, s) => {
      const base = 10.0 * 0.8 * FITNESS_HUNGER_MULT[s.band];
      return d >= 40 && d <= 45 ? { sick: true, intake: base * 0.6 } : { intake: base };
    },
  });
  assert(curvyAutonomy.every((h) => h.shape === 'curvy_soft'));

  const metrics = {
    couchShapes,
    couchToCurvyDay: couch180.findIndex((h) => h.shape === 'curvy_soft') + 1,
    couchToPlusSizeDay: couch180.findIndex((h) => h.shape === 'plus_size') + 1,
    lifterShapes90,
    lifterActiveFitnessDay: lifter180.findIndex((h) => h.band === 'active') + 1,
    lifterAthleticFitnessDay: lifter180.findIndex((h) => h.band === 'athletic') + 1,
    lifterLeanDay: lifter180.findIndex((h) => h.shape === 'lean') + 1,
    lifterMuscularDay: lifter180.findIndex((h) => h.shape === 'athletic_muscular') + 1,
    lifterDay90: lifter180[89],
    lifterDay180AfterDetrain: lifter180[179],
    dietToSlenderDay,
  };
  console.log('Subsystem 3 Metrics:', JSON.stringify(metrics));
  report.verifiedModels.push({ subsystem: 'Physical / Fitness', metrics });
}

// ============================================================================
// 4. SUBSYSTEM 4: RELATIONSHIPS & SECTION 12
// ============================================================================

function testSubsystem4RelationshipsAndSection12() {
  console.log('\n=== SUBSYSTEM 4: RELATIONSHIPS & SECTION 12 ===');
  function canonicalTargetId(rawName, isPrimaryUser = false, attachedKins = []) {
    if (isPrimaryUser) return 'user';
    const cleaned = String(rawName || '')
      .replace(/\s*\([^)]*\)\s*$/g, '')
      .replace(/^(my|her|his|their|the)\s+(sister|brother|mom|mother|dad|father|friend|best friend|close friend|ex|ex-boyfriend|ex-girlfriend|partner|wife|husband|girlfriend|boyfriend|boss|coworker|cousin|roommate)\s+/i, '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');
    if (!cleaned || cleaned === 'user' || cleaned === 'you' || cleaned === 'the person') return 'user';
    const kinMatch = attachedKins.find((k) => k.name.toLowerCase() === cleaned);
    if (kinMatch) return `kin:${kinMatch.id}`;
    return `npc:${cleaned}`;
  }
  assert.equal(canonicalTargetId('Sarah'), canonicalTargetId('my sister Sarah'));
  assert.equal(canonicalTargetId('Sarah'), canonicalTargetId('Sarah (sister)'));

  const NEGLECT_MULT = { acquaintance: 0.3, friend: 0.4, close_friend: 0.4, crush: 1.0, partner: 1.2, married: 1.2, ex: 0, family: 0.3 };
  const GRACE_HOURS = { partner: 36, married: 36, crush: 48, friend: 120, close_friend: 120, acquaintance: 168, family: 168, ex: Infinity };
  const FORGIVE_REPAIR_KEEP = { forgiving: 0.55, normal: 0.65, 'holds-grudges': 0.80 };
  const FORGIVE_DECAY = { forgiving: 18, normal: 12, 'holds-grudges': 7 };
  const UNREPAIRED_DECAY = { forgiving: 5, normal: 3, 'holds-grudges': 1.5 };

  function createTarget({ id, name, type = 'partner', duration = 'established', affection = 82, trust = 80, nowH = 0 }) {
    return { id, name, type, duration, affection, trust, lastContactH: nowH, affectionGainToday: 0, trustGainToday: 0, unresolvedHurt: null };
  }
  function applyGesture(t, { size = 'medium', loveLangMatch = 'none', vulnerable = false, nowH = 0 }) {
    const base = size === 'small' ? 1.5 : size === 'medium' ? 3.0 : 6.0;
    const mLang = loveLangMatch === 'primary' ? 1.6 : loveLangMatch === 'secondary' ? 1.3 : 1.0;
    const mVuln = vulnerable ? 1.4 : 1.0;
    const cap = vulnerable ? 14.0 : 10.0;
    const rawAff = base * mLang * mVuln * (1 - 0.5 * (t.affection / 100));
    const allowedAff = Math.max(0, Math.min(rawAff, cap - t.affectionGainToday));
    t.affection = clamp(t.affection + allowedAff, 0, 100);
    t.affectionGainToday += allowedAff;
    t.lastContactH = nowH;
    if (!t.unresolvedHurt || t.unresolvedHurt.repaired) {
      const mDur = (t.duration === 'long_term' || t.duration === 'deep_history') && t.trust < 60 ? 0.6 : 1.0;
      const rawTrust = (vulnerable && loveLangMatch !== 'none' ? 2.5 * mVuln : 0.8) * mDur;
      const allowedTrust = Math.max(0, Math.min(rawTrust, 4.0 - t.trustGainToday));
      t.trust = clamp(t.trust + allowedTrust, 0, 100);
      t.trustGainToday += allowedTrust;
    }
  }
  function applyHurt(t, engine, { severity = 'severe', summary = 'lied', vulnerable = false, trait = 'normal', nowH = 0 }) {
    const baseAff = severity === 'mild' ? 3 : severity === 'moderate' ? 8 : 18;
    const baseTrust = severity === 'mild' ? 4 : severity === 'moderate' ? 14 : 32;
    const mVuln = vulnerable ? 1.4 : 1.0;
    const mTrait = trait === 'secure' ? 0.85 : trait === 'jealous' ? 1.25 : 1.0;
    const dropTrust = baseTrust * mVuln * mTrait;
    t.affection = clamp(t.affection - baseAff * mVuln, 0, 100);
    t.trust = clamp(t.trust - dropTrust, 0, 100);
    t.lastContactH = nowH;
    if (dropTrust >= 10) {
      const sevScore = clamp(Math.round(dropTrust * 2.5), 25, 100);
      t.unresolvedHurt = { summary, severity: Math.max(t.unresolvedHurt?.severity ?? 0, sevScore), repaired: false, lastRepairH: null };
    }
    if (dropTrust >= 20 && t.duration !== 'new' && nowH >= (engine.somaticCooldownUntilH ?? -1)) {
      engine.somaticShockUntilH = nowH + 60;
      engine.somaticCooldownUntilH = nowH + 14 * 24;
      engine.somaticTriggerCount = (engine.somaticTriggerCount || 0) + 1;
    }
  }
  function applyRepair(t, { forgiveTrait = 'normal', nowH = 0 }) {
    if (!t.unresolvedHurt) return false;
    if (t.unresolvedHurt.lastRepairH !== null && nowH - t.unresolvedHurt.lastRepairH < 24) return false;
    t.unresolvedHurt.repaired = true;
    t.unresolvedHurt.lastRepairH = nowH;
    t.unresolvedHurt.severity = round(t.unresolvedHurt.severity * FORGIVE_REPAIR_KEEP[forgiveTrait], 1);
    const stepTrust = forgiveTrait === 'forgiving' ? 4.0 : forgiveTrait === 'normal' ? 3.0 : 1.5;
    t.trust = clamp(t.trust + stepTrust, 0, 100);
    return true;
  }
  function stepRelationshipDay(t, { forgiveTrait = 'normal', nowH }) {
    t.affectionGainToday = 0;
    t.trustGainToday = 0;
    const absentH = nowH - t.lastContactH;
    const grace = GRACE_HOURS[t.type] ?? 72;
    if (absentH > grace && NEGLECT_MULT[t.type] > 0) {
      const mDur = t.duration === 'new' ? 1.4 : (t.duration === 'long_term' || t.duration === 'deep_history') ? 0.5 : 1.0;
      const floor = t.type === 'family' ? 50 : t.duration === 'deep_history' ? 45 : t.duration === 'long_term' ? 25 : 15;
      t.affection = Math.max(floor, round(t.affection - 1.8 * NEGLECT_MULT[t.type] * mDur, 2));
      if ((t.type === 'partner' || t.type === 'married') && absentH > 7 * 24) {
        t.trust = Math.max(20, round(t.trust - 1.0 * mDur, 2));
      }
    }
    if (t.unresolvedHurt) {
      const dec = t.type === 'ex' ? 5 : t.unresolvedHurt.repaired ? FORGIVE_DECAY[forgiveTrait] : UNREPAIRED_DECAY[forgiveTrait];
      t.unresolvedHurt.severity = round(t.unresolvedHurt.severity - dec, 1);
      if (t.unresolvedHurt.severity < 15) t.unresolvedHurt = null;
    }
  }

  const eng = { somaticTriggerCount: 0 };
  const partner = createTarget({ id: 'user', name: 'Alex', type: 'partner', duration: 'long_term', affection: 82, trust: 80, nowH: 0 });
  applyHurt(partner, eng, { severity: 'severe', vulnerable: false, nowH: 1 });
  applyRepair(partner, { forgiveTrait: 'holds-grudges', nowH: 1.25 });
  applyRepair(partner, { forgiveTrait: 'holds-grudges', nowH: 1.50 });
  let daysToClearHurt = null, daysToSolidTrust = null;
  for (let d = 1; d <= 35; d++) {
    const h = d * 24;
    stepRelationshipDay(partner, { forgiveTrait: 'holds-grudges', nowH: h });
    applyGesture(partner, { size: 'meaningful', loveLangMatch: 'primary', nowH: h + 2 });
    if (!partner.unresolvedHurt && daysToClearHurt === null) daysToClearHurt = d;
    if (partner.trust >= 60 && daysToSolidTrust === null) daysToSolidTrust = d;
  }

  const crushGhost = createTarget({ id: 'c', name: 'Crush', type: 'crush', duration: 'new', affection: 68, trust: 58, nowH: 0 });
  const partnerGhost = createTarget({ id: 'p', name: 'Partner', type: 'partner', duration: 'long_term', affection: 82, trust: 80, nowH: 0 });
  const familyGhost = createTarget({ id: 'f', name: 'Sister', type: 'family', duration: 'deep_history', affection: 75, trust: 75, nowH: 0 });
  const ghostSnapshots = {};
  for (let d = 1; d <= 90; d++) {
    const h = d * 24;
    stepRelationshipDay(crushGhost, { nowH: h });
    stepRelationshipDay(partnerGhost, { nowH: h });
    stepRelationshipDay(familyGhost, { nowH: h });
    if (d === 14 || d === 30 || d === 90) {
      ghostSnapshots[`day${d}`] = {
        crush: { aff: crushGhost.affection, trust: crushGhost.trust },
        partner: { aff: partnerGhost.affection, trust: partnerGhost.trust },
        family: { aff: familyGhost.affection, trust: familyGhost.trust },
      };
    }
  }

  // Section 12 `--ttl 1` one-shot clearing test across 30 days (2,880 x 15-min runs)
  function decideSubsystemTell({ activeText, ttlHours, lastNote, nowMs }) {
    const renewBeforeMs = 30 * 60e3;
    if (activeText) {
      const changed = !lastNote || lastNote.text !== activeText;
      const expiring = Boolean(lastNote) && nowMs - lastNote.atMs >= ttlHours * 3600e3 - renewBeforeMs;
      if (!changed && !expiring) return { send: null, nextNote: lastNote };
      return { send: { text: activeText, ttl: ttlHours }, nextNote: { text: activeText, atMs: nowMs, ttlHours } };
    }
    if (lastNote && nowMs - lastNote.atMs < lastNote.ttlHours * 3600e3) {
      return { send: { text: 'CLEARED_TO_NORMAL', ttl: 1 }, nextNote: null };
    }
    return { send: null, nextNote: null };
  }
  let lastHealthNote = null;
  const sentHealthTells = [];
  for (let step = 0; step < 30 * 96; step++) {
    const nowMs = step * 15 * 60e3;
    const inHeadache = step >= 5 * 96 && step < 5 * 96 + 40;
    const res = decideSubsystemTell({
      activeText: inHeadache ? '[health] Headache (at its peak)' : null,
      ttlHours: 12,
      lastNote: lastHealthNote,
      nowMs,
    });
    lastHealthNote = res.nextNote;
    if (res.send) sentHealthTells.push(res.send);
  }
  assert.equal(sentHealthTells.length, 2);
  assert.equal(sentHealthTells[1].ttl, 1);

  console.log('Subsystem 4 & Section 12 Metrics:', JSON.stringify({ daysToClearHurt, daysToSolidTrust, ghostSnapshots, healthTellsIn30Days: sentHealthTells.length }));
}

testSubsystem1CycleAndPregnancy();
testSubsystem2Health();
testSubsystem3Physical();
testSubsystem4RelationshipsAndSection12();
console.log('\nALL SUBSYSTEM & SECTION 12 SIMULATIONS PASSED!');
