# Kindroid Workshop Platform, Runtime, Concurrency & Credit Audit Report (Agent 5)

**Scope Audited:** KinState `0.2.0` (`kin.json`, `main.js`, `run/kin.js`, `run/program.js`, `src/core/{tracker,engine,state,notes,prompts,errors,time}.js`, `src/screen/{store,channel}.js`, `docs/especificacao-weak.md`), `Clotheskin` (`main.js`, `screen/app.js`), and the planned 10-Need + 4-Subsystem specification (`kinstate-refinamento-status.md`).
**Verification Scripts:**
- `/home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/audit/agent5/runtime_audit_benchmark.mjs`
- `/home/ariel/.gemini/antigravity/brain/ecfdc290-36c0-4b7f-9a7c-8b6d728b85e5/scratch/audit/agent5/verify_quarter_dst.mjs`

---

## Executive Summary & Benchmark Scorecard

| Metric / Runtime Constraint | KinState `0.2.0` / Unoptimized | Proposed Architecture | Measured Impact |
|---|---|---|---|
| **30-Day `kin ask` Calls (Active User, 2.5h chat/d)** | `2,880` calls (`5,760` worst-case w/ retry) | **`122` calls** (15m math + adaptive `kin ask`) | **`-95.8%` LLM credit burn** |
| **14-Day `kin ask` Calls (User Away / Idle)** | `1,344` calls reading frozen chat | **`44` calls** (`0` when `paused`/`stopped`) | **`-96.7%` to `-100%` burn** |
| **14-Day Catch-Up (`4,032` steps) + 48h Lookahead (`576` steps)** | `588.37 ms` cold / `241.76 ms` warm median | **`38.02 ms` cold / `23.82 ms` warm median** | **`15.5×` faster cold start** |
| **Quarter-Hour Wall-Clock Cache (`525,600` steps, 5 extreme DST zones)** | `9,216` `formatToParts` calls / 14d | `1,536` calls / 14d | **`0` mismatches across 365d** |
| **`status.json` Size After 1 Year (10 Needs + 4 Subsystems)** | `336.3 KB` / Kin if NPCs/hurts unbounded | **`21.5 KB` (1 Kin) / `112.1 KB` (5 Kins)** | **O(1) constant size forever** |
| **Post-`ask` `kin tell` Starvation (`ask` takes 78s of 100s budget)** | `22s` left `< 25s` required → **all 5 tells skipped** | Guaranteed `28s` post-`ask` window (`8s`/tell) | **0 starved `kin tell` runs** |
| **Stale Subsystem Notes After Recovery/Reconciliation (`--ttl 24`)** | Stuck in Kin context up to **22–24 hours** | **`--ttl 1` Tombstone Note** on `active → ok` | **Neutralized immediately; gone in 1h** |

---

## 🔴 CRITICAL Findings (Must-Fix Architectural Blockers)

### CRITICAL-1: Runaway LLM Credit Burn (`2,880 kin ask/mo`) & Detecting Active Chat vs. Off-Screen Autonomy Without Raw Message Timestamps
- **Where:** `kin.json` (`*/15 * * * *`), `run/program.js:91-100`, `137-159` (`scheduled -> check -> readMoodOf`).
- **Root Cause:**
  1. `0.2.0` couples **mathematical need decay** with **`kin ask` LLM reading** on every 15-minute cron tick (`96/day`), lacking Clotheskin's `autoState` (`running | paused | stopped`), `readIntervalS` slider, scene-sleep pause, and `retryAt` server-error exponential backoff.
  2. With `grants: ["kin:read", "chat:read:2"]`, `main.js` receives **zero raw chat messages or message timestamps** from Kindroid. Without knowing if the user sent a message recently, the engine cannot distinguish *"chatting at 1:30 AM"* (hybrid sleep: scene rules, stay awake) from *"stopped chatting at 11:00 PM and slept for 10 hours"* (off-screen autonomy + scheduled sleep take over, stop burning `kin ask` on an unchanged chat).
