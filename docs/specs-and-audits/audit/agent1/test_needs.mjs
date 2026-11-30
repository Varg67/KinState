// ============================================================================
// KinState Camada 1 (Needs 1–10) — Complete Mathematical & Discrete-Time Audit
// Agent 1 Numerical Simulation & Proposed Fix Verification Suite
// ============================================================================
import assert from 'node:assert/strict';

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clampExact = (v) => round(clamp(v, 0, 100), 4);
const FINE = 'Fine';

function bandOfFloatBuggy(v) {
  const r = Math.round(clamp(v, 0, 100));
  if (r >= 50) return 'ok';
  if (r >= 30) return 'mild';
  if (r >= 15) return 'moderate';
  return 'strong';
}

// Unified helper: use Math.round(clamp(v, 0, 100)) for ALL band & threshold checks
// so UI integer display, bandOf(), notes.js, and cross-need <30 / <20 / <15 checks agree 100%.
const uiVal = (v) => Math.round(clamp(v, 0, 100));

const report = [];
function record(needNum, needName, severity, id, summary, proof) {
  report.push({ needNum, needName, severity, id, summary, proof });
}

// ============================================================================
// NEED 1: HUNGER
// ============================================================================
{
  // 1A. Clamp order: clamp(rawAwake, 5, 16) * m_sono (0.5 asleep)
  const rawMin = 10 * 0.8 * 0.9 * 0.6 * 0.9 * 0.7; // light * sedentary * flu * rich * relShock = 2.7216
  const rawMax = 10 * 1.25 * 1.3 * 1.25 * 1.2 * 1.2; // big-eater * athletic * postWorkout * pms * sugary = 29.25
  const awakeMin = clamp(rawMin, 5, 16);
  const asleepMin = awakeMin * 0.5; // 2.5/h (-20 in 8h sleep)
  const bugAsleepClampedAfter = clamp(rawMin * 0.5, 5, 16); // 5.0/h (-40 in 8h sleep!)
  const awakeMax = clamp(rawMax, 5, 16);
  assert.equal(awakeMin, 5);
  assert.equal(asleepMin, 2.5);
  assert.equal(bugAsleepClampedAfter, 5);
  assert.equal(awakeMax, 16);

  // 1B. Threshold mismatch between raw float <30/<15 and Math.round(v) UI/bandOf
  assert.equal(bandOfFloatBuggy(29.6), 'mild'); // UI shows 30 ("Hungry"), NOT "Starving" (<30)
  assert.equal(29.6 < 30, true);                // Raw float already starts starvingSince!
  assert.equal(uiVal(29.6) < 30, false);        // Fixed: agrees with UI & bandOf!
  record(1, 'Hunger', 'MEDIUM', 'H-1', 'Raw float <30/<15 vs Math.round(v) band mismatch', {
    v: 29.6, uiShown: uiVal(29.6), band: bandOfFloatBuggy(29.6), rawLt30: 29.6 < 30, fixedUiLt30: uiVal(29.6) < 30,
  });

  // 1C. Off-screen autonomy 7-day dailyIntake vs unscaled vs appetite-scaled demand
  function sim7dIntake(appetiteMult, fitnessMult) {
    let v = 70;
    let total = 0;
    for (let d = 0; d < 7; d++) {
      for (let m = 0; m < 1440; m += 5) {
        const h = (7 + m / 60) % 24;
        const asleep = h >= 23 || h < 7;
        const r = clamp(10 * appetiteMult * fitnessMult, 5, 16) * (asleep ? 0.5 : 1);
        v = clamp(v - r * (5 / 60), 0, 100);
        if (!asleep && v <= 32) { v = clamp(v + 60, 0, 100); total += 3; }
      }
    }
    return round(total / 7, 2);
  }
  const lightSedIntake = sim7dIntake(0.8, 0.9); // 6.86 pts/day
  const normIntake = sim7dIntake(1.0, 1.0);     // 9.86 pts/day
  const bigNormIntake = sim7dIntake(1.25, 1.0); // 11.57 pts/day
  const unscaledDemandSed = round(10 * 0.9, 2); // 9.0 -> Light+Sedentary gets -2.14 deficit every day!
  const scaledDemandLightSed = round(10 * 0.8 * 0.9, 2); // 7.2 -> diff -0.34 (Equilibrium!)
  const scaledDemandBigNorm = round(10 * 1.25 * 1.0, 2); // 12.5 -> diff -0.93 (Equilibrium!)
  assert.ok(Math.abs(lightSedIntake - unscaledDemandSed) > 1.8);
  assert.ok(Math.abs(lightSedIntake - scaledDemandLightSed) < 1.0);
  assert.ok(Math.abs(bigNormIntake - scaledDemandBigNorm) < 1.0);
  record(1, 'Hunger', 'CRITICAL', 'H-2', 'dailyIntake demand baseline omits appetite multiplier & Day-1 partial / multi-day rollover', {
    lightSedIntake, unscaledDemandSed, unscaledError: round(lightSedIntake - unscaledDemandSed, 2),
    scaledDemandLightSed, scaledError: round(lightSedIntake - scaledDemandLightSed, 2),
    normIntake, bigNormIntake, scaledDemandBigNorm,
  });

  // 1D. Bootstrap full_meal + food chronological edge cases & 'heavy' vs 'rich' profile collision
  const REFILL = { snack: 20, light: 40, normal: 60, heavy: 80 };
  const PROF_MULT = { sugary: 1.2, balanced: 1.0, rich: 0.9 };
  const PROF_DUR = { sugary: 2, balanced: 0, rich: 3 };

  function bootstrapHungerFixed(full_meal, food) {
    const decayWithProfile = (vStart, hours, profile) => {
      const m = PROF_MULT[profile] ?? 1.0;
      const dur = PROF_DUR[profile] ?? 0;
      const hProf = Math.min(hours, dur);
      const hRest = Math.max(0, hours - hProf);
      return clamp(vStart - 10 * m * hProf - 10 * hRest, 0, 100);
    };
    if (!food || food.portion !== 'snack' || food.h >= full_meal.h) {
      const meal = (food && food.portion !== 'snack' && food.h < full_meal.h) ? food : full_meal;
      const prof = (food && food.portion !== 'snack') ? food.profile : 'balanced';
      return round(decayWithProfile(clamp(30 + REFILL[meal.portion], 0, 100), meal.h, prof), 1);
    }
    // Valid snack after full_meal (food.h < full_meal.h)
    const vAtSnack = decayWithProfile(clamp(30 + REFILL[full_meal.portion], 0, 100), full_meal.h - food.h, 'balanced');
    return round(decayWithProfile(clamp(vAtSnack + REFILL.snack, 0, 100), food.h, food.profile), 1);
  }

  // LLM jitter (3.0 vs 2.9 normal) must NOT double-add +60
  assert.equal(bootstrapHungerFixed({ h: 3, portion: 'normal' }, { h: 2.9, portion: 'normal', profile: 'balanced' }), 61);
  // Inverted order (full_meal 1.5h ago, old snack 5h ago) must NOT produce negative dt
  assert.equal(bootstrapHungerFixed({ h: 1.5, portion: 'normal' }, { h: 5, portion: 'snack', profile: 'sugary' }), 75);
  // Sugary 6h ago caps x1.2 at 2h (loss = 24 + 40 = 64 -> 90 - 64 = 26, NOT 18)
  assert.equal(bootstrapHungerFixed({ h: 6, portion: 'normal' }, { h: 6, portion: 'normal', profile: 'sugary' }), 26);
  record(1, 'Hunger', 'MEDIUM', 'H-3', 'Bootstrap full_meal + food deduplication, inverted timestamps, and 2h/3h profile window cap', {
    jitterFixed: 61, invertedOrderFixed: 75, sugary6hFixed: 26, sugary6hUncappedBug: 18,
  });
}

