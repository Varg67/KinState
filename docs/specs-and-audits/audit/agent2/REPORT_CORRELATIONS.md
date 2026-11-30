# KinState — Multi-Need Correlation & Dynamical Systems Audit Report (Section 11)

- **Auditor:** Agent 2 (Dynamical Systems & Multi-Variable Simulation Auditor)
- **Simulation Suite:** `/home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/audit/agent2/test_correlations.mjs`
- **Scope:** Full 5-minute step multi-variable simulations across all 10 Needs (`kinstate-refinamento-status.md` Sections 1–12) cross-checked against `KinState 0.2.0` (`engine.js`, `notes.js`, `needs.js`, `tracker.js`, `run/program.js`).

---

## Executive Summary of Findings

| ID | Severity | Subsystem / Interaction | Core Defect Proven Numerically |
|---|---|---|---|
| **C-1** | **CRITICAL** | `11.4` Maslow Filter × `notes.js` / `program.js` | **Both** naive ways of adding Maslow suppression to `notes.js` fail: suppressing in `toldFact()` bypasses `BLADDER_GRACE_MIN` and **triple-charges `updatesToday` (`1 → 3/4`)** on one bathroom trip; filtering only `pressing` emits phantom duplicate notes and **strands `[body] Bladder: at the limit` in LLM context for 2.5 h after toilet use** if `Bladder` hit its daily cap. |
| **C-2** | **CRITICAL** | `notes.js` Band Flapping & Cap Burn (`49↔50`, `29↔30`) | Zero hysteresis + charging `updatesToday` on **upward** recovery (`49 → 51 → "Nothing pressing"`) burns **all `4/4` daily updates in 60 min** of a `±1` pt wobble (`51→49→51→49→51`), **100% silencing** a subsequent crash to `8` (`strong: Mentally fried`)! |
| **C-3** | **CRITICAL** | `engine.js` `isAsleep(schedule)` × `exhaustion` / `scene` Sleep | In an all-nighter where `exhaustion` pass-out occurs at `07:05 AM` (past `sleepTo: 07:00`), `isAsleep()` flips `asleep → false` on the very next tick (`sleptMin: 0, energy: 0`), trapping the Kin in an **infinite 35-min pass-out / 0-min wake zombie loop**. |
| **H-1** | **HIGH** | `11.2` Multi-Bar Event Simultaneity & Scene Deduplication | (1) `intimacy` sequentially applying `Energy -12` (`28 → 16 < 20`) before `Fun +15` triggers `×0.6` penalty (`Fun = 49 [mild]` vs `55 [ok]`); (2) Dinner + Wine at `Hunger = 25` applies `×1.3` empty-stomach alcohol (`5.2u Drunk` vs `4.0u`) if `drink` runs before `eat`; (3) Periodic JSON without mutual-exclusion triple-counts `intimacy + exercise + fun + social` (`Energy -27, Mental +48`); (4) `light (+40)` meal at `Hunger = 92` (`overflow = 32`) triggers `stuffed ("ate a heavy meal")`. |
| **H-2** | **HIGH** | `9.2–9.4` `Mental` Hub & `3.2` All-Nighter Caffeine | (1) `workLoad (1.7) × intense_strain (1.8) × sensitive (1.2) × m_corpo (1.4)` hits `17.99 → 14/h` ceiling, draining `Mental → 0` by `21:20 PM`, while `m_corpo <= 1.8` saturates at `sum(Δ) = 0.80` (3 moderate discomforts leave `0.00` weight for `Bladder < 15` or `Headache`); (2) Awake `quiet_rest (+10/h)` recovers `Mental` **67% faster than sleeping (`+6/h` at `q=0.60`)**; (3) Ungated `+Mental` bonuses give `Mental = 71.7 (Fine)` at 1 AM while `Overstimulated (5.2) + Tipsy + Starving (0)`, and `Mental = 94.2 (Fine)` all morning while `Hungover`; (4) `caffeineDosesToday` resets at `00:00` midnight during an all-nighter, giving Coffee #3 at `01:30 AM` full Dose #1 `+15 Energy`; (5) `C2.2 headache` (`Mental → headache → Energy ×1.15`) violates `11.3`'s unidirectional `Energy → Mental` rule. |
| **H-3** | **HIGH** | `2.4` Party Night Hangover Trigger & Alcohol Dehydration | 3 × `bottle` beers on `Hunger = 32` (`5.85u` gross) peak at **`4.05u` (`Drunk`)** at `23:30`, but `-0.9/h` metabolism drops alcohol to **`2.70u` (`Tipsy`)** by `01:00` bedtime — completely missing morning `Hungover` if checked only at sleep onset. |
| **M-1** | **MEDIUM** | `7.2 ↔ 8.2` `Social` / `Solitude` Mirror Paradox | 2 h of `tense` (`×0.2`) interaction while `sweaty` (`×0.7`) yields `Social +2.8/h` (`20 → 25.6` `moderate: "hasn't had real company"`) while draining `Solitude` `-18..-20/h` (`56 → 16..20` `moderate: "socially drained"`) **simultaneously**; Extroverts oscillate `<30 ↔ <30` all afternoon; `7.2` omits the continuous hourly `Social` rate during active chat. |
| **M-2** | **MEDIUM** | `needs.js` vs `engine.js` Float Rounding & Spec Conflicts | At `value = 29.6`, `Math.round(29.6) === 30` makes UI/`notes.js` report `30` (`toldFact('bladder', 29.6) === 'Fine'`), while `engine.js` evaluates `29.6 < 30 === true` (`bedtimeQuality ×0.85` without warning!). Also `5.4` (`Hygiene < 20 \|\| sweaty`) conflicts with `10.2` (`Hygiene < 20`) on `Desire ×0.6`, and `10.2` omits `Drunk (3.5–5.4)` multiplier. |

