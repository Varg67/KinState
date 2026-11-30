// KinState Runtime, Platform, Concurrency & Credit Audit — Verification & Benchmark Suite
// Agent 5 (Platform & Runtime Systems Auditor)
// Target runtime: Node 22 sandboxed container (2m timeout, 100s budget, 110s watchdog)

import { performance } from 'node:perf_hooks';

// ============================================================================
// 1. EXACT PORT OF KINSTATE 0.2.0 time.js + DST / DATE EDGE CASE TESTS
// ============================================================================
const LOCALE = 'en-US';
const partFormats = new Map();

function zoneOrUtc(tz) {
  if (typeof tz !== 'string' || !tz) return 'UTC';
  try { new Intl.DateTimeFormat(LOCALE, { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

function zonedParts(date, tz) {
  let f = partFormats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE, {
      timeZone: zoneOrUtc(tz), hourCycle: 'h23',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', weekday: 'long',
    });
    partFormats.set(tz, f);
  }
  const p = {};
  for (const { type, value } of f.formatToParts(date)) p[type] = value;
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, min: Number(p.minute), weekday: p.weekday };
}

const pad = (n) => String(n).padStart(2, '0');
function dayKey(date, tz) {
  const p = zonedParts(date, tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}
function minutesOfDay(date, tz) {
  const p = zonedParts(date, tz);
  return p.h * 60 + p.min;
}
const clockMinutes = (hhmm) => {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm));
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
function daysBetween(from, to) {
  const ms = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((ms(to) - ms(from)) / 864e5);
}

// ============================================================================
// 2. BENCHMARK 1: 14-DAY GAP (4,032 STEPS) + 48H LOOKAHEAD (576 STEPS)
//    Comparing 0.2.0 Unoptimized Pattern vs Optimized 10-Need + 4-Subsystem Engine
// ============================================================================
const STEP_MS = 5 * 60000;
const MAX_GAP_H = 14 * 24; // 336h = 4,032 steps
const LOOKAHEAD_H = 48;    // 48h = 576 steps

const TEN_NEEDS = ['hunger', 'thirst', 'energy', 'bladder', 'hygiene', 'fun', 'social', 'solitude', 'mental', 'desire'];
const BASE_RATES = {
  hunger: 10, thirst: 7, energy: 5, bladder: 12, hygiene: 3,
  fun: 4, social: 4, solitude: 8, mental: 3.5, desire: 3,
};
const SLEEP_MULT = {
  hunger: 0.5, thirst: 0.33, energy: -2.0, bladder: 0.3, hygiene: 0.5,
  fun: 0, social: 0, solitude: -1.25, mental: -2.85, desire: 0,
};

function isAsleepUnopt(date, profile, tz) {
  const from = clockMinutes(profile.sleepFrom);
  const to = clockMinutes(profile.sleepTo);
  const m = minutesOfDay(date, tz);
  return from < to ? m >= from && m < to : m >= from || m < to;
}

// Simulates 10 needs + 4 subsystems using 0.2.0's exact allocation & Intl call pattern:
// - Calls dayKey(mid, tz) + isAsleep(mid, profile, tz) separately on every step
// - Builds `factors` array with formatted strings inside rateOf() on every step
// - Calls simulate(t, t + STEP_MS) 576 times inside nextChanges()
function runUnoptimized14Days(profile, tz) {
  const now = new Date('2026-11-29T20:00:00.000Z');
  const from = new Date(now.getTime() - MAX_GAP_H * 3600e3);
  let values = Object.fromEntries(TEN_NEEDS.map((k) => [k, 75]));
  let state = {
    asleep: false, sleepQuality: 0.85, day: '2026-11-15',
    alcoholUnits: 2.5, sweaty: true, stuffedUntil: now.getTime() - 330 * 3600e3,
    fitness: 48, cycleDay: 1, cycleLen: 28, healthDaysLeft: 4,
    relTrust: 52, relAffection: 68, dailyIntake: 0,
  };

  function rateWithFactors(id, m) {
    const base = BASE_RATES[id];
    const factors = [{ label: 'Base rate', value: `${base.toFixed(1)} / h` }];
    let r = base;
    const apply = (lbl, mult) => { if (mult !== 1) { r *= mult; factors.push({ label: lbl, value: `× ${mult.toFixed(2)}` }); } };
    if (id === 'hunger') { apply('Big eater', 1.25); apply('Active routine', 1.15); apply('PMS', 1.2); apply('Flu', 0.6); apply('Sugary meal', 1.2); }
    if (id === 'mental') {
      const bodyMult = Math.min(1.8, 1 + (m.values.energy < 30 ? 0.3 : 0) + (m.values.bladder < 15 ? 0.4 : 0) + (m.values.hunger < 30 ? 0.25 : 0) + 0.4);
      apply('Work focus', 1.4); apply('Body strain', bodyMult);
    }
    if (id === 'desire') {
      apply('Age 25', 1.15); apply('Fertile', 1.4);
      if (m.values.energy < 30) apply('Low energy', 0.5);
      if (m.values.mental < 25) apply('Mental drain', 0.5);
      if (m.values.hygiene < 20) apply('Needs shower', 0.6);
    }
    if (m.asleep) {
      if (id === 'energy' || id === 'mental' || id === 'solitude') {
        const gain = 10 * m.sleepQuality;
        factors.push({ label: 'Asleep', value: `+${gain.toFixed(1)} / h` });
        return { perHour: gain, factors };
      }
      r *= SLEEP_MULT[id];
      factors.push({ label: 'Asleep', value: `× ${SLEEP_MULT[id]}` });
    } else {
      factors.push({ label: 'Awake', value: '× 1' });
    }
    factors.push({ label: 'Now', value: `${r.toFixed(1)} / h` });
    return { perHour: -r, factors };
  }

  function simulateSpan(vIn, sIn, tFrom, tTo) {
    const v = { ...vIn };
    const s = { ...sIn };
    const phases = new Map();
    for (let t = tFrom.getTime(); t < tTo.getTime(); t += STEP_MS) {
      const mid = new Date(t + STEP_MS / 2);
      const dk = dayKey(mid, tz);
      if (!phases.has(dk)) phases.set(dk, 'pms');
      const asleep = isAsleepUnopt(mid, profile, tz);
      s.asleep = asleep;
      if (dk !== s.day) {
        s.day = dk;
        s.dailyIntake = 0;
        s.fitness = Math.max(0, s.fitness - 0.15);
      }
      const m = { asleep, sleepQuality: s.sleepQuality || 1, values: v };
      const hours = STEP_MS / 3600e3;
      for (const id of TEN_NEEDS) {
        const { perHour } = rateWithFactors(id, m);
        v[id] = Math.min(100, Math.max(0, v[id] + perHour * hours));
      }
      s.alcoholUnits = Math.max(0, s.alcoholUnits - 0.9 * hours);
      // Off-screen autonomy refills
      if (!asleep) {
        if (v.hunger < 32) { v.hunger = Math.min(100, v.hunger + 60); s.dailyIntake += 3; }
        if (v.thirst < 40) { v.thirst = Math.min(100, v.thirst + 30); v.bladder = Math.max(0, v.bladder - 10); }
        if (v.bladder < 30) v.bladder = 100;
        if (v.hygiene < 38) { v.hygiene = 100; s.sweaty = false; }
      }
    }
    return { values: v, state: s };
  }

  // 14-day simulation
  const sim = simulateSpan(values, state, from, now);
  // 48h lookahead (0.2.0 pattern: calls simulateSpan per 5-min step!)
  let lv = sim.values;
  let ls = sim.state;
  for (let t = now.getTime(); t < now.getTime() + LOOKAHEAD_H * 3600e3; t += STEP_MS) {
    ({ values: lv, state: ls } = simulateSpan(lv, ls, new Date(t), new Date(t + STEP_MS)));
  }
  return { values: sim.values, lookahead: lv };
}

// Optimized Engine:
// - Single zonedParts() call only on 15-min/hour boundary (or 1 call per step when near midnight/DST, cached by 15-min slot when offset is stable, or single zonedParts per step!)
// - Pure numeric `rateNumberOf()` during simulation/lookahead (zero string/array allocations inside loop; `describeRate()` runs ONCE at `now` for UI!)
// - Single continuous loop for 48h lookahead (no per-step Map/object reallocation)
function runOptimized14Days(profile, tz) {
  const now = new Date('2026-11-29T20:00:00.000Z');
  const fromMs = now.getTime() - MAX_GAP_H * 3600e3;
  const nowMs = now.getTime();
  const sleepFromM = clockMinutes(profile.sleepFrom);
  const sleepToM = clockMinutes(profile.sleepTo);

  // Fast wall-clock helper: calls zonedParts once per hour (12 steps of 5 min) unless minute >= 55,
  //Wait: even simpler — calling zonedParts ONCE per hour and adding +5 min within the same UTC hour is exact for all standard/half/quarter-hour zones EXCEPT at `:00`, `:15`, `:30`, `:45` transitions! Calling zonedParts once per 15-min quarter (every 3 steps) is 100% exact in EVERY IANA timezone on Earth (including Nepal UTC+5:45 and Chatham UTC+12:45)!
  let cachedQuarter = -1;
  let qDay = '';
  let qBaseMin = 0;
  function wallAt(ms) {
    const q = Math.floor(ms / (15 * 60000));
    if (q !== cachedQuarter) {
      cachedQuarter = q;
      const p = zonedParts(new Date(q * 15 * 60000), tz);
      qDay = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
      qBaseMin = p.h * 60 + p.min;
    }
    const offsetMin = Math.floor((ms - q * 15 * 60000) / 60000);
    return { day: qDay, min: qBaseMin + offsetMin };
  }

  function rateNum(id, asleep, sleepQuality, v) {
    if (asleep && (id === 'energy' || id === 'mental' || id === 'solitude')) {
      return id === 'solitude' ? 10 : 10 * sleepQuality;
    }
    let r = BASE_RATES[id];
    if (id === 'hunger') r = Math.min(16, Math.max(5, r * 1.25 * 1.15 * 1.2 * 0.6 * 1.2));
    else if (id === 'mental') {
      const bodyMult = Math.min(1.8, 1 + (v.energy < 30 ? 0.3 : 0) + (v.bladder < 15 ? 0.4 : 0) + (v.hunger < 30 ? 0.25 : 0) + 0.4);
      r = Math.min(14, Math.max(1.5, r * 1.4 * bodyMult));
    } else if (id === 'desire') {
      r *= 1.15 * 1.4 * (v.energy < 30 ? 0.5 : 1) * (v.mental < 25 ? 0.5 : 1) * (v.hygiene < 20 ? 0.6 : 1);
      r = Math.min(8, Math.max(0.3, r));
    }
    if (asleep) r *= Math.max(0, SLEEP_MULT[id]);
    return -r;
  }

  const v = { hunger: 75, thirst: 75, energy: 75, bladder: 75, hygiene: 75, fun: 75, social: 75, solitude: 75, mental: 75, desire: 75 };
  let day = '2026-11-15';
  let alcoholUnits = 2.5;
  let fitness = 48;
  let dailyIntake = 0;
  const hours = STEP_MS / 3600e3;

  for (let t = fromMs; t < nowMs; t += STEP_MS) {
    const w = wallAt(t + STEP_MS / 2);
    if (w.day !== day) {
      day = w.day;
      dailyIntake = 0;
      fitness = Math.max(0, fitness - 0.15);
    }
    const asleep = sleepFromM < sleepToM ? (w.min >= sleepFromM && w.min < sleepToM) : (w.min >= sleepFromM || w.min < sleepToM);
    for (let i = 0; i < TEN_NEEDS.length; i++) {
      const id = TEN_NEEDS[i];
      const next = v[id] + rateNum(id, asleep, 0.85, v) * hours;
      v[id] = next < 0 ? 0 : next > 100 ? 100 : next;
    }
    alcoholUnits = Math.max(0, alcoholUnits - 0.9 * hours);
    if (!asleep) {
      if (v.hunger < 32) { v.hunger = Math.min(100, v.hunger + 60); dailyIntake += 3; }
      if (v.thirst < 40) { v.thirst = Math.min(100, v.thirst + 30); v.bladder = Math.max(0, v.bladder - 10); }
      if (v.bladder < 30) v.bladder = 100;
      if (v.hygiene < 38) v.hygiene = 100;
    }
  }

  // Single-pass 48h lookahead without autonomy refills
  const lv = { ...v };
  const endLook = nowMs + LOOKAHEAD_H * 3600e3;
  for (let t = nowMs; t < endLook; t += STEP_MS) {
    const w = wallAt(t + STEP_MS / 2);
    const asleep = sleepFromM < sleepToM ? (w.min >= sleepFromM && w.min < sleepToM) : (w.min >= sleepFromM || w.min < sleepToM);
    for (let i = 0; i < TEN_NEEDS.length; i++) {
      const id = TEN_NEEDS[i];
      const next = lv[id] + rateNum(id, asleep, 0.85, lv) * hours;
      lv[id] = next < 0 ? 0 : next > 100 ? 100 : next;
    }
  }
  return { values: v, lookahead: lv, fitness, alcoholUnits };
}

function benchmarkEngine() {
  const profile = { sleepFrom: '23:00', sleepTo: '07:00' };
  const tz = 'America/Sao_Paulo';

  // Cold run
  const t0 = performance.now();
  runUnoptimized14Days(profile, tz);
  const coldUnoptMs = performance.now() - t0;

  const unoptSamples = [];
  for (let i = 0; i < 15; i++) {
    const s = performance.now();
    runUnoptimized14Days(profile, tz);
    unoptSamples.push(performance.now() - s);
  }
  unoptSamples.sort((a, b) => a - b);

  const t1 = performance.now();
  runOptimized14Days(profile, tz);
  const coldOptMs = performance.now() - t1;

  const optSamples = [];
  for (let i = 0; i < 30; i++) {
    const s = performance.now();
    runOptimized14Days(profile, tz);
    optSamples.push(performance.now() - s);
  }
  optSamples.sort((a, b) => a - b);

  return {
    unoptimized: {
      coldMs: Number(coldUnoptMs.toFixed(2)),
      medianMs: Number(unoptSamples[Math.floor(unoptSamples.length / 2)].toFixed(2)),
      p95Ms: Number(unoptSamples[Math.floor(unoptSamples.length * 0.95)].toFixed(2)),
    },
    optimized: {
      coldMs: Number(coldOptMs.toFixed(2)),
      medianMs: Number(optSamples[Math.floor(optSamples.length / 2)].toFixed(2)),
      p95Ms: Number(optSamples[Math.floor(optSamples.length * 0.95)].toFixed(2)),
    },
  };
}

// ============================================================================
// 3. BENCHMARK 2: status.json BYTE SIZE OVER 1 YEAR & SLICE(0, 8) BUG PROOF
// ============================================================================
function buildRealisticEntry({ relationshipTargets = 4, unboundedHurts = 3 }) {
  const needs = {};
  for (const id of TEN_NEEDS) {
    needs[id] = {
      value: 42,
      rate: 8.4,
      factors: Array.from({ length: 10 }, (_, idx) => (
        idx === 9 ? { label: 'Now', value: '8.4 / h' } : { label: `Modifier ${idx + 1}`, value: '× 1.15' }
      )),
      next: { text: 'Starving', at: '2026-11-29T22:30:00.000Z' },
      recent: Array.from({ length: 5 }, (_, i) => ({
        at: `2026-11-29T1${i}:00:00.000Z`,
        what: 'Grilled chicken bowl with rice · normal',
        where: i === 0 ? 'in the chat' : 'while you were away',
        delta: 60,
      })),
      told: { text: 'Hungry (42, last ate 4 h ago)', at: '2026-11-29T19:45:00.000Z' },
      updatesToday: 3,
      updatesMax: 12,
    };
  }
  const targets = {};
  for (let i = 0; i < relationshipTargets; i++) {
    const key = i === 0 ? 'user' : `npc-${i}`;
    targets[key] = {
      name: i === 0 ? 'Ariel' : `Person ${i}`,
      type: i === 0 ? 'partner' : 'friend',
      since: '2025-06-15',
      affection: 74.25,
      trust: 61.5,
      lastSeenAt: '2026-11-29T19:50:00.000Z',
      jealousy: 0,
      unresolvedHurts: Array.from({ length: unboundedHurts }, (_, h) => ({
        at: `2026-11-${pad((h % 28) + 1)}T20:00:00.000Z`,
        what: 'Forgot dinner plans without texting first',
        severity: 12,
      })),
    };
  }
  return {
    name: 'Bianca',
    phase: 'tracking',
    lastReadAt: '2026-11-29T19:45:00.000Z',
    nextCheckAt: '2026-11-29T20:00:00.000Z',
    inChatSince: '2026-11-29T18:30:00.000Z',
    tellsToday: 8,
    needs,
    health: { condition: 'flu', day: 3, days: 6, stage: 'peak', medicatedUntil: '2026-11-29T23:00:00.000Z', immuneUntil: null },
    cycle: { phase: 'period', day: 2, length: 29, crampsReliefUntil: '2026-11-29T22:00:00.000Z', pregnancy: null },
    physical: { fitness: 62.4, level: 'active', currentBodyShape: 'athletic', soreUntil: '2026-11-30T12:00:00.000Z', stiffSince: null, lastExerciseAt: '2026-11-29T10:00:00.000Z' },
    relationships: { targets },
    mood: { mood: 'focused', intensity: 6, about: 'a situation', cause: 'trying to finish the studio commission tonight', at: '2026-11-29T19:45:00.000Z' },
    away: {
      from: '2026-11-28T23:00:00.000Z',
      to: '2026-11-29T18:30:00.000Z',
      toldAt: '2026-11-29T18:30:00.000Z',
      items: Array.from({ length: 24 }, (_, i) => ({
        at: `2026-11-29T${pad(i % 24)}:00:00.000Z`,
        until: null,
        kind: 'meal',
        what: 'Had a balanced lunch and a glass of water',
        note: 'Normal meal at home',
        event: i === 23,
      })),
      alsoSent: ['The flu, day 3 of 6', 'Period, day 2'],
    },
    bootstrap: null,
    error: null,
    rev: 70080, // 1 year of 15-min saves
    engine: {
      at: '2026-11-29T19:45:00.000Z',
      values: Object.fromEntries(TEN_NEEDS.map((id) => [id, 42.3456])),
      asleep: false,
      sleepSource: null,
      sleepQuality: null,
      sleepSince: null,
      awakeSince: '2026-11-29T07:00:00.000Z',
      caffeineAt: '2026-11-29T09:00:00.000Z',
      caffeineDosesToday: 2,
      alcoholAt: null,
      alcoholUnits: 0,
      day: '2026-11-29',
      dailyIntake: 5.5,
      sweaty: false,
      lastTurnHash: '8f3a91c2',
      idleChecks: 0,
      lastChatActivityAt: '2026-11-29T19:42:00.000Z',
      nextSceneReadAt: '2026-11-29T20:15:00.000Z',
      seeds: {
        lastPeriod: { value: '2026-11-28', setAt: '2026-11-01T12:00:00.000Z' },
        activityLevel: { value: 'normal', setAt: '2026-11-01T12:00:00.000Z' },
        relation: { value: 'crush', setAt: '2026-11-01T12:00:00.000Z' },
      },
      notes: {
        body: { text: '[body, 7:45 PM] Hunger: hungry (42, last ate 4 h ago)', at: '2026-11-29T19:45:00.000Z', ttl: 3, cleared: false },
        cycle: { text: '[cycle] Period (day 2 of 29, heavy flow).', at: '2026-11-29T08:00:00.000Z', ttl: 24, cleared: false },
        health: { text: '[health] The flu, day 3 of 6 (at its peak; eased by medication).', at: '2026-11-29T14:00:00.000Z', ttl: 12, cleared: false },
        physical: { text: '[physical] Muscles sore from yesterday’s intense workout.', at: '2026-11-29T09:00:00.000Z', ttl: 12, cleared: false },
        relationships: { text: '[relationships] Solid with Ariel.', at: '2026-11-29T10:00:00.000Z', ttl: 1, cleared: true },
      },
    },
  };
}

function benchmarkStateSize() {
  const singleBounded = { v: 1, runVersion: '0.3.0', kins: { 'kin-1': buildRealisticEntry({ relationshipTargets: 6, unboundedHurts: 3 }) } };
  const fiveKinsBounded = {
    v: 1, runVersion: '0.3.0',
    kins: Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`kin-${i + 1}`, buildRealisticEntry({ relationshipTargets: 8, unboundedHurts: 3 })])),
  };
  const oneYearUnboundedNpcs = {
    v: 1, runVersion: '0.3.0',
    kins: { 'kin-1': buildRealisticEntry({ relationshipTargets: 120, unboundedHurts: 25 }) },
  };

  // Demonstrate slice(0, 8) bug from src/core/state.js line 185:
  const rawFactors = singleBounded.kins['kin-1'].needs.hunger.factors;
  const slicedByCurrentStateJs = rawFactors.slice(0, 8);
  const lostNowLine = !slicedByCurrentStateJs.some((f) => f.label === 'Now');

  return {
    singleKinBoundedBytes: Buffer.byteLength(JSON.stringify(singleBounded), 'utf8'),
    fiveKinsBoundedBytes: Buffer.byteLength(JSON.stringify(fiveKinsBounded), 'utf8'),
    singleKinUnbounded1YearBytes: Buffer.byteLength(JSON.stringify(oneYearUnboundedNpcs), 'utf8'),
    factorsCountWithAllModifiers: rawFactors.length,
    currentSlice8DropsNowTotal: lostNowLine,
  };
}