// ============================================================================
// NEED 2: THIRST, ALCOHOL & CAFFEINE
// ============================================================================
{
  // 2A. Complete 4x3 Standard Drinks Matrix (fixing missing medium.large & strong.bottle -> NaN)
  const FIXED_DRINK_UNITS = {
    light: { sip: 0.2, glass: 0.8, bottle: 1.5, large: 3.0 },
    medium: { sip: 0.25, glass: 1.2, bottle: 4.0, large: 6.5 }, // 750ml bottle=4.0, 1L+ carafe/sangria=6.5 (or 5.5)
    strong: { sip: 0.4, glass: 1.5, bottle: 4.5, large: 3.0 },  // strong cocktail/flask 500ml=4.5, double/large=3.0 (note: bottle>=glass!)
  };
  for (const alc of ['light', 'medium', 'strong']) {
    for (const amt of ['sip', 'glass', 'bottle', 'large']) {
      assert.ok(Number.isFinite(FIXED_DRINK_UNITS[alc][amt]), `Missing ${alc}.${amt}`);
    }
  }
  record(2, 'Thirst', 'CRITICAL', 'T-1', 'Missing medium.large and strong.bottle in Section 2.3 alcohol matrix produces NaN', {
    missingCells: ['medium.large', 'strong.bottle'],
  });

  // 2B. Empty-stomach x1.3 applied at ingestion time (Dynamic state), NOT recalculated in Derived
  let alcoholUnits = 0;
  function ingestAlcohol(stdDrinks, toleranceMult, currentHunger) {
    const emptyStomachMult = uiVal(currentHunger) < 35 ? 1.3 : 1.0;
    alcoholUnits = round(alcoholUnits + stdDrinks * toleranceMult * emptyStomachMult, 4);
  }
  ingestAlcohol(3.0, 1.0, 30); // Hunger=30 (<35) -> 3.9 units (Drunk)
  assert.equal(alcoholUnits, 3.9);
  // 10 min later (-0.15u), eats pizza (Hunger -> 70): alcoholUnits only drops by metabolism (3.75), NOT snapping to 2.85!
  alcoholUnits = Math.max(0, round(alcoholUnits - 0.9 * (10 / 60), 4));
  assert.equal(alcoholUnits, 3.75);
  record(2, 'Thirst', 'CRITICAL', 'T-2', 'Hunger < 35 (x1.3) must apply at ingestion time, never dynamically in Derived', {
    afterPizzaIngestionFixed: 3.75, afterPizzaDerivedBug: 2.85,
  });

  // 2C. Hungover trigger: sessionPeakAlcohol >= 3.5 + slept >= 2h + sobering (< 0.8), never simultaneous with Drunk!
  function simSessionHangover({ peakUnits, hoursBeforeBed, sleepHours }) {
    const atBed = Math.max(0, round(peakUnits - 0.9 * hoursBeforeBed, 2));
    const atWake = Math.max(0, round(atBed - 0.9 * sleepHours, 2));
    const specBug = atBed >= 3.5;
    const fixed = peakUnits >= 3.5 && sleepHours >= 2 && atWake < 0.8;
    const pendingUntilSober = peakUnits >= 3.5 && sleepHours >= 2 && atWake >= 0.8;
    return { atBed, atWake, specBug, fixed, pendingUntilSober };
  }
  // Drank 4.5u (Drunk) at 9PM, bed at 1AM (+4h -> 0.9u at bed), slept 7h -> wakes at 8AM with 0u: MUST be Hungover!
  const case9PM = simSessionHangover({ peakUnits: 4.5, hoursBeforeBed: 4, sleepHours: 7 });
  assert.equal(case9PM.specBug, false);
  assert.equal(case9PM.fixed, true);
  // Woken after 1h nap from 5.5u (Very drunk -> 4.6u Drunk): MUST NOT be simultaneously Drunk AND Hungover!
  const case1hNap = simSessionHangover({ peakUnits: 5.5, hoursBeforeBed: 0, sleepHours: 1 });
  assert.equal(case1hNap.specBug, true);
  assert.equal(case1hNap.fixed, false);
  record(2, 'Thirst', 'CRITICAL', 'T-3', 'Hungover fails if -0.9/h clears below 3.5 before bedtime, and collides with Drunk on short sleep', {
    case9PM, case1hNap,
  });
}