---

## Detailed Scenario Proofs & Verified Fixes

### 1. Scenario 6 — Maslow Hierarchy (`11.4`) vs `notes.js` (`C-1`)

**Setup simulated (`test_correlations.mjs` → `runScenario6`):**
- `t = 0m`: `Bladder = 22 (moderate)`, `Fun = 42 (mild)`, `Social = 40 (mild)`, `Solitude = 52 (ok)`, `Desire = 44 (mild)` → initial note sent (`funUpdates = 1`).
- `t = 15m`: `Bladder` drops `22 → 8 (strong: At the limit)` **inside** the 30-min `BLADDER_GRACE_MIN` window.
- `t = 35m`: `Bladder = 6 (strong)` after grace expires (Maslow active; suppose `Bladder` now reaches `6/6` `updatesMax`).
- `t = 45m`: `Solitude` crosses `50 → 46 (mild)` **while** `Bladder = 5 (strong)` is suppressing mild secondary needs.
- `t = 55m`: Kin uses toilet (`Bladder: 5 → 100 [Fine]`).

**Numerical Comparison Across Implementations:**
1. **Trap 1 (Suppression inside `toldFact()` returning `'Fine'`):**
   - At `t = 15m`: Hiding `Fun/Social/Desire` (`mild → 'Fine'`) puts `['fun', 'social', 'desire']` into `causes`, **bypassing `BLADDER_GRACE_MIN`**, overwriting `told.text = 'Fine'`, and charging `funUpdates: 1 → 2`!
   - At `t = 55m`: Unhiding `Fun/Social/Desire` (`'Fine' → mild`) triggers `changed` again, charging **`funUpdates: 2 → 3` (triple-charged out of `4/day` on 1 toilet trip!)**.
2. **Trap 2 (Filtering only rendered `pressing` array):**
   - At `t = 45m`: `Solitude (46)` triggers `causes: ['solitude']`, increments `solitudeUpdates = 1`, sets `solitude.told.text = 'solitude_mild'`, and sends a **phantom duplicate `[body] Bladder: at the limit` note without `Solitude`**!
   - At `t = 55m`: Toilet resolves `Bladder → 100`, but `bladderUpdates == 6/6` blocks `bladder` from `causes`, and `fun/social/solitude/desire` already match `told.text`. `bodyNote()` returns `null` → **active LLM context stays stuck at `[body] Bladder: at the limit` after using the toilet!**