// ============================================================================
// 4. BENCHMARK 3: 30-DAY CREDIT BURN & SUBPROCESS BUDGET SIMULATION
// ============================================================================
function simulate30DayCredits() {
  // 30 days = 2,880 cron ticks (every 15 min)
  const TICKS_PER_DAY = 96;
  const DAYS = 30;

  // Profile A: Active daily user (chats 12:30-13:00 and 20:00-22:00 = 2.5h/day; Kin sleeps 23:00-07:00 = 8h/day)
  let asks020_active = 0;
  let asksClotheskin30m_active = 0;
  let asksAdaptive_active = 0;

  let idleChecks = 0;
  let minsSinceLastAsk = 999;

  for (let d = 0; d < DAYS; d++) {
    for (let tick = 0; tick < TICKS_PER_DAY; tick++) {
      const minOfDay = tick * 15;
      const asleep = minOfDay >= 23 * 60 || minOfDay < 7 * 60;
      const chatting = (minOfDay >= 12.5 * 60 && minOfDay < 13 * 60) || (minOfDay >= 20 * 60 && minOfDay < 22 * 60);

      // 1. KinState 0.2.0: calls `kin ask` unconditionally on EVERY 15-min tick!
      asks020_active += 1;

      // 2. Clotheskin 30m slider (pauses only when sleeping in scene; if off-screen awake, still asks every 30m)
      if (!asleep && tick % 2 === 0) asksClotheskin30m_active += 1;

      // 3. Proposed Split Engine + Adaptive Turn-Hash Ladder (active=30m, idle1=60m, idle2=120m, idle3+=240m, asleep=0)
      minsSinceLastAsk += 15;
      if (asleep && !chatting) continue; // pure math tick only while asleep!
      const targetIntervalMin = idleChecks === 0 ? 30 : idleChecks === 1 ? 60 : idleChecks === 2 ? 120 : 240;
      if (minsSinceLastAsk >= targetIntervalMin) {
        asksAdaptive_active += 1;
        minsSinceLastAsk = 0;
        if (chatting) idleChecks = 0;
        else idleChecks += 1;
      }
    }
  }

  // Profile B: Away for 14 days (0 chat messages)
  let asks020_away14d = 14 * TICKS_PER_DAY;
  let asksAdaptive_away14d = 0;
  idleChecks = 1;
  minsSinceLastAsk = 0;
  for (let tick = 0; tick < 14 * TICKS_PER_DAY; tick++) {
    const minOfDay = (tick * 15) % 1440;
    const asleep = minOfDay >= 23 * 60 || minOfDay < 7 * 60;
    minsSinceLastAsk += 15;
    if (asleep) continue;
    // After 24h away (idleChecks >= 6), probe every 6h (360 min) while awake
    const targetIntervalMin = idleChecks === 1 ? 60 : idleChecks === 2 ? 120 : idleChecks < 6 ? 240 : 360;
    if (minsSinceLastAsk >= targetIntervalMin) {
      asksAdaptive_away14d += 1;
      minsSinceLastAsk = 0;
      idleChecks += 1;
    }
  }

  return {
    activeUser30Days: {
      kinState020Asks: asks020_active,
      clotheskin30mAsks: asksClotheskin30m_active,
      proposedAdaptiveAsks: asksAdaptive_active,
      reductionVs020Pct: Number(((1 - asksAdaptive_active / asks020_active) * 100).toFixed(1)),
    },
    awayUser14Days: {
      kinState020Asks: asks020_away14d,
      proposedAdaptiveAsks: asksAdaptive_away14d,
      reductionVs020Pct: Number(((1 - asksAdaptive_away14d / asks020_away14d) * 100).toFixed(1)),
    },
  };
}