- **Exact Architectural Solution:**
  1. **Split Execution into Two Independent Cadences inside `program.js`:**
     - **Engine Tick (every 15 min, `0` `kin ask` calls, `< 3 ms` CPU):** Advances the 10 Needs + 4 Subsystems (`advance()`), runs Off-Screen Autonomy when `mode === 'away'`, evaluates `notes.js` band crossings / TTL renewals, fires `kin tell` ONLY if a note changed/renews, and writes `status.json`. Skip `kin.kins()` on pure-math ticks that emit no `kin tell` or `kin ask` (cuts 1 `execFile` per 15 min).
     - **Scene Reading Tick (`kin ask`, gated):** Runs on schedule ONLY when `settings.autoState === 'running'` AND `now >= engine.nextSceneReadAt` AND `(!engine.retryAt || now >= engine.retryAt)` AND not in scheduled/scene sleep pause. (Manual `Update status` action always runs immediately.)
  2. **Privacy-Safe Turn-Anchor Hash (`engine.lastTurnHash`) to Detect Chat Activity:**
     - In Template 2 (`kin ask`), include one extractive field: `"anchor": "<u|k>:<verbatim last 6 words of the very last message in chat, original language>"`.
     - In `program.js` (in memory only!), normalize `anchor` (`toLowerCase()`, strip punctuation/extra spaces) and hash via 32-bit FNV-1a (`sentenceMark` from `Clotheskin/main.js:120`), persisting **only** the 8-hex-char `engine.lastTurnHash` in `status.json`. **Zero chat words ever touch `status.json`, `stderr`, or `kin end`**, strictly honoring `CLAUDE.md` and *"The chat is never kept"*.
  3. **Mode Switch (`scene` ↔ `away`) & Adaptive Idle Polling Ladder:**
     - **When `turnHash !== engine.lastTurnHash` (New chat activity!):**
       - Set `engine.lastTurnHash = turnHash`, `engine.idleChecks = 0`, `engine.lastChatActivityAt = now`, `entry.inChatSince = entry.inChatSince || now`.
       - If transitioning from `away` (`engine.mode === 'away'`), close `entry.away.to = now` and emit `--key away --ttl 4` once (see MEDIUM-4).
       - Set `engine.mode = 'scene'`, apply parsed scene deltas, and set `nextSceneReadAt = now + settings.readIntervalS` (default `30m`, user-configurable `15m / 30m / 45m / 1h / 2h` with `90s` early cron tolerance like `Clotheskin/main.js:224`).
     - **When `turnHash === engine.lastTurnHash` (Chat is completely idle!):**
       - **Hard Gate:** Discard **100%** of action deltas (`food`, `drink`, `bathroom`, `shower`, `exercise`, `intimacy`, `hurt`) from this reading — zero new messages occurred!
       - Increment `engine.idleChecks += 1`. Once `now - lastChatActivityAt >= 45 min` (`idleChecks >= 1`), flip `engine.mode = 'away'` and `entry.inChatSince = null` so the **Off-Screen Autonomy Engine** and `sleepFrom–sleepTo` schedule take over immediately on the next 15-min math tick!
       - Step `nextSceneReadAt` along the **Adaptive Idle Backoff Ladder**:
         - `idleChecks === 1` → `+60 min`
         - `idleChecks === 2` → `+120 min`
         - `idleChecks 3..5` → `+240 min` (4h)
         - `idleChecks >= 6` (>24h away) → `+360 min` (6h, **awake hours only**; `0` probes while `asleep`!).
     - **Server Failure Backoff:** Port Clotheskin's `retryAt` (`maintenance` → `30m`; `server` → `min(60m, readIntervalS * 2^min(4, serverFailures - 1))`) so Kindroid outages don't double-tap `kin ask` every 15 minutes.

---