3. **Verified Fix (`simulateFixedMaslow`):**
   - Define `PHYSIOLOGICAL_STRONG_IDS = {'hunger', 'thirst', 'energy', 'bladder'}` (not `hygiene`) and `SECONDARY_MILD_IDS = {'fun', 'social', 'solitude', 'desire'}` (not `mental`).
   - Store `visibleFact` (post-Maslow) in `needs[id].told.text` AND persist `rawBand` + `lastChargedRank` (`0..3`) per need:
     - **Rule 1:** Being suppressed (`suppressed && visibleFact === FINE`) is **never** in `causes` and costs `0` `updatesToday` (`t = 15m`: `sent = false`; `t = 45m`: `sent = false`, zero phantom notes).
     - **Rule 2:** Transitions to `visibleFact === FINE` (clearing urgency) always qualify for `causes` regardless of `updatesMax` (`t = 55m`: cleanly clears `Bladder` and unveils `['fun', 'social', 'solitude', 'desire']`).
     - **Rule 3:** Increment `updatesToday` **only** when `visibleFact !== FINE && RANK[rawBand] > lastChargedRank` (`t = 55m`: `funUpdates = 1`, `solitudeUpdates = 1`).
     - **Rule 4:** Sort `pressing` by `RANK[band]` descending (`strong → moderate → mild`).

---

### 2. Scenario 5 — Band Threshold Flapping & Hysteresis (`C-2`)

**Numerical Proof (`runScenario5`):**
- Timeline (`updatesMax = 4`): `min 0: 51` → `min 15: 49` → `min 30: 51` → `min 45: 49` → `min 60: 51` → `min 75: 48` → `min 180: 22 (moderate)` → `min 270: 8 (strong)`.
- **Current `0.2.0` `notes.js`:** Sends 4 notes by `min 60` (`updatesToday = 4/4`, because `49 → 51` `"Nothing pressing"` also charges `+1`!), then at `min 180 (22)` and **`min 270 (8, strong)`** sends **`null` (completely silenced)**.
- **Verified Fix (`bandWithHysteresis` + downward-only charging + `strong` emergency bypass):**
  ```js
  export function bandWithHysteresis(value, prevBand = 'ok', deadband = 3) {
    const v = Math.round(clamp(value, 0, 100));
    const raw = v >= 50 ? 'ok' : v >= 30 ? 'mild' : v >= 15 ? 'moderate' : 'strong';
    if (RANK[raw] >= RANK[prevBand]) return raw; // downward: immediate at 49 / 29 / 14
    let b = prevBand;
    if (b === 'strong' && v >= 15 + deadband) b = 'moderate'; // >= 18
    if (b === 'moderate' && v >= 30 + deadband) b = 'mild';   // >= 33
    if (b === 'mild' && v >= 50 + deadband) b = 'ok';         // >= 53
    return b;
  }
  ```
  Result on exact same timeline: `updatesToday = 1/4` at `min 60`, `2/4` at `min 180 (moderate)`, `3/4` at `min 270 (strong)` — zero flapping, zero lost emergencies.

---

### 3. Scenario 2 — All-Nighter Work Crunch (`C-3`, `H-2`)