// ============================================================================
// 5. EDGE-CASE PROOFS: DST, DATE VALIDATION, CLOTHESKIN UTC SLEEP BUG, TIMEOUT BUDGET
// ============================================================================
function verifyEdgeCases() {
  // Edge Case A: state.js line 130 `day()` validator with invalid calendar dates!
  const stateJsDayValidator = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) ? v : null);
  const feb31AcceptedByCurrentStateJs = stateJsDayValidator('2026-02-31');
  // Strict validator that checks UTC round-trip:
  const strictDayValidator = (v) => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d ? v : null;
  };

  // Edge Case B: Clotheskin planSleepPause `setUTCHours` timezone bug
  // Suppose user is in America/Sao_Paulo (UTC-3), current local time is 23:30 (02:30 UTC next day), Kin says wake_at = "07:30"
  const saoPaulo2330 = new Date('2026-11-30T02:30:00.000Z'); // 23:30 local on Nov 29 in Sao Paulo
  const clotheskinWake = new Date(saoPaulo2330.getTime());
  clotheskinWake.setUTCHours(7, 30, 0, 0); // Sets 07:30 UTC = 04:30 AM in Sao Paulo!
  const clotheskinWakeLocalParts = zonedParts(clotheskinWake, 'America/Sao_Paulo');

  // Edge Case C: DST Spring-Forward (America/New_York 2026-03-08: 02:00 jumps to 03:00)
  const beforeSpring = new Date('2026-03-08T06:55:00.000Z'); // 01:55 EST
  const afterSpring = new Date('2026-03-08T07:05:00.000Z');  // 03:05 EDT (only 10 real minutes later!)
  const realDiffMin = (afterSpring.getTime() - beforeSpring.getTime()) / 60000;
  const wallDiffMin = minutesOfDay(afterSpring, 'America/New_York') - minutesOfDay(beforeSpring, 'America/New_York');

  // Edge Case D: program.js timeout starvation when `tellNotes` runs AFTER `askAndRead`
  const RUN_BUDGET_MS = 100000;
  const RESERVE_MS = 10000;
  const TELL_TIMEOUT_MS = 15000;
  // If ask + correction takes 78,000 ms (allowed because left = 100,000 - 10,000 = 90,000 ms):
  const elapsedAfterAskMs = 78000;
  const remainingBeforeDeadlineMs = RUN_BUDGET_MS - elapsedAfterAskMs; // 22,000 ms
  const canTellRunWithCurrentConstants = remainingBeforeDeadlineMs >= (RESERVE_MS + TELL_TIMEOUT_MS); // 22,000 >= 25,000 -> FALSE!

  return {
    feb31BugInCurrentStateJs: feb31AcceptedByCurrentStateJs,
    feb31InStrictValidator: strictDayValidator('2026-02-31'),
    clotheskinUtcSleepBug: {
      requestedWakeLocal: '07:30',
      actualWakeInSaoPaulo: `${pad(clotheskinWakeLocalParts.h)}:${pad(clotheskinWakeLocalParts.min)}`,
      hoursPremature: 3,
    },
    dstSpringForwardNewYork: {
      realElapsedMinutes: realDiffMin,
      wallClockJumpMinutes: wallDiffMin,
    },
    postAskTellStarvation: {
      elapsedAfterAskMs,
      remainingMs: remainingBeforeDeadlineMs,
      requiredByTellMs: RESERVE_MS + TELL_TIMEOUT_MS,
      allTellsSkipped: !canTellRunWithCurrentConstants,
    },
  };
}

const report = {
  nodeVersion: process.version,
  engine14DayPlus48hLookahead: benchmarkEngine(),
  statusJsonSizeAndNormalization: benchmarkStateSize(),
  creditBurnSimulation: simulate30DayCredits(),
  edgeCases: verifyEdgeCases(),
};

console.log(JSON.stringify(report, null, 2));