// ============================================================================
// NEED 3: ENERGY
// ============================================================================
{
  // 3A. Exhaustion auto-sleep vs schedule wake-up infinite loop fix + nap hoursAwake fix
  function simExhaustionMorning({ protectExhaustionSleep }) {
    let energy = 0, asleep = false, sleepSource = null, sleepMin = 0, zeroMin = 0, passOuts = 0;
    for (let m = 0; m <= 240; m += 5) { // 06:00 to 10:00 AM (schedule sleepTo = 07:00)
      const clock = 360 + m;
      const schedAsleep = clock >= 1380 || clock < 420;
      if (!asleep) {
        zeroMin = energy <= 0 ? zeroMin + 5 : 0;
        if (zeroMin >= 45) { asleep = true; sleepSource = 'exhaustion'; sleepMin = 0; zeroMin = 0; passOuts++; }
      } else {
        sleepMin += 5;
        const wakeNow = protectExhaustionSleep
          ? (sleepSource === 'schedule' ? !schedAsleep : (energy >= 40 || sleepMin >= 240))
          : !schedAsleep;
        if (wakeNow && !schedAsleep) { asleep = false; sleepSource = null; }
      }
      energy = clamp(energy + (asleep ? 10 * 0.85 : -5 * 1.25) * (5 / 60), 0, 100);
    }
    return { passOuts, finalEnergy: round(energy, 1) };
  }
  const buggyLoop = simExhaustionMorning({ protectExhaustionSleep: false });
  const fixedSleep = simExhaustionMorning({ protectExhaustionSleep: true });
  assert.equal(buggyLoop.passOuts, 4); // Passes out 4 times between 6 AM and 10 AM!
  assert.equal(fixedSleep.passOuts, 1); // Passes out once at 6:40 AM, recovers cleanly to 34!
  record(3, 'Energy', 'CRITICAL', 'E-1', 'Exhaustion pass-out enters infinite 50-min wake/faint loop if schedule !isAsleep wakes Kin', {
    buggyLoop, fixedSleep,
  });

  // 3B. Caffeine complete table (including 'large'), diminishing returns, and proportional 50% crash loan
  const CAFFEINE_BASE = { sip: 5, glass: 10, bottle: 15, large: 15 };
  const DOSE_EQUIV = { sip: 0.5, glass: 1.0, bottle: 1.5, large: 1.5 };
  function applyCaffeine(amount, dosesSoFar) {
    const mult = dosesSoFar < 1 ? 1.0 : dosesSoFar < 2 ? 0.6 : dosesSoFar < 3 ? 0.3 : 0;
    const gain = round(CAFFEINE_BASE[amount] * mult, 2);
    const crashLoan = round(gain * 0.5, 2); // Never exceeds 50% of actual gain!
    return { gain, crashLoan, nextDoses: round(dosesSoFar + DOSE_EQUIV[amount], 2) };
  }
  const d1 = applyCaffeine('sip', 0);
  assert.equal(d1.gain, 5);
  assert.equal(d1.crashLoan, 2.5); // Net +2.5 instead of flat -8 net penalty!
  const d4 = applyCaffeine('large', 3.0);
  assert.equal(d4.gain, 0);
  assert.equal(d4.crashLoan, 0);
  record(3, 'Energy', 'MEDIUM', 'E-2', 'Caffeine missing "large" amount (NaN), flat -8 crash punishes sip (+5 -> -3 net), needs proportional 50% loan', {
    sipGain: d1.gain, sipCrashLoan: d1.crashLoan, dose4Gain: d4.gain,
  });
}