### CRITICAL-2: `chat:read:2` Unbookmarked 48h Window Causes Event Re-Counting in Slow Chats & Scroll-Out in Fast Chats
- **Where:** `kin.json:53` (`chat:read:2`), `src/core/constants.js:23`, `kinstate-refinamento-status.md` §1.4, §2.4, §13.2.
- **Root Cause:**
  1. `kin ask` leaves **no visible marker in the chat** (`run/kin.js:57`), while `chat:read:2` injects up to **48 hours** of chat into every `kin ask`. In a slow conversation (5 messages over 6 hours), a meal, alcoholic drink, shower, or relationship hurt from 4 hours ago remains visible inside `chat:read:2` for 48 hours. Deduplicating only by `"food name + short recent window"` fails both ways: once a 2h cooldown expires, the 4h-old wine is *still* in `chat:read:2` and gets counted again; within 2h, a genuine *second* beer/water is dropped; and nameless events (`bathroom`, `shower`, `exercise`, `cramps_relief`, `hurt`) cannot be deduplicated by food name at all.
  2. Conversely, `chat:read:2` is a time ceiling (`48h`), **not** an infinite token window. In fast RP (`40–60 msgs / 30 min`), Polaris's short-term context window (`~30–60` messages) scrolls brief actions (*"drinks water"*, *"takes ibuprofen"*) out of context if `readIntervalS` is `2h–4h`.
- **Exact Architectural Solution:**
  1. **Keep `grants: ["kin:read", "chat:read:2"]` unchanged:** Modifying `grants` in `kin.json` invalidates permissions for existing users (forcing manual re-approval in *Waiting for you*), and `2` days is ideal for Bootstrap (`Template 1`).
  2. **Three-Layer Scene Deduplication:**
     - **Layer 1 (`turnHash` equality):** Zero events applied when `turnHash === engine.lastTurnHash`.
     - **Layer 2 (Prompt Watermark Injection in Template 2):** Pass a compact ~180-char ledger of the most recent logged events directly into the `kin ask` prompt:
       `Already logged earlier (IGNORE unless a NEW separate occurrence happened AFTER it in newer messages): meal="${lastFood}" (${mFood}m ago), drink="${lastDrink}" (${mDrink}m ago), bathroom (${mBath}m ago), shower (${mShow}m ago), workout (${mWork}m ago), rel="${lastRelTag}" (${mRel}m ago). Inspect ONLY the newest messages from roughly the last ${lookbackMin} minutes at the bottom of the chat.`
     - **Layer 3 (Engine Idempotency Stamp):** Require each reported action in Template 2 to include `"fresh": true` / relative recency within `lookbackMin`, and store `(eventKind, normalizedLabel, turnHash)` so an event tied to a given `turnHash` can never apply twice even on priority race retries.
  3. **Active Reading Cadence Cap:** Default `readIntervalS` to **`30 min`** (`1800s`), cap the active-chat slider at **`2h` max** (`15m / 30m / 45m / 1h / 2h`), and display a UI hint when `> 30m` is selected (*"In fast chats, intervals over 30–60 min may miss brief snacks or drinks"*).

---

### CRITICAL-3: Inverted `tellNotes` → `kin ask` Execution Order & Post-`ask` Timeout Starvation (`22s < 25s`)
- **Where:** `run/program.js:24-28`, `151-159` (`tellAndRead`), `192-194` (`tell`), `281` (`ask`).
- **Root Cause:**
  1. **Order Inversion:** `program.js:154-155` runs `tellNotes()` **before** `kin ask` (`readMoodOf`). That worked in `0.2.0` ONLY because `0.2.0` never read scene actions! With Template 2 reading meals, drinks, bathroom, showers, painkillers, and reconciliations, running `tellNotes()` first sends false alerts (e.g., `[body] Hunger: starving (28)`) right *after* the Kin already ate in chat, burning `updatesToday` caps and poisoning the Kin's prompt for 15 minutes.
  2. **Timeout Budget Starvation (Proven in Benchmark):** When reordered so `tellNotes()` runs *after* `askAndRead()`, `ask()` currently reserves only `RESERVE_MS = 10,000 ms` (`left = deadline - now - 10,000`). If `askAndRead()` (initial `kin ask` + roleplay `buildCorrection` retry) takes `78s` of the `100s` budget, `ask()` succeeds (`22s >= 10s`), leaving `22,000 ms`. Then `tell()` (`program.js:193`) checks `deadline - now < RESERVE_MS + TELL_TIMEOUT_MS` (`22,000 < 25,000`) and **skips all 5 `kin tell` keys**!
  3. **Subprocess Count & Concurrency:** With 5 keys (`body`, `cycle`, `health`, `physical`, `relationships`) + `away`, a worst-case run spawns up to **13 `execFile` calls** (`2 get` + `1 kins` + `2 save1(get+put)` + `1 get settings` + `5 tell` + `2 ask` + `2 save2(get+put)` + `1 end` = **16 subprocesses**!). Do **NOT** parallelize `kin tell` for the same Kin with `Promise.all` (risk of server-side lost-update race if Kindroid stores per-Kin notes in one JSON column).