**Numerical Proof (`runScenario2`, `08:00` Day 1 → `08:30` Day 2, `heavy` work `1.7` × `sensitive` `1.2`, 3 `bottle` coffees, skipped dinner):**
1. **Zombie Exhaustion Wake Loop (`C-3`):** Under `0.2.0`'s `isAsleep(schedule)`, passing out at `07:05 AM` (`23.08 h` awake) immediately wakes at `07:05 AM` (`sleptMin: 0, energy: 0`) and repeats every 35 min (`atMin: 1865, 1900, 1935`). **Fix:** Lock `sleepSource === 'exhaustion'` asleep until `sleptHours >= 4 && energy >= 50` (and `sleepSource === 'scene'` until `sleptHours >= 6` or scene wake event).
2. **`Mental` Ceiling & `m_corpo` Saturation (`H-2`):**
   - Multiplying `workLoad (1.7) × intense_strain (1.8) × sensitive (1.2) × m_corpo (1.4)` hits **`17.99 / h` → clamped to `14.0 / h`**, crashing `Mental` to `0` by `21:20 PM`. Taking `m_cog = max(inWorkSchedule ? m_workLoad : 1.0, m_cognitiveMode, m_tense)` brings rate to `10.58 / h`.
   - `m_corpo = min(1.8, 1 + sum(Δ))` saturates at `sum(Δ) = 0.80` (`Energy<30 [0.30] + Hunger [0.25] + Thirst [0.25] = 0.80`), masking `Bladder<15 (+0.40)` and `Headache (+0.35)` (`rawDelta = 1.55` clipped to `0.80`). **Fix:** Smooth saturating curve `m_corpo = 1 + 0.9 * (1 - Math.exp(-rawDelta / 0.9))` (approaches `1.9` asymptotically: `Δ=0.4 → 1.32`, `Δ=0.8 → 1.53`, `Δ=1.5 → 1.73`).
3. **Awake `quiet_rest` > Sleep Paradox (`H-2`):** `quiet_rest` gives `+10.0 / h` while `asleep (q = 0.60)` gives `+6.0 / h`. **Fix:** Set awake `quiet_rest` recovery to `(10 / m_corpo)` when sober & `Bladder >= 15` (`0` if `Tipsy+` or `Bladder < 15`).
4. **Midnight Caffeine Reset (`H-2`):** At `01:30 AM`, `caffeineDosesToday` reset to `0`, granting `+15.0 Energy` on Coffee #3! **Fix:** Track `caffeineDosesSinceSleep` with multipliers `[1.0, 0.6, 0.25, 0]` (`+3.75 Energy` on Dose #3, `+0` on Dose #4+), reset only on `sleptHours >= 3`.
5. **Hidden `Mental → headache → Energy` Loop (`H-2`):** Remove `Energy × 1.15` from `mental`-triggered `headache` (or trigger `headache` strictly from physiological dehydration / sleep debt / hangover) to preserve `11.3`'s unidirectional `Energy → Mental` guarantee.

---

### 4. Scenario 1 — Party Night: Introvert vs Extrovert (`H-2`, `H-3`)

**Numerical Proof (`runScenario1`, `21:00 → 01:00` `group` party, `Hunger = 32`, 3 `bottle` beers, `moderate` dance, `01:00 → 08:00` sleep):**
- **Solitude divergence works cleanly:** At `01:00`, Introvert hits **`Solitude = 5.2` (`strong: Overstimulated`)** while Extrovert stays at **`56.4` (`ok`)**.
- **Bladder diuretic pressure:** 2 `bottle` beers (`-30` each) + passive decay crashes `Bladder` from `85 → 0.0` by `23:15`, forcing a bathroom trip.
- **Missed Hangover Bug (`H-3`):** 3 beers on `Hunger < 35` (`1.5 × 1.3 = 1.95u` each = `5.85u` gross) peak at **`4.05u` (`Drunk`)** at `23:30`, then decay at `-0.9/h` to **`2.70u` (`Tipsy`)** by `01:00` bedtime → `hungover = false` (`morning Thirst = 42.6`). With `peakAlcoholSinceWake >= 3.5`, `hungover = true` (`morning Thirst = 22.6`).
- **Party & Hangover `Mental` Contradiction (`H-2`):** At `01:00`, Introvert is `Starving (0)`, `Falling asleep (14.9)`, `Overstimulated (5.2)`, and `Tipsy (2.7u)`, yet **`Mental = 71.7 (Fine)`** from ungated dance/fun `+25 Mental`! And at `08:00` while `Hungover`, **`Mental = 94.2 (Fine)`** for the entire 5 h hangover!
  - **Fix:** Multiply positive `+Mental` cross-gains (`Fun`, `Exercise`, `Social`) by `0` when `alcoholUnits >= 2.0` or (`Solitude < 20` in social modes), and by `0.5` when `Energy < 25`. On waking `Hungover`, apply `Mental = Math.min(Mental, 45)` alongside `Thirst -20`. Keep `alcoholDehydrate (×1.3)` active while `alcoholUnits >= 0.8`.