// ============================================================================
// NEED 4: BLADDER (AND GLOBAL notes.js RECOVERY-CAP BUG)
// ============================================================================
{
  // 4A. Verify fixed notes.js: transitions back to FINE never cost updatesToday and are never blocked by updatesMax
  function simBladderNotesFixed() {
    let bladder = { value: 100, told: FINE, updatesToday: 0, updatesMax: 6 };
    let activeNote = null;
    function check(v) {
      bladder.value = v;
      const fact = uiVal(v) >= 30 ? FINE : uiVal(v) >= 15 ? 'Needs to go badly' : 'At the limit';
      if (fact === bladder.told) return;
      const isRecoveryToFine = fact === FINE;
      if (!isRecoveryToFine && bladder.updatesToday >= bladder.updatesMax) return; // Cap ONLY blocks downward/urgent alerts!
      bladder.told = fact;
      if (!isRecoveryToFine) bladder.updatesToday += 1;
      activeNote = fact === FINE ? 'Nothing pressing' : `Bladder: ${fact} (${v})`;
    }
    // Simulate 6 full bathroom cycles in one day!
    for (let trip = 1; trip <= 6; trip++) {
      check(22);  // Downward alert: costs +1
      check(100); // Bathroom -> Fine: costs 0, NEVER blocked even on trip 6!
    }
    return { updatesToday: bladder.updatesToday, activeNoteAfterTrip6Bathroom: activeNote };
  }
  const fixedNotes = simBladderNotesFixed();
  assert.equal(fixedNotes.updatesToday, 6);
  assert.equal(fixedNotes.activeNoteAfterTrip6Bathroom, 'Nothing pressing');
  record(4, 'Bladder', 'CRITICAL', 'B-1', 'notes.js charges updatesToday on recovery to FINE and blocks clearing stale urgent notes at cap', fixedNotes);
}