- **Exact Architectural Solution:**
  1. **Correct Pipeline Order:**
     - **Pure-Math Tick (no `kin ask` due):** `get(settings, status) -> advance() -> tellNotes() -> save(status) [only if rev/state/notes changed] -> end` (**3 to 5 subprocesses total**, `< 1.5s` wall time).
     - **Scene-Reading Tick (`kin ask` due):** `get(settings, status) -> kins() -> advance(pre-ask) -> askAndRead(Template 2) -> applySceneDeltas() -> re-read settings.tellBody -> tellNotes(sequential, priority-ordered) -> single save(status) -> end` (cuts out the redundant pre-ask `save()`, dropping subprocess count from ~16 to **7–9**; if `askAndRead` fails, `advance(pre-ask)` + `tellNotes` still execute and save!).
  2. **Rebalanced Time Budget (`RUN_BUDGET_MS = 100_000`, `WATCHDOG_MS = 110_000`):**
     - `POST_ASK_RESERVE_MS = 28_000` (used by `ask()`: `left = deadline - now - 28_000`, capping `askAndRead` at `72s` total).
     - `TELL_TIMEOUT_MS = 8_000`, `FINAL_SAVE_RESERVE_MS = 8_000` (`tell()` runs whenever `deadline - now >= 16_000`, guaranteeing time for sequential `tell` calls + final `save()`).
     - Dispatch changed `kin tell` keys **sequentially in strict priority order**: **`body` → `health` → `relationships` → `cycle` → `physical` → `away`**, updating `entry.engine.notes[key]` immediately after each `await tell()` succeeds so if time runs out after key #3, keys #1–#3 are saved and never double-sent.

---

### CRITICAL-4: Stale `--ttl 12` / `--ttl 24` Notes Persist After Condition Clears (Shower, Painkillers, Reconciliation)
- **Where:** `src/core/notes.js:45-81`, `run/kin.js:65-68`, `kinstate-refinamento-status.md` §12.2 Rule 6.
- **Root Cause:** `kin` CLI provides `kin tell --key <k> --ttl <hours> <text>` with **no delete command**. If `health` (`12h`), `physical` (`24h`), or `relationships` (`24h`) simply returns `null` when returning to normal ("100% silent on normal days"), the prior active note stays injected in the Kin's context until its 12h/24h TTL expires—making the Kin act sick after recovering, sore after resting, or cold/hurt 20 hours after reconciling! Additionally, `notes.js` in `0.2.0` sends `cycle` clear notes with `--ttl 24` and checks only `NeedState.value` in `bodyNote`, ignoring boolean/enum state transitions (`sweaty`, `stuffed`, `alcohol`, `asleep`).
- **Exact Architectural Solution — `--ttl 1` Tombstone / Resolution Note Protocol:**
  1. Maintain `engine.notes[key] = { text, at, ttl, active }` for every key (`body`, `cycle`, `health`, `physical`, `relationships`).
  2. Tighten active TTLs to minimize stale exposure if the user stops the app:
     - `body`: `--ttl 3`
     - `health`: `--ttl 6` (renewed at `5.5h`; acute medication relief updates the note immediately)
     - `relationships`: `--ttl 12` (renewed at `11.5h`)
     - `physical`: `--ttl 12` (renewed at `11.5h`)
     - `cycle`: `--ttl 24` (renewed at `23.5h`)
  3. **Immediate `--ttl 1` Tombstone on `active: true → false`:** Whenever a key has nothing pressing (`active === false`), check if the last sent note is **still within its TTL window** (`last.active && now < Date.parse(last.at) + last.ttl * 3600e3`):
     - If **yes**: send **one short neutralizer note** on that `--key` with **`--ttl 1`** (minimum 1-hour TTL, e.g., `"[health] Symptoms have passed; feeling fine now."`, `"[relationships] Things with Ariel feel settled again."`, `"[body, 2:15 PM] All physical needs are comfortable."`) and save `{ active: false, ttl: 1, at: now }`. Within 60 minutes, the tombstone expires on Kindroid's backend, leaving **zero tokens** in context on normal days!
     - If **no** (already expired or never active): send **nothing (`null`)** — 100% silent!
  4. Compute `[body]` state hash over all 10 need bands **plus** `sweaty`, `stuffed`, `alcoholBand`, and `asleep` so clearing `sweaty` via a shower at `Hygiene 75 -> 100` immediately updates/tombstones `[body]`.