---

### 5. Scenario 3 — Evaluation Order, Simultaneity & Rounding (`H-1`, `M-2`)

**Numerical Proof (`runScenario3`):**
- **`intimacy` order (`Energy = 28, Mental = 16, Fun = 40`):** Sequential costs-first yields `Fun = 49` (`mild`); atomic pre-event snapshot yields `Fun = 55` (`ok`).
- **Dinner + Wine (`Hunger = 25` + `normal` meal + `bottle` wine):** Drink-first yields **`5.20u` (`Drunk`)**; Eat-first yields **`4.00u`**.
- **Scene Triple-Counting:** Unmerged `intimacy + exercise:moderate + fun:loved + social:warm` yields `Energy -27, Hygiene -30, Thirst -25, Mental +48, Fun +45`.
- **`stuffed` on light salad (`Hunger = 92 + 40`):** `overflow = 32 >= 30` falsely triggers `"ate a heavy meal recently"`.
- **Float `29.6` split-brain (`M-2`):** `Math.round(29.6) === 30` (`toldFact('bladder', 29.6) === 'Fine'`), while `29.6 < 30` penalizes `bedtimeQuality = 0.85` and adds `+0.30` low-energy `Mental` drag!
- **Fixes:**
  1. Enforce deterministic scene ingestion order: `cleanse/toilet → eat → drink → primary composite event (intimacy > exercise > fun/social) → snapshot-evaluated deltas`.
  2. Restrict `stuffed` to `overflow >= 30 && (portion === 'heavy' || (portion === 'normal' && hungerBefore >= 80))`.
  3. Unify all `< 30 / < 20 / < 15` engine threshold checks on `Math.round(value)` (or hysteresis band state) so UI, `notes.js`, and `engine.js` never disagree on `14.6` / `29.6` / `49.6`.
  4. Reconcile `5.4` vs `10.2`: `sweaty` reduces in-person `Social` recharge (`×0.7`), while only `Hygiene < 20` brakes `Desire` (`×0.6`); specify `Drunk (3.5–5.4)` `Desire` multiplier explicitly (`×0.7`).

---

### 6. Scenario 4 — `Social ↔ Solitude` Mirror Dynamics (`M-1`)

**Numerical Proof (`runScenario4`):**
- Starting at `Social = 20, Solitude = 56, sweaty = true`, 2 hours of `tense` interaction (`Social +2.8/h`, `Solitude -18..-20/h`) leaves:
  - **Introvert (`in_person + tense`):** `Social = 25.6 (< 30)` **AND** `Solitude = 20.0 (< 30)` simultaneously!
  - **Introvert (`group + tense`):** `Social = 25.6 (< 30)` **AND** `Solitude = 16.0 (< 30)` simultaneously!
  - **Neutral (`group + tense`):** `Social = 25.6 (< 30)` **AND** `Solitude = 17.6 (< 30)` simultaneously!
- **Extrovert Afternoon Oscillation:** `2.5h tense group` (`Social 34.0, Solitude 28.0 [moderate]`) → `1h alone` (`Social 28.8 [moderate], Solitude 40.0`) → `1.5h tense group` (`Social 34.8, Solitude 25.6 [moderate]`) → `1h alone` (`Social 29.6 [moderate], Solitude 37.6`).
- **Fixes:**
  1. Specify continuous active-chat `Social` gain explicitly in `7.2` as `+20 / h × m_mode × m_tone × m_hygiene`, with automatic decay back to `alone` `20–30 min` after the last chat message so `Solitude` does not drain across silent 15-min cron runs.
  2. Change `Social` `15–29` wording from *"misses people, hasn't had real company in a while"* (factually false right after 2 h in a crowd!) to **`"craving warm, genuine company"`**, and suppress `mild` `Social` notes while actively `inSocial`.
  3. In off-screen autonomy (`7.4` / `8.4`), once `Solitude < 35` triggers solo recovery, hold solo mode until **`Solitude >= 65`** before scheduling autonomous `Social < 50` outings so introverts don't ping-pong hourly.