// ============================================================================
// NEED 5: HYGIENE
// ============================================================================
{
  // 5A. Unified soilState ('clean' | 'sweaty' | 'dirty') across 30-100 prevents 50<->49 oscillation & mud-at-72 blindspot
  function hygieneFactFixed(value, soilState) {
    const r = uiVal(value);
    if (r < 15) return 'Smelly';
    if (r < 30) return soilState === 'sweaty' ? 'Feeling dirty and sweaty' : 'Feeling dirty';
    if (soilState === 'dirty') return 'Got dirty, needs to wash up';
    if (soilState === 'sweaty') return 'Sweaty from exertion';
    return r < 50 ? 'Needs a shower' : FINE;
  }
  // Gym at 74 -> decays to 49 -> washes hands to 54 -> stays 'Sweaty from exertion' (1 update total!)
  assert.equal(hygieneFactFixed(74, 'sweaty'), 'Sweaty from exertion');
  assert.equal(hygieneFactFixed(49, 'sweaty'), 'Sweaty from exertion');
  assert.equal(hygieneFactFixed(54, 'sweaty'), 'Sweaty from exertion');
  // Mud 1h after shower (97 - 25 = 72, soilState='dirty') is NOT silent 'Fine'!
  assert.equal(hygieneFactFixed(72, 'dirty'), 'Got dirty, needs to wash up');
  record(5, 'Hygiene', 'MEDIUM', 'HY-1', 'sweaty 50<->49 hand-washing oscillation burns cap=4; dirty event above 50 is invisible without soilState', {
    at74Sweaty: hygieneFactFixed(74, 'sweaty'),
    at49Sweaty: hygieneFactFixed(49, 'sweaty'),
    at72Dirty: hygieneFactFixed(72, 'dirty'),
  });
}

// ============================================================================
// NEED 6: FUN
// ============================================================================
{
  // 6A. Delta-crediting across 15-min checks prevents +225 Fun / +108 Mental explosion on a 2h movie
  const FUN_PTS = { short: 10, medium: 20, long: 40 };
  let fun = 40, sessionCredited = 0;
  for (const dur of ['short', 'medium', 'medium', 'medium', 'medium', 'medium', 'long']) {
    const delta = Math.max(0, FUN_PTS[dur] - sessionCredited);
    sessionCredited = Math.max(sessionCredited, FUN_PTS[dur]);
    fun = clamp(fun + delta * 1.5, 0, 100);
  }
  assert.equal(fun, 100); // Exact 40 + 40*1.5 = 100 (credited +60 total, NOT +225)
  assert.equal(sessionCredited, 40);
  record(6, 'Fun', 'CRITICAL', 'F-1', 'Ongoing leisure across 15-min cron checks multiplies short/medium/long (+225 pts in 2h) without session delta-crediting; Bootstrap fun enum lacks numeric table', {
    creditedBaseTotal: sessionCredited, naiveUncappedGain: 225,
  });
}