---

### CRITICAL-5: Multi-Day Gap Collapses Daily Subsystem Rollovers (`tracker.js` vs. `engine.js`)
- **Where:** `src/core/tracker.js:44-45`, `src/core/engine.js:150-161`, `193-213`.
- **Root Cause:** `0.2.0` checks `const newDay = state.day !== today` **once outside `simulate()`**, and computes `cycleOn()` via static modulo `since % length`. In the refined spec, **every midnight boundary** drives stateful transitions: `Hunger` closes `dailyIntake` into a 5-step balance feeding `Physical` (`currentBodyShape`/`fitness`), `Cycle` fluctuates `±1–2d` (+ stress/illness stretch) and rolls `lastPeriod` forward, `Health` advances `day 1..N` to recovery + `14–21d` post-cure immunity and rolls passive illness risk, and `Relationships` advances neglect cooling and `unresolvedHurt` decay. Over a 10-day gap, running `newDay` once outside `simulate()` collapses 10 days into 1 day!
- **Exact Architectural Solution:** Move `advanceCalendarDay(newDayKey, state, values, profile)` **inside `simulate()`'s 5-minute loop** whenever `wall.day !== state.day` (updating `state.day = wall.day` immediately). Keep `tellsToday` and `updatesToday` reset in `tracker.js` when `entry.engine.day !== today`.

---

### CRITICAL-6: `one writer per file` Conflict on Story-Evolving Seed Fields (`relationshipType`, `lastPeriod`, `activityLevel`)
- **Where:** `CLAUDE.md:47`, `src/core/state.js` (`Profile` vs `Engine`), `src/screen/store.js:138`, `src/screen/views/profile.js`.
- **Root Cause:** `settings.json` is written **only** by the Screen; `status.json` is written **only** by the Run. However, `relation` (`crush` → `partner` → `ex`), `lastPeriod` (rolls forward every fluctuating cycle), and `activityLevel` (`sedentary` → `active`) are initialized by the user in `settings.json` and then evolve inside `status.json`. Reading `profile.<field>` directly clobbers evolved state whenever the user edits *any* profile field (like `sleepFrom`); ignoring `profile.<field>` after day 1 breaks manual user corrections in Profile!
- **Exact Architectural Solution — Per-Field `seedAt` Epoch Stamp + Live UI Draft Pre-fill:**
  1. In `settings.json` (`Profile`), maintain `seedAt: { lastPeriod?: string, activityLevel?: string, relation?: string }`, stamping `clock().toISOString()` in `store.setDraft()` **only** on the specific key the user touched.
  2. In `status.json` (`engine.seeds`), record `{ lastPeriodAt, activityLevelAt, relationAt }`. In `advance()`, adopt `profile.<field>` **if and only if** `profile.seedAt[k] && profile.seedAt[k] !== engine.seeds[k]`; otherwise preserve `status.json`'s evolved live value.
  3. In `src/screen/store.js` (`go({ name: 'profile' })`), pre-fill `S.draft` for those 3 fields from `S.status`'s live entry (`entry.relationships?.targets?.user?.type ?? profile.relation`, etc.) so the Profile UI always displays current story state without the Run ever touching `settings.json`.

---

## 🟠 HIGH Findings (Concurrency Races, Timezone Bugs & State Bounds)