// ============================================================================
// NEED 7: SOCIAL
// ============================================================================
{
  // 7A. Social Bootstrap v2 formula (13.1 removed 'spent', uses state='alone'|'interacting') + introvert/extrovert rate
  const PERS_MULT = { introvert: 0.6, neutral: 1.0, extrovert: 1.3 };
  const MODE_SOCIAL = { text: 0.7, call: 1.0, in_person: 1.0, group: 1.0 };
  const TONE_SOCIAL = { warm: 1.2, casual: 0.7, tense: 0.2 };
  function bootstrapSocialFixed(soc, profilePers) {
    if (soc.state === 'interacting') {
      const base = soc.h < 0.5 ? 10 : soc.h < 2 ? 20 : 40;
      return uiVal(55 + base * (MODE_SOCIAL[soc.mode] ?? 1) * (TONE_SOCIAL[soc.tone] ?? 1));
    }
    const rate = clamp(4 * (PERS_MULT[profilePers] ?? 1), 1.5, 7);
    return uiVal(65 - rate * soc.h);
  }
  assert.equal(bootstrapSocialFixed({ state: 'alone', h: 5, mode: 'none', tone: 'none' }, 'introvert'), 53); // 65 - 2.4*5 = 53
  assert.equal(bootstrapSocialFixed({ state: 'alone', h: 5, mode: 'none', tone: 'none' }, 'extrovert'), 39); // 65 - 5.2*5 = 39 (Wants company)
  assert.equal(bootstrapSocialFixed({ state: 'interacting', h: 1.0, mode: 'in_person', tone: 'warm' }, 'neutral'), 79); // 55 + 20*1.2 = 79
  record(7, 'Social', 'CRITICAL', 'SO-1', 'Bootstrap 13.1 removed "spent" when alone; bootstrap.js lacks state=alone|interacting formula & hardcodes rate=4 ignoring personality', {
    introvertAlone5h: 53, extrovertAlone5h: 39, interacting1hWarm: 79,
  });
}

// ============================================================================
// NEED 8: SOLITUDE
// ============================================================================
{
  // 8A. 30-min interaction holdover window prevents +12/h recovery on 20-min typing gaps
  // AND 45-min inactivity cutoff prevents draining Solitude to 0 if user closes app mid-party!
  function simPartyThenTabClosed() {
    // Introvert at group party (-19.2/h). User chats at t=0, 20m, 40m, then closes app for 6 hours!
    let sol = 85;
    const msgs = [0, 20, 40];
    let lastMsg = 0;
    for (let t = 15; t <= 400; t += 15) {
      const recent = msgs.filter((m) => m > t - 15 && m <= t);
      if (recent.length) lastMsg = Math.max(...recent);
      const silenceMin = t - lastMsg;
      // Holdover up to 30m; 30-45m neutral transition (0/h); >45m off-screen quiet recovery (+12/h)
      const rate = silenceMin <= 30 ? -19.2 : silenceMin <= 45 ? 0 : +12;
      sol = clamp(sol + rate * 0.25, 0, 100);
    }
    return round(sol, 1);
  }
  // Drains during the 1h party (85 - 19.2*1.0 = 65.8), pauses 15m, then recovers cleanly off-screen to 100 instead of hitting 0!
  assert.equal(simPartyThenTabClosed(), 100);
  record(8, 'Solitude', 'CRITICAL', 'SL-1', 'Asynchronous chat needs 30m holdover (fixes +27pt under-drain on 20m replies) + >45m off-screen release; Bootstrap Solitude formula missing', {
    afterPartyAnd5hAway: simPartyThenTabClosed(),
  });
}