### HIGH-1: `Update status` (`ctx.priority = true`) Blindly Overwrites Newer Scheduled Run Saves (`program.js:334`)
- **Where:** `run/program.js:329-340` (`save()`), `126`, `230`, `251`.
- **Root Cause:** `if (current && current.rev !== startRev && !ctx.priority) return null;` lets a user-triggered action (`priority = true`) overwrite `status.json` using state computed from a stale `base.rev`. If a scheduled run completed 2 seconds earlier (incrementing `tellsToday`, recording `engine.notes`, or applying a meal/rollover), `Update status` wipes those updates out and fires duplicate `kin tell` notes.
- **Exact Solution:** When `current && current.rev !== startRev` and `ctx.priority === true`, **re-base onto `current`**: re-run deterministic `advance(current, { profile, tz, now })` (`< 1 ms`) + apply the newly parsed `ask` payload + compute `tellNotes` against `current.engine.notes` and `current.tellsToday` before writing `rev: current.rev + 1`. Also never overwrite `current` in error handlers (`lines 126, 230, 251`) if `current.rev !== startRev`—patch `{ ...current, error: problem }` instead!

### HIGH-2: Do NOT Port Clotheskin's `planSleepPause` `setUTCHours` Bug (`Clotheskin/main.js:403`)
- **Where:** `Clotheskin/main.js:402-406` (`next.setUTCHours(h, min, 0, 0)`), referenced for KinState hybrid scene-sleep (`especificacao-weak.md` §12.3.3, `kinstate-refinamento-status.md` §3.3).
- **Benchmark Proof:** When a Kin in `America/Sao_Paulo` (`UTC-3`) reports `"wake_at": "07:30"`, `setUTCHours(7, 30)` wakes the Kin at **`04:30` local time** (3 hours premature!).
- **Exact Solution:** Resolve `wake_at` in `ctx.tz` using `minutesOfDay(now, tz)`: compute initial delta `((targetMin - minutesOfDay(now, tz) + 1440) % 1440) || 1440`, add to `now.getTime()`, and apply a one-step correction `(targetMin - minutesOfDay(candidate, tz)) * 60_000` so local `HH:MM` is exact even across DST spring-forward/fall-back nights.

### HIGH-3: `state.js` `.slice(0, 8)` Drops `"Now"` Rate Line, `away.items.slice(0, 24)` Drops Recent Days, and Unbounded Relationship NPCs Bloat `status.json` `15.6×`
- **Where:** `src/core/state.js:185`, `212`, and planned `relationships.targets`.
- **Benchmark Proof:**
  1. `normalizeNeed` (`state.js:185`) truncates `factors` with `.slice(0, 8)`. With 10 needs + subsystems (`Hunger`, `Mental`, `Desire`, `Energy`), `factors` reaches `9–12` items, **chopping off the final `"Now"` summary row** (`currentSlice8DropsNowTotal === true`). **Fix:** Increase to `.slice(0, 16)`.
  2. `normalizeAway` (`state.js:212`) uses `.slice(0, 24)`, keeping the **oldest** 24 items of a multi-day absence and discarding the **most recent** days! **Fix:** Keep newest items via `.slice(-24)` (and summarize older days into one header line).
  3. **1-Year `status.json` Size:** Bounded state (`<= 12` relationship targets, `<= 4` `unresolvedHurts`/target) measures **`21,516 B` (`21.0 KB`) for 1 Kin** and **`112,092 B` (`109.5 KB`) for 5 Kins** — completely flat over 1+ years. Unbounded scene NPC extraction (`120` NPCs, `25` hurts) bloats a single Kin to **`336,260 B` (`328.4 KB`, `1.68 MB` for 5 Kins)**, straining 60s `postMessage` polling (`store.js:16`) and `kin files get/put`. **Fix:** Pin `'user'` + attached Kins, cap total `targets` per Kin at **`12`** (LRU-evicting `acquaintance/casual` targets inactive `> 60d` with neutral trust/affection), and cap `unresolvedHurts` at **`4`** per target.

---

## 🟡 MEDIUM Findings (CPU Optimization, Date Validation & Privacy/CLI Hardening)