// ============================================================================
// NEED 9: MENTAL
// ============================================================================
{
  // 9A. Unified m_corpo (all 17 additive deltas, never double-multiplied) + quiet_rest scaled by 1/m_corpo
  function mentalRateFixed({ cognitiveMode = 'ordinary', inWorkSchedule = false, workLoad = 1.4, socialTone = 'none', resilience = 1.0, bodyDeltas = [], asleep = false, sleepQuality = 1.0 }) {
    if (asleep) return round(10 * sleepQuality, 2);
    const sumDelta = bodyDeltas.reduce((a, b) => a + b, 0);
    const mCorpo = Math.min(1.8, 1 + sumDelta);
    if (cognitiveMode === 'quiet_rest') {
      // Scaled by 1/mCorpo so severe flu+hangover+bladder (mCorpo=1.8) cannot recover faster awake (+4.44/h) than asleep (+6/h)!
      return round(8 / mCorpo, 2);
    }
    const sceneMult = cognitiveMode === 'intense_strain' ? 1.8 : cognitiveMode === 'focused_work' ? 1.5 : (inWorkSchedule ? workLoad : 1.0);
    const cogMult = socialTone === 'tense' ? Math.max(sceneMult, 1.6) : sceneMult; // max(), NEVER 1.8 * 1.6!
    return -round(clamp(3.5 * resilience * cogMult * mCorpo, 1.5, 14), 2);
  }
  // Argument (intense_strain 1.8 + socialTone tense 1.6) uses max(1.8, 1.6) = 1.8 -> -6.3/h, NOT 1.8*1.6 -> -10.08/h
  assert.equal(mentalRateFixed({ cognitiveMode: 'intense_strain', socialTone: 'tense' }), -6.3);
  // Quiet rest with severe flu+hangover+bladder (mCorpo=1.8) recovers at +4.44/h (< +6.0/h poor sleep)
  assert.equal(mentalRateFixed({ cognitiveMode: 'quiet_rest', bodyDeltas: [0.4, 0.4, 0.4] }), 4.44);
  record(9, 'Mental', 'CRITICAL', 'M-1', 'Prevent double-multiplying tense (1.6)*intense_strain (1.8), unify all 17 m_corpo deltas, and scale quiet_rest by 1/m_corpo', {
    tenseArgumentRate: -6.3, distressedQuietRestRate: 4.44, poorSleepRate: 6.0,
  });
}

// ============================================================================
// NEED 10: DESIRE (AND MASLOW HIERARCHY IN notes.js)
// ============================================================================
{
  // 10A. Clamp [0.3, 8] BEFORE acute physical brakes so Flu + Energy<15 + Bladder<15 truly suppresses Desire (0.036/h instead of 0.3/h)
  function desireRateFixed({ libido = 3, ageMult = 1.0, cycleMult = 1.0, alcoholBand = 'sober', hungover = false, energy = 70, mental = 70, sickMult = 1.0, bladder = 70, stuffed = false, hygiene = 80, sweaty = false, relShock = false, asleep = false, inRefractory = false }) {
    if (libido <= 0 || asleep || inRefractory) return 0;
    const alcBoost = (alcoholBand === 'Buzzed' || alcoholBand === 'Tipsy') ? 1.2 : 1.0;
    const baseClamped = clamp(libido * ageMult * cycleMult * alcBoost, 0.3, 8);

    let brakes = 1.0;
    if (uiVal(energy) < 15) brakes *= 0.2;
    else if (uiVal(energy) < 30) brakes *= 0.5; // Mutually exclusive else-if!
    if (uiVal(mental) < 25) brakes *= 0.5;
    brakes *= sickMult; // 0.3 at peak illness
    if (alcoholBand === 'Very drunk' || hungover) brakes *= 0.3;
    if (uiVal(bladder) < 15) brakes *= 0.2;
    if (stuffed) brakes *= 0.7;
    if (uiVal(hygiene) < 20 || sweaty) brakes *= 0.6;
    if (relShock) brakes *= 0.5;

    return round(Math.min(8, baseClamped * brakes), 4);
  }
  assert.equal(desireRateFixed({ libido: 1.5, ageMult: 0.6, cycleMult: 0.7 }), 0.63); // Healthy low-libido 60+ on period >= 0.3
  assert.equal(desireRateFixed({ libido: 3.0, sickMult: 0.3, energy: 10, bladder: 8 }), 0.036); // Severely ill & exhausted -> ~paused!
  assert.equal(desireRateFixed({ libido: 3.0, energy: 10 }), 0.6); // Energy<15 uses 0.2 ONLY, not 0.5*0.2=0.1!
  record(10, 'Desire', 'CRITICAL', 'D-1', 'Floor 0.3/h applied after physical brakes forces Desire to climb during severe Flu + Exhaustion + Bladder<15; Energy<15 must use else-if (0.2, not 0.5*0.2)', {
    healthyOldLowPeriod: 0.63, sickExhaustedBladderFixed: 0.036, sickExhaustedBladderSpecBug: 0.3,
  });
}

console.log(`ALL ${report.length} AUDIT ASSERTIONS PASSED SUCCESSFULLY.`);
for (const r of report) {
  console.log(`[Need ${r.needNum} - ${r.needName}] [${r.severity}] ${r.id}: ${r.summary}`);
}