### MEDIUM-1: `15.5×` Cold-Start Speedup on 14-Day Catch-Up (`588 ms` → `38 ms`) for Container & Safari Harness
- **Where:** `src/core/engine.js:82-113` (`rateOf`), `187-213` (`simulate`), `249-265` (`nextChanges`).
- **Benchmark Proof:** Because `run/program.js` and `src/core/` also run in the browser dev harness (`CLAUDE.md:42`), `0.2.0`'s pattern—allocating formatted `factors` arrays on all `4,608` steps (then discarding `.factors`), creating `576` `new Map()` instances inside `nextChanges()`, and calling `formatToParts` `9,216` times—takes **`588.37 ms` cold (`241.76 ms` warm)** with 10 Needs + 4 Subsystems, janking mobile Safari.
- **Exact Solution:**
  1. Separate fast numeric `rateValueOf(id, moment): number` (used inside `simulate` and `nextChanges` loops, zero object/string allocations) from `describeRate(id, moment)` (called **once** at `now` for UI `factors`).
  2. Run `nextChanges()` as a single continuous `576`-step loop instead of calling `simulate()` 576 times.
  3. Cache `zonedParts` per 15-minute UTC epoch (`Math.floor(ms / 900_000)`): verified across **`525,600` steps (`365` days × 5 extreme DST zones: `America/New_York`, `America/Havana`, `Australia/Lord_Howe`, `Pacific/Chatham`, `Asia/Kathmandu`) with `0` mismatches**, cutting cold-start time to **`38.02 ms` (`23.82 ms` warm median)**.

### MEDIUM-2: `state.js:130` `day()` Accepts Impossible Dates Like `"2026-02-31"`
- **Where:** `src/core/state.js:130` (`Number.isFinite(Date.parse(v))`).
- **Benchmark Proof:** In V8/Node, `Date.parse("2026-02-31")` returns a finite timestamp (March 3), so `day("2026-02-31")` returns `"2026-02-31"`, corrupting `lastPeriod` and cycle day calculations.
- **Exact Solution:** Validate calendar round-trip:
  ```js
  const day = (v) => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d ? v : null;
  };
  ```

### MEDIUM-3: Privacy Boundary & CLI Option-Injection Hardening (`run/kin.js`, `errors.js`, New Parsers)
- **Where:** `run/kin.js:59, 66, 94`; `src/core/errors.js:23-31`; `run/program.js:229`.
- **Issues & Exact Fixes:**
  1. **Leading-hyphen CLI safety:** `kin.end()` guards `if (line.startsWith('-'))`, but `kin.tell()` and `kin.ask()` do not. Ensure every `tell` note starts with `[<key>` (`if (fact.startsWith('-')) fact = '[note] ' + fact`) so `kin`'s CLI parser never misinterprets a note/prompt as a flag.
  2. **Distinguish Kindroid Failure vs. Internal Bug Without Leaking Data:** In `main.js:61` / `errors.js`, `serviceProblem(e)` currently turns local JS exceptions (`TypeError` in subsystem math) into `'service request failed'`, falsely blaming Kindroid. Export `KinError` from `run/kin.js` (or tag `e.isKinError = true`): map `KinError` via `serviceProblem(e)` and map unexpected non-`KinError` JS exceptions to fixed string `'internal program error'` (still 100% fixed words, zero Kin/chat data leaked!).
  3. **Strict Fixed-Word Rule for New Parsers:** In all new parsers (`scene.js`, `relationships.js` `unresolvedHurt`, `bootstrap.js` JSON v2), `.error` strings must be static string literals—never interpolating `raw` tokens, NPC names, or hurt summaries—and `firstQuestion` (`program.js:229`) should return fixed `'The Kin’s answer couldn’t be read. Ask again.'` to `kin end` (matching `readMoodOf` line 217).

### MEDIUM-4: Formalize the 6th Ephemeral Key (`--key away --ttl 4`) for Off-Screen Diary Hand-Off
- **Where:** `especificacao-weak.md` §4.3 & §9.4 (`[away, last 18 h]`) vs. `kinstate-refinamento-status.md` §12.2 Rule 6 (lists 5 keys: `body`, `cycle`, `health`, `physical`, `relationships`).
- **Exact Solution:** Do **not** pack `[away]` diary events into `--key body` (where the next hunger/bladder band change 15 min later would overwrite the Kin's memory of what it did all day!). Send `--key away --ttl 4` **once** at the exact `away → scene` return transition (`away.toldAt = now`), and **never renew it**—giving the Kin 4 hours of natural conversational memory to mention its day before the note self-expires cleanly with zero cleanup cost.
