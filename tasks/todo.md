# Task List: Shiny Jirachi RNG Manipulation Assistant (web app)

Plan: [`plan.md`](plan.md). Spec: [`../SPEC.md`](../SPEC.md). Reference character **R**: name `ＺＺＺＧＧ`, boy, TID 17070, SID 2128, XX:00, Mudkip, Zigzagoon seen, options Fast / scene Off / Set / Stereo / L=A / frame type 2.

Every task also clears the standing bar: `npm test`, `npm run typecheck` and `npm run lint` pass; no weakened or removed tests; oracle cited in comments for formulas and constants. Sizes: S = 1-2 files, M = 3-5 files.

---

## Phase 0: Foundation and unknowns

### [x] Task 0: Scaffold and single-file build
**Description:** Create the project skeleton: TypeScript strict, Vite, Preact, Vitest, lint, and a build that inlines everything into `dist/index.html`.
**Acceptance criteria:**
- [x] `npm install`, `npm run dev`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` all exist and succeed (one trivial passing test).
- [x] `dist/index.html` contains no `src=`/`href=` to external files and shows a placeholder header.
**Verification:**
- [x] `npm run build && grep -E '(src|href)="[^#]' dist/index.html` finds only inline data.
- [x] Open `dist/index.html` from `file://` in a browser; the network panel shows zero requests.
**Dependencies:** None
**Files likely touched:** `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/app.tsx`
**Scope:** M

### [x] Task 1: Spike: `file://` behavior in the owner's browser
**Description:** A throwaway page, built with the T0 setup, answers three unknowns and records them in `tasks/spike.md`. It is not shipped.
**Acceptance criteria:**
- [x] Chrome: an inline Blob worker runs from `file://`. [x] The owner's browser.
- [x] Chrome: persists across reload; shared across folders (one `file://` origin). [x] After a browser restart, and the owner's browser.
- [x] Chrome automation: 60s run recorded (30Hz, not representative). [x] The owner's display: 59.88Hz, largest cue error 7.8ms (half-frame bound 8.35ms).
- [x] The decision for T6 (generator run in a worker; chunked fallback deferred) and for persistence (namespaced `localStorage`) is written down in `tasks/spike.md`. [x] Confirmed; fallback runner deferred (see `tasks/spike.md`).
**Verification:**
- [x] Results reproduced by running the spike page in a real browser (DevTools and the owner's manual run on the real machine).
**Dependencies:** Task 0
**Files likely touched:** `spike/index.html`, `spike/main.ts`, `tasks/spike.md`
**Scope:** S

### [x] Task 2: Golden tooling (Swift driver)
**Description:** A script compiles the native Swift sources unmodified together with a small driver and writes deterministic JSON to `test/golden/`. First output: checksum vectors.
**Acceptance criteria:**
- [x] `npm run gen-golden` regenerates `test/golden/checksum.json`; running it twice gives identical files.
- [x] The file contains named vectors (R at 8m02s27f = F500, 8m02s24f = F4FD; `Ｊａｙ` default = 25D9) plus at least 500 pseudo-random characters × times with fixed seeds.
- [x] The tool prints a clear error if `swiftc` is missing and does not touch the native source folders.
**Verification:**
- [x] Run twice; `diff` is empty. `git`-style check: native source folders unchanged.
**Dependencies:** Task 0
**Files likely touched:** `tools/golden/gen.sh`, `tools/golden/checksum.swift`, `package.json`, `test/golden/checksum.json`
**Result:** `test/golden/checksum.json` (about 560 KB): 3 named vectors, 600 seeded random vectors covering every enum value and name lengths 0 to 7, 5 clamp cases, 4 results tables (including both clamped edges). Two runs are byte-identical; the script hashes the native sources before and after and fails if they change.
**Scope:** M

### [x] Task 3: Core: checksum and name table
**Description:** Port the checksum words, fold, results rows and the 76-character name table, with wrapping 32-bit helpers.
**Acceptance criteria:**
- [x] Every golden vector matches exactly; the three named vectors pass.
- [x] Charset has 76 entries generated from the Swift table (no hand-typed codes); name word handles lengths 0 to 7.
- [x] Results rows: `2*range+1` rows clamped to 0 and 215,999; shift column correct.
**Verification:**
- [x] `npm test -- checksum`; boundary tests (TID/SID 0 and 65535, frame type 1 and 20, play time 0 and 215,999).
**Dependencies:** Task 2
**Files likely touched:** `src/core/u32.ts`, `src/core/charset.ts`, `src/core/checksum.ts`, `tools/gen-charset.sh`, `test/checksum.test.ts`
**Scope:** M

---

## Phase 1: Calculator
**Result:** 16 tests in `test/checksum.test.ts` (spec literals, 76-character table, 3 named + 600 random + 10 name edge cases + 5 clamp cases + 4 results tables from the Swift golden file, boundaries). Ten mutations (fold mask, missing-character code, Mudkip seen pair, frame step, minutes, Poochyena bit, grapheme counting, name length, girl bit, results upper bound) were each caught and reverted. Name length counts grapheme clusters like Swift's `Character`.

### [x] Task 3a (approved by the owner): Wireframes (owner approval gate for UI)
**Description:** Static HTML mockups in `design/wireframes/` (no app code). Draft 4 is written: Run with all five stepper steps (Plan, Start, TID, Target, Arm), the Target step with coverage and the no-good-path alternatives (all three clocks), the armed view with the Nudge panel and the cue states, the merged Calculator, and rough Identify/Log/Timers/Settings (including the technique defaults). Decided by the owner so far: tabs (no accordion), Character and Targets merged into a Calculator with its own working copy, stepper inside Run, sweep bar always shown, armed view keeps the tabs dimmed, Plan holds only name/gender/starter/clock, encounters and options are not in Plan.
**Acceptance criteria:**
- [x] Mockups exist for every screen in the spec (rough boxes allowed for Identify, Log, Timers, Settings).
- [x] Each page viewable at 1280 px in light and dark; Run also checked at about 600 px.
- [x] Values marked as placeholders (coverage, option changes, alternatives) are marked in the mockups.
- [x] The owner has approved the layout or listed changes; remaining decisions are written into SPEC.md section 5.1/5.4a.
**Verification:**
- [x] Open each page in a real browser (screenshots reviewed); owner review.
**Dependencies:** None (can run alongside Tasks 0 to 3); blocks Tasks 4, 6, 12, 13, 13a
**Files likely touched:** `design/wireframes/*.html`, `design/wireframes/wire.css`, `SPEC.md`
**Scope:** M

### [x] Task 4: Calculator tab (working copy, checksum, results table)
**Description:** Vertical slice of the first half of the Calculator screen: its own working copy of a character (name keypad, gender, TID/SID, starter, clock, encounters, options, play time), the big live checksum, the results table with find and copy, state persisted. Buttons "Load from Run" and "Use in Run" (refused while armed) are DEFERRED to Task 12 (no Run state yet); "Reset" is done. The name keypad and field components are built to be reused by the Run Plan step.
**Acceptance criteria:**
- [x] Entering R shows F500 at 8m02s27f and F4FD at 8m02s24f.
- [x] Number fields clamp to their ranges; seen starters are derived and read-only; reload restores the working copy; clock choices are labelled XX:00 (no change) / XX:01-59 (nudge) / 00:00.
- [x] Results table: range (default 60, max 9999), shift-0 row highlighted, find forward and back with wrap, copy selected rows as tab-separated text.
- [x] Editing the working copy never changes the Run character.
**Verification:**
- [x] Component tests for the keypad, fields and table; `npm run build` and a manual check in a browser for R.
**Dependencies:** Tasks 3, 3a
**Files likely touched:** `src/ui/calculator.tsx`, `src/ui/name-keypad.tsx`, `src/ui/results-table.tsx`, `src/state/calculator.ts`, `src/state/persist.ts`, `src/core/find.ts`, `src/app.tsx`, `src/styles.css`, `test/ui.test.tsx`
**Scope:** M

**Result:** 39 tests pass; typecheck, lint, build clean. In `dist/index.html` (Chrome): R gives F500 at 8m02s27f and F4FD at 8m02s24f, 1 network request (the document), no console messages, state restored after reload, 19,999 rows (range 9999) render in about 0.75s. The "shiny seed" tag arrives with Task 6. Last acceptance item (Run character untouched) holds trivially until Task 12 since the Calculator owns separate state in its own storage section.

### Checkpoint 1: Calculator
- [x] All tests, typecheck, lint, build pass
- [x] R verified in the real page; zero network requests; persistence works from the chosen file location (T1 result)
- [ ] **Review with owner before proceeding**

---

## Phase 2: Targets and numbers

### [x] Task 5: Core: shiny seeds and target search
**Description:** Wishmaker PID and shiny rule, the nine seeds computed at load, the target search, the 1440 option variants, ordering and limit.
**Acceptance criteria:**
- [x] Seeds equal `353D 3D60 7236 7360 9359 A030 CF37 ECDD F500`.
- [x] R, current options, 0 to 15min: 16 matches (first 0m02s35f, last 15m02s20f, spacing 3599); 0 to 12min: 13.
- [x] R, tuned, 5 to 8min: 1,572 matches, first four are the no-change F500 rows, next is `05m02s06f` `Frame type → 5`; R, tuned, 0 to 59min: 11,232.
- [x] Matches brute force over all frames (several characters) and over all 1440 variants on a short window; each result reproduces when applied; range ends inclusive.
**Verification:**
- [x] `npm test -- shiny`; golden file from Swift; the five native mutations (threshold, PID halves, sort key, range ends, sign) each fail a test.
**Dependencies:** Task 3
**Files likely touched:** `src/core/shiny.ts`, `tools/golden/shiny.swift`, `tools/golden/gen.sh`, `test/golden/shiny.json`, `test/shiny.test.ts`
**Scope:** M
**Result:** 81 tests pass (41 in `shiny`); typecheck, lint, build clean. Golden `test/golden/shiny.json` (3.5 MB, byte-identical on re-run, native sources unchanged) holds the native seeds, PIDs and 7 named plus 24 random search cases. The search is a generator (`searchShiny`, one progress step per option variant) with a synchronous wrapper `shinyTargets`. Full range with all 1440 variants takes about 0.4s in Node (target was 3s). Mutations: PID halves, both sort keys, range end, change-text test and threshold (`< 7`) each fail tests. `< 8` to `<= 8` survives because no seed gives a value of 8, 9 or 10 (an equivalent mutant). The sign mutation is covered by the changes-text test.

### [x] Task 5a: Core: outcome coverage and nudge
**Description:** The planner core for SPEC 5.4a: the 8 encounter outcomes, the baseline options (from the technique defaults), the nudge for a play time and outcome (all allowed option variants, fewest changes from baseline), coverage and worst-case for a play time, the ranked target list over a window, and the nearest P' search for an outcome.
**Acceptance criteria:**
- [x] Exact identities hold for several characters: adding Zigzagoon equals frame type +8 steps (frame types up to 12), adding Wurmple equals Sound Mono to Stereo.
- [x] `coverage(P)` and `worst(P)` equal a brute force over all 8 outcomes and all 1440 variants for sampled characters and play times; each returned nudge reproduces (apply it, get a shiny seed); a baseline that already hits returns zero changes.
- [x] Ranking is coverage high, then worst low, then earlier time, then a stable key; deterministic on ties; per-option "may change" restrictions are honored.
- [x] `P'` search returns the nearest play time (at least a given minimum lead ahead) with a nudge for the outcome, or none.
**Verification:**
- [x] `npm test -- planner`; golden values from a small Swift check using the native `ShinyTargets` code where it applies; mutations (outcome constants, baseline compare, rank order) each fail a test.
- [x] Timing: a 5 to 15 minute window search is measured (target under 3s in the browser) and recorded.
**Dependencies:** Task 5
**Files likely touched:** `src/core/planner.ts`, `test/planner.test.ts`, `tools/golden/planner.swift`, `test/golden/planner.json`
**Scope:** M
**Result:** `src/core/planner.ts` (outcomes, technique defaults, `bestNudges`/`bestNudgeAt`, `nearestNudgeTime`, `scoreWindow`, `rankTargets`, `planTargets`); shared inner loop `scanVariant` now in `shiny.ts`. 28 planner tests; golden `test/golden/planner.json` (native best nudge per play time for 14 random characters, byte-identical on re-run). Only variants within the nudge limit are scored, so a play time with no nudge inside the limit is simply not covered. A tie between equally near play times picks the earlier. Wingull is +32 after the fold only when the 32-bit sum does not wrap (tested that way). Timing: `planTargets` for R over 5 to 15min takes about 0.28s in Node (975 targets at coverage 4 or more); browser timing is still to be measured. Mutations (outcome order, outcome flags, change count, limit compare, both rank keys, best-nudge compare, may-change filter) each fail tests.

### [x] Task 6: Calculator: plain target finder and shiny-seed table
**Description:** The second half of the Calculator screen, over the Task 5 core and the strategy chosen in Task 1: min/max minutes, tune toggle, progress and Cancel, first 500 plus total, "Use this target" (copies play time and options into the working copy), and the table of the nine shiny seeds (nature, IVs, berry marked unverified).
**Acceptance criteria:**
- [x] Reference counts from Task 5 shown in the UI; status line as in the native app ("N matches, showing the first 500...").
- [x] Full-range tuned search under 3s and the page stays responsive (no main-thread stall over 100ms measured during the search).
- [x] The seed table equals the nine seeds with nature and IVs from `Jirachi_Spreads.txt` (test reads it read-only).
**Verification:**
- [x] Tests for the state; measured stall and time in a real browser; manual check of R.
**Dependencies:** Tasks 4, 5, 1
**Files likely touched:** `src/ui/target-finder.tsx`, `src/ui/seed-table.tsx`, `src/worker/targets.worker.ts` or `src/core/chunked-search.ts`, `src/state/targets.ts`, `test/target-finder.test.tsx`
**Scope:** M
**Deferred:** the Frame/Offset box (idFrame field, Copy buttons, timing-constants disclosure) moves to Task 8, since it needs the flowplan core and the plan constants; it will be added to the Calculator there.
**Result:** 120 tests pass; typecheck, lint, build clean. Search runs in an inline worker (`src/worker/`, `?worker&inline`), with the same generator on the main thread in 8ms slices as fallback (also used by tests). In `dist/index.html` from `file://` (Chrome): R 0 to 15min untuned gives 16 matches (first 00m 02s 35F, last 15m 02s 20F); R tuned 0 to 59min gives 11,232 matches in 0.31s with the first 500 listed, progress bar shown, longest animation-frame gap 17ms (one frame), no long tasks, one blob request for the worker, no console messages. The seed table (nature, IVs, berry marked unverified) is computed by `src/core/jirachi.ts` and checked against all 65,536 lines of `Jirachi_Spreads.txt` (read-only) plus the nine rows in SPEC. The big checksum now shows a "shiny seed" tag. Finder inputs (from, to, tune) persist; results do not. Defaults are 0 to 15min with tuning off (the reference counts).

### [x] Task 7: Core: Gen III dead-battery lookup
**Description:** PokeRng from seed 0x5A0, frame to TID/SID, search by TID and/or SID over a range.
**Acceptance criteria:**
- [x] TID 17070 gives frame 4500, SID 2128; frame 4413 gives TID 15456, SID 42066.
- [x] Returns every match in range (a TID can repeat); optional sort by closeness to an approximate frame; golden over the first 20,000 frames equals Swift.
**Verification:**
- [x] `npm test -- gen3`; golden JSON.
**Dependencies:** Task 3 (u32 helpers)
**Files likely touched:** `src/core/gen3.ts`, `tools/golden/deadbattery.swift`, `test/golden/deadbattery.json`, `test/gen3.test.ts`
**Scope:** S
**Result:** 142 tests pass (22 in `gen3`); typecheck, lint, build clean. `src/core/gen3.ts`: `idsAtFrame`, `searchGen3` (optional TID/SID, range clamped to 0..16,776,959, optional sort by closeness, unfiltered listing capped with a `truncated` flag). Golden `test/golden/deadbattery.json` (native table of the first 20,000 frames plus 12 searches including repeating TIDs and a 400,000-frame range; byte-identical on re-run). The driver is named `deadbattery.swift` because `gen3.swift` collides with the native `Gen3.swift` on a case-insensitive filesystem. A TID search to the engine limit (16.7 M frames) takes about 0.12s in Node. Mutations (seed, TID/SID swap, skip count, range end, both sort keys, multiplier) each fail a test; the tie-break mutation first survived and a test was added.

### [x] Task 7a: Core: path finder (starter and clock)
**Description:** For a known TID/SID, score the preferred starter and clock over the planning window and, if no reachable target meets the minimum coverage, rank the alternative starter and clock combinations (all three clocks considered, 00:00 flagged as hard to set, per the owner decision in SPEC 5.4a). The rival's starter follows the starter; name and gender are never varied.
**Acceptance criteria:**
- [x] Returns the preferred path when it meets the minimum coverage; otherwise the alternatives sorted by coverage, then worst, then earliest reachable target.
- [x] Rival's starter is derived (Mudkip gives Treecko, Torchic gives Mudkip, Treecko gives Torchic) and reflected in the seen word; reachability margin is cue span + 3s.
- [x] Equals a brute-force evaluation for sampled characters; all three clocks are considered and 00:00 is flagged as hard to set.
**Verification:**
- [x] `npm test -- pathfinder`; measured time for the up to 9 starter and clock combinations over the window (recorded with Task 5a's timing).
**Dependencies:** Tasks 5a, 7
**Files likely touched:** `src/core/pathfinder.ts`, `test/pathfinder.test.ts`
**Scope:** S
**Result:** `src/core/pathfinder.ts` (`scoreCombo`, `findPath`, `rankOptions`, `windowFor`, `RIVAL_STARTER`). 155 tests pass in total (13 in `pathfinder`); typecheck, lint, build clean. Each combination equals an independent brute force (core checksum words and the shiny table only) on two characters and two windows, including a `notBefore` reachability limit. The caller works out `notBefore` (cue span plus 3s ahead of now) in play frames. Alternatives are scored only when the preferred combination misses the minimum, so the usual cost is one scan. Timing in Node for R, 5 to 15min: preferred only about 0.28s, all nine combinations about 2.6s (so run it as a generator in the worker with progress). Sort order: coverage high, worst low, clock easier, earlier best target, starter order. Nine mutations (rival map, clock order, both sort keys, reachability limit, preferred exclusion, minimum test twice, hard-clock flag) each fail a test. Note: with the default technique most windows reach coverage 8, so the alternatives list will rarely be needed.

### [x] Task 8: Core: Frame/Offset plan and Fixed timer validation
**Description:** Frame/Offset numbers (with bias), the Calculator's Frame/Offset box (moved here from Task 6: idFrame field, Copy buttons, timing-constants disclosure) and validation of the manual Fixed timer fields (no native timer-file support).
**Acceptance criteria:**
- [x] `idFrame` 4500 and R at 28,947 frames gives Frame 4413, Offset 494,042; 9m02s26f offset differs by 60,256 or 60,257ms.
- [x] Validation gives a specific error per field for a table of inputs (limits, `interval*(beeps-1)`, malformed numbers, sorting of offsets).
**Verification:**
- [x] `npm test -- flowplan timerspec`; the Frame/Offset numbers come from the golden/known values above.
**Dependencies:** Task 3
**Files likely touched:** `src/core/flowplan.ts`, `src/core/timerspec.ts`, `src/ui/frame-offset-box.tsx`, `tools/golden/flowplan.swift`, `test/golden/flowplan.json`, `test/flowplan.test.ts`, `test/timerspec.test.ts`
**Scope:** M
**Result:** 180 tests pass (11 flowplan, 12 timerspec, 2 UI); typecheck, lint, build clean. Golden `test/golden/flowplan.json` is the native `FlowTimerPlan.numbers` over a grid of id frames and play times plus random constants and exact .5 cases (byte-identical on re-run). Rounding is half away from zero like the native code (JavaScript's `Math.round` differs on negative halves). Bias is tested as equivalent to shifting the play time. In `dist/index.html` (Chrome): R at 8m02s27f with idFrame 4500 shows Frame 4413 and Offset 494042, idFrame persists, no console messages. Timer validation follows the native rules but gives one message per field, does no wraparound arithmetic (the native code wraps `interval * (beeps - 1)` in 32 bits) and treats 0 beeps as no cues. The constants in the box are read-only until Settings (Task 14). Mutations (rounding, bias, id adjustment sign, delay sign, both limits, sorting, `-0` parsing, span formula) each fail a test.

### Checkpoint 2: Core and Targets
- [x] All core modules golden-tested; mutation spot-checks on T5 and T5a pass; planner timing recorded
- [x] Calculator target finder reference counts and timing verified in a browser
- [ ] **Review with owner before proceeding**

---

## Phase 3: Timer and Run screen

### [x] Task 9: Core: scheduler
**Description:** Pure functions over an injected clock: cue times for the Fixed timer and the Variable Offset engine, Submit enable rules, ± frame, Undo, remaining time, reachability with margin (cue span plus 3s).
**Acceptance criteria:**
- [x] Fixed: j-th cue at `offset - j*interval`; the last cue exactly at the offset.
- [x] Variable: target `= start + frame/fps*1000 + offset + adjusted`; Submit enabled only while running, not already submitted, and the target at least `interval*(beeps-1)` ahead; ± moves one frame (`1000/fps` ms); Undo restores.
- [x] Reachability: a target closer than span + margin is flagged with a reason; "next target" is +3599 frames when the same seed repeats.
**Verification:**
- [x] `npm test -- scheduler` with a fake clock; edge cases at exact thresholds.
**Dependencies:** Task 8
**Files likely touched:** `src/core/scheduler.ts`, `test/scheduler.test.ts`
**Scope:** S
**Result:** `src/core/scheduler.ts` (cue times, Fixed cues, Variable Offset state machine with Submit/plus-minus/Undo rules, reachability, `earliestReachable` for the target search, next repeat) and 27 tests with a fake clock. Undo cancels the submission and its presses, as the native timer does. Plus/minus follows the native rule (more than span plus 50ms ahead). 9 mutations caught.

### [x] Task 10: Visual cue renderer
**Description:** `requestAnimationFrame` engine that fires each cue on the display frame nearest its time, renders a flash and an optional sweep bar, with latency offset and photosensitivity rules.
**Acceptance criteria:**
- [x] Pure selection function: for simulated frame times at 60, 120 and 30Hz, the chosen frame is within half a frame of the target.
- [x] Final cue has a distinct color; flash length configurable (default 120ms); latency offset signed; "no flashing" switch.
- [x] Interval below 334ms triggers a warning and explicit confirmation; `prefers-reduced-motion` defaults to the sweep bar.
**Verification:**
- [x] Unit tests for selection and gating; real-browser run recording the observed error per cue (feeds T21's device checklist).
**Dependencies:** Task 9
**Files likely touched:** `src/cues/raf-engine.ts`, `src/cues/render.tsx`, `src/cues/gating.ts`, `test/cues.test.ts`
**Scope:** M
**Revised after review:** the flash is drawn on a panel, never the full page; the only modes are Panel flash (default) and Sweep bar only. The 7.2ms figure in `tasks/spike.md` was measured with the earlier full-page flash. The scheduling is unchanged.
**Result:** `src/cues/` (gating, raf-engine, sweep, render) plus a Cue test card on the Timers tab (interval, beeps, flash length, display delay, No flashing) that records the observed error per cue. 41 tests, 10 mutations caught. Real browser from `file://` (59.9Hz display): 5 cues, error 1.5 to 2.0ms (half a frame is 8.3ms), cue and final flash both seen, no console messages. Display delay is defined as how late the flash reaches the eye, so a positive value draws it earlier. Capture card not measured yet (Task 21).

### [x] Task 11: Timers tab: manual Fixed Offset timer
**Description:** Single timer row with validation messages, countdown display, start/stop and cue via T10. No file save or load. The Practice sub-view arrives in Task 15.
**Acceptance criteria:**
- [x] `567928/73886/249918`, interval 500, beeps 5 is accepted; the last cue of each offset coincides with it.
- [x] Errors shown per field exactly as T8 defines; Start disabled while invalid.
- [x] The three fields persist with the other settings; no save or load buttons.
**Verification:**
- [x] Component tests; manual run with a 5s timer in a real browser.
**Dependencies:** Tasks 8, 9, 10
**Files likely touched:** `src/ui/timers-fixed.tsx`, `src/state/timer.ts`, `test/timers-fixed.test.tsx`
**Scope:** M
**Result:** `src/ui/timers.tsx` (sub-view: Manual timer, Practice placeholder), `timers-fixed.tsx`, `use-cue-settings.ts` (cue settings shared by the timer and the Cue test card, whose fields are now labelled Test interval and Test beeps), `src/state/timer.ts`. Countdown in the cue panel, fields locked while running, ends 600ms plus flash length after the last offset, warns if the tab was hidden during a run, confirmation re-asked after any field change. 17 new tests, 9 mutations caught (one survivor fixed with a test). Real browser: 1999 gives the T8 error text and disables Start, a 5s run flashed cue then final and counted down from 5.000, no console messages.

### [x] Task 12: Run screen, part 1: Plan, Start, TID
**Description:** The stepper shell and its first three steps. Plan (name keypad, gender, starter, clock only, with the lock rules), Start (stopwatch), and TID (Gen III lookup panel that sets `idFrame` and the SID and locks name and gender). A finished step collapses to a summary; later steps stay locked; the Plan row stays visible.
**Acceptance criteria:**
- [x] Plan holds only name, gender, starter and clock; the rival's starter is shown as derived; the clock choices are labelled XX:00 (no change) / XX:01-59 (nudge) / 00:00 in that order.
- [x] Start begins a stopwatch only on a click. TID 17070 lists frame 4500 with SID 2128; several matches are all shown; picking one sets `idFrame`.
- [x] After the TID is entered, name and gender show a lock and cannot be edited; starter and clock remain editable until arming.
**Verification:**
- [x] Component tests for the step states and locks; manual check in a browser.
**Dependencies:** Tasks 3a, 4 (name keypad component), 7, 10
**Files likely touched:** `src/ui/run.tsx`, `src/ui/plan-step.tsx`, `src/ui/lookup-panel.tsx`, `src/state/run.ts`, `test/run-steps.test.tsx`
**Scope:** M
**Result:** `src/state/run.ts` (pure reducer with the lock rules), `use-run.ts`, `run.tsx`, `plan-step.tsx`, `lookup-panel.tsx`, `stopwatch.ts`. Run is now the first tab. Only the plan is saved: a reload starts a fresh attempt (the stopwatch cannot survive it). Also added the Calculator's "Load from Run" and "Use in Run" buttons (Use in Run is disabled once the TID exists, with the reason). 36 new tests, 13 mutations caught (2 equivalent: the step already implies them). One survivor exposed a real gap, now fixed: Start was enabled if the name was cleared while the Plan was reopened. Real browser from `file://`: TID 17070 lists 224 frames in 58ms, with SID 2128 it lists frame 4500 only, the stopwatch shows nothing until Start is clicked, no console messages. Target and Arm are placeholders until Task 13.

### [x] Task 13: Run screen, part 2: Target step and Arm
**Description:** The Target step (coverage-ranked list, per-outcome detail, "too close" greying, next target, the no-good-path banner with alternatives that update the Plan) and the Arm step (Frame/Offset, plus and minus frame, Undo, Arm).
**Acceptance criteria:**
- [x] For R with `idFrame` 4500 and the 8m02s27f target: Frame 4413, Offset 494042 shown and used.
- [x] The list uses Task 5a ranking; targets within span + 3s of the elapsed time are greyed with the reason; "next target" moves +3599 frames.
- [x] When the preferred path is not good (Task 7a), the banner and alternatives appear; picking one updates the Plan (and the rival's starter) and refreshes the list.
- [x] Nothing arms by itself; Arm switches to the armed view.
**Verification:**
- [x] Fake-clock tests for the Target and Arm flow; manual run in a real browser.
**Dependencies:** Tasks 5a, 6, 7a, 8, 9, 12
**Files likely touched:** `src/ui/run-target.tsx`, `src/ui/run-arm.tsx`, `src/state/run.ts`, `test/run-target.test.tsx`
**Scope:** M
**Result:** `run-target.tsx`, `run-arm.tsx`, `armed-view.tsx` (first version: Abort, remaining, elapsed, cue panel and sweep bar; plus/minus, Undo, Nudge and the log prompt stay in 13a), `src/worker/plan-job.ts`, `plan.worker.ts`, `plan-runner.ts` (scoring in an inline worker with a sliced fallback), `pathfinder.ts` gained `summarize` and `visibleList` so reachability is re-evaluated live from one scoring (the worker returns only frame, coverage and worst, nudges are recomputed for the selected play time). Only the preferred starter and clock are scored unless it has no good path, then the other eight. Pre-arm plus and minus (up to 300 frames) with a Reset button. 59 new tests, 16 mutations caught (3 survivors got tests). Real browser from `file://`: R's plan scored in 0.3s in the worker, banner "good path", Arm showed Frame 4413, armed view counted down and tabs were disabled, Abort returned to Target, no console messages. The Run cue group is fixed at 5 beeps / 500ms and the plan constants are the defaults until Settings (Task 14).

### [x] Task 13a: Armed view and Nudge panel
**Description:** The armed screen: dimmed tab bar with Abort, time remaining, elapsed, sweep bar (always shown), plus and minus frame and Undo, read-only character line, and the Nudge panel (species checkboxes, option-change to-do list with done ticks, P' re-aim with re-submit, collapse to one line in the cue span). Ends with the "Done, log this attempt" prompt.
**Acceptance criteria:**
- [x] Ticking encounters updates the to-do list to the Task 5a nudge for the current P; a species ticked later changes the list and warns about items already marked done.
- [x] "No nudge" shows the nearest P' that is at least span + 3s ahead and re-submits it (Undo restores); none offered when none exists.
- [x] Tab bar dimmed and disabled; the countdown panel (not the page) flashes only during the cue span; the sweep bar is visible in every armed state; the panel collapses in the cue span.
**Verification:**
- [x] Fake-clock tests of the panel and re-aim flow; manual end-to-end run in a real browser for R with a short offset.
**Dependencies:** Tasks 5a, 10, 13
**Files likely touched:** `src/ui/armed-view.tsx`, `src/ui/nudge-panel.tsx`, `src/state/run.ts`, `test/nudge-panel.test.tsx`
**Scope:** M
**Result:** `nudge-panel.tsx`, `armed-view.tsx` (plus/minus frame, Undo, live collapse and lock flags, done card with a Task 19 placeholder), `core/nudge.ts`, armed reducer actions `seen`, `markDone`, `armedAdjust`, `reaim`, `undo`. The nudge follows the aimed play time (target plus adjustment). Undo pops a history of adjustments and re-aims. 16 new tests (349 total), 12 mutations, 11 caught and 1 equivalent (a perf guard). Real browser from `file://`: armed R, nudge status shown, +1 frame moved the target to 05m 40s 38F, no console messages. Not run in a browser: the cue-span collapse, the done card and the re-aim button (covered by fake-clock tests only), since a full run takes minutes.

### [x] Task 14: Settings
**Description:** Editable constants (defaults -87, -20, 9726, FPS 59.7275, bias), cue settings, the technique defaults (baseline options Fast/Off/Set/Stereo/L=A/frame 10, per-option nudge permission, nudge limit, minimum coverage, planning window).
**Acceptance criteria:**
- [x] Constants persist and change Frame/Offset live; FPS is a plain positive number.
- [x] Technique defaults persist and are used by the planner (changing the baseline changes the nudge output).
**Verification:**
- [x] Tests for persistence; manual check.
**Dependencies:** Task 13a
**Files likely touched:** `src/ui/settings.tsx`, `src/state/settings.ts`, `test/settings.test.tsx`
**Scope:** M
**Result:** `settings.tsx` (timing constants, technique defaults, cues, reset with confirmation), `state/settings.ts` (field-by-field parsers with limits, `runCueSettings`), `use-settings.ts`. Saved under `constants`, `technique` and `runCues`. The constants feed the Calculator's Frame/Offset box, Target, Arm and the armed view. The technique feeds the planner and the Nudge. The Run cue group (interval, beeps) is now editable and threads through Target, Arm, the armed view, the Nudge panel and the reducer. An interval under 334ms needs an explicit yes (`fastOk`), and without it the Run shows the sweep bar only. Cue flash length, display delay and never-flash are also editable here (the same values as the Cue test). Planning window is capped at 59 minutes, because play time ends at 1 hour. 23 new tests (372 total). 20 mutations, 17 caught, 1 equivalent (the Arm button's guard already blocks what the reducer re-checks) and 2 got tests. Real browser from `file://`: changed extra delay, the Calculator Offset moved 494042 to 494142, a bad FPS showed the error, the value survived a reload, and no console messages. I put the default back afterwards.

### [x] Task 15: Practice mode and bias
**Description:** 5s practice timer; records presses against cue targets; reports mean, SD and bias in ms and frames; "Apply bias" feeds `biasFrames`.
**Acceptance criteria:**
- [x] Stats functions correct on known inputs; bias in frames equals `ms / (1000/59.7275)`.
- [x] Apply bias changes the offset by the expected number of ms.
**Verification:**
- [x] `npm test -- practice` passes. **Still open:** owner runs a 10-press practice on the real setup and the result is recorded.
**Dependencies:** Tasks 10, 14
**Files likely touched:** `src/core/practice.ts`, `src/ui/practice.tsx`, `test/practice.test.ts`
**Scope:** S
**Result:** `core/practice.ts` (error = press minus target, late is positive, sample SD, bias = minus the mean, frames = ms * fps / 1000, rounded to 0.01), `ui/practice.tsx` (rounds of a 5s timer with the Run's cue group, first press per round counts, Space is taken while running, a round with no press is counted and not recorded, Stop keeps what was recorded, Apply bias and Reset bias), Timers tab Practice view. Apply replaces `biasFrames` (the practice cue is not shifted by the bias, so the measurement is the raw press lag). 12 new tests (384 total). 15 mutations, 13 caught, 1 equivalent (the repeat check, `got` already blocks a second press) and 1 got a test. Real browser from `file://`: a press 40ms late was measured as +41.3ms. The later presses in that run were off because my script drifted, not the page. **The owner's 10-press practice on the capture setup has not been done.**

### Checkpoint 3: Timer and Run
- [ ] End-to-end Run flow works for R in a real browser (plan, start, TID 17070, target, arm, nudge, countdown, cue, done)
- [x] Fake-clock tests cover every timer rule; cue error measurement recorded (Browser measurement is in Task 10; the capture-setup measurement is on the device checklist.)
- [ ] **Review with owner; device checklist begins on the owner's capture setup**

---

## Phase 4: Identifier and log

### [x] Task 16: Core: Jirachi generation and nature table
**Description:** From a seed: PID, nature, IVs, held berry (optional rule), shiny; the standard 25-nature table.
**Acceptance criteria:**
- [x] For all 65,536 seeds, PID, IVs and nature equal `Jirachi_Spreads.txt` (0 differences); seed 2354 gives PID B1CB01F5, IVs 31/3/11/25/11/17, Mild.
- [x] Nature table matches the game (Adamant +Atk -SpA, Naughty +Atk -SpD, Mild +SpA -Def, and all others).
**Verification:**
- [x] `npm test -- identify`; the test reads the spreads file read-only and checks a recorded digest.
**Dependencies:** Task 3
**Files likely touched:** `src/core/natures.ts`, `src/core/jirachi.ts`, `test/identify-gen.test.ts` (the digest is recorded in the test, so no shell script; `identify.ts` starts in Task 17)
**Scope:** S
**Result:** `natures.ts` (the 25-nature table with the raise/lower rule, `natureEffect`, `describeNature`, `natureIndex`) and `jirachi.ts` (now also returns `shiny`, using the Jirachi's own OT). `identify-gen.test.ts` (7 tests): every one of the 65,536 seeds matches `Jirachi_Spreads.txt` (PID, IVs, nature, 0 differences) and the file's SHA-256 is the recorded one, seed 2354 (hex) gives B1CB01F5 / 31/3/11/25/11/17 / Mild, the shiny flag marks exactly the nine seeds, and all 25 natures are checked against a hand-written table (Adamant +Atk -SpA, Naughty +Atk -SpD, Mild +SpA -Def). 7 mutations, all caught. The file is read only. The berry rule is still the unverified one from SPEC 5.10.

### [x] Task 17: Core: stats, candidate search, near-target check
**Description:** Stat formulas with EVs and nature, observations (one or two), candidate search over all seeds, near-target check with luck percentage, play times per candidate for a character.
**Acceptance criteria:**
- [x] Level 5, Mild, 26/15/13/17/15/15, EVs 0: 54 candidates, 31 with Salac; 2354 is among the 54 and is not Salac.
- [x] At level 10 the seeds 02F9, 1720, 1911, 1C0C, 1F18 give the five distinct stat lines listed in the spec; a second observation keeps only seeds matching both.
- [x] Luck chance = `candidates * (2*window+1) / 65536` (about 3.4% for 54, window 20); play times per candidate equal `shinyTargets`-style checksum matches for R.
**Verification:**
- [x] `npm test -- identify`; property: a seed's own stats at level L find that seed; mutation spot-checks on the stat formula and nature table.
**Dependencies:** Task 16
**Files likely touched:** `src/core/identify.ts`, `test/identify-search.test.ts`
**Scope:** S
**Result:** `identify.ts`: `statsAt` (HP, nature, EVs), `validateObservation`, `matches`, `findCandidates` (one or more observations, optional nature and berry filter), `seedDistance` (wraps at 65536), `nearTarget` (window, nearest, luck capped at 1), `playTimesFor` (all 60 minutes, current options or all 1440 variants, per seed cap). 19 tests (410 total). Level 5 Mild gives 54 candidates (31 Salac, 23 Ganlon), 2354 is one and is Ganlon, the five level 10 stat lines match the spec, luck is 3.38% (1.94% for Salac). Play times for the nine shiny seeds equal `shinyTargets` for R. 14 mutations, all caught once I added a test that visits every play time of the hour. One finding: 02F9 shares its stats at levels 5 and 10 with a second seed (6BB5), so a second observation does not always leave one seed.

### [x] Task 18: Identify tab
**Description:** UI for observations (level, six stats, EVs, nature, optional berry), aimed seed and window, candidate list, near-target status, play times per candidate, "Add to log".
**Acceptance criteria:**
- [x] The 54 / 31 result reproduced in the UI; berry filter labelled "unverified"; status shows the luck percentage.
- [x] Aimed seed defaults to the last armed target.
**Verification:**
- [x] Component tests pass. **Still open:** manual check with the real Jirachi stats on the owner's Jirachi.
**Dependencies:** Tasks 6, 17
**Files likely touched:** `src/ui/identify.tsx`, `src/state/identify.ts`, `test/identify-ui.test.tsx`
**Scope:** M
**Result:** `ui/identify.tsx`, `state/identify.ts`, `ui/use-last-aim.ts`. Up to two observations (level, nature or Not sure, six stats, six EVs), berry filter labelled "rule unverified" (counts always show Salac and Ganlon, the list is filtered), aimed seed (typed hex, else the last armed target, shown with its play time), near window, supported / not supported status with the luck percentage, a candidates table (seed, nature, berry, shiny, IVs, stat line at a chosen preview level, play times for the Run's character, "needs the TID" before the TID is known, optional all-options search), Copy, and a disabled Add to log until Task 20. The last armed target is the nudge's seed for the encounters ticked and frames moved in the armed view, saved under `lastAim`. 16 new identify tests and 1 settings test (427 total). 18 mutations, 17 caught, 1 equivalent (skipping a scan that is never shown). **A real bug found in the browser:** edits made back to back before a redraw overwrote each other in the observation fields (stale closure). Fixed there and in the same pattern in Settings (technique baseline, nudge permissions, window), each with a test. Real browser from `file://`: level 5 Mild stats gave 54 · Salac 31 · Ganlon 23, aiming at 2354 gave supported with a 3.4% luck chance, no console messages.

### [x] Task 19: Core: attempt log and model status
**Description:** Attempt record type, validation, JSON export/import, banner state derivation.
**Acceptance criteria:**
- [x] Round trip (serialize, parse) is lossless; invalid files are rejected with a message and never overwrite existing data.
- [x] Banner: Unconfirmed (none), Supported (at least one near-target match), Confirmed (a shiny result aimed at a shiny seed).
**Verification:**
- [x] `npm test -- attemptlog`
**Dependencies:** Task 3
**Files likely touched:** `src/core/attemptlog.ts`, `test/attemptlog.test.ts`
**Scope:** S
**Result:** `attemptlog.ts` (core only, no storage): the `Attempt` record (character, constants and cue snapshots, idFrame, aim, outcome with shiny yes/no/not yet, optional identification), `validateAttempt` (strict, returns a clean copy), `serializeLog` and `parseLog` (versioned file, one bad entry or a repeated id rejects the whole file with the entry number), `mergeLog` (existing entries win, importing twice changes nothing), `readStoredLog` (bad entries are set aside in `unusable`, never dropped), `modelStatus` and `MODEL_TEXT`, `newAttemptId`. Confirmed needs a shiny outcome on an attempt whose aim is one of the nine shiny seeds and beats Supported. Supported needs an identification with a candidate inside the window. 18 tests (445 total). 17 mutations, all caught after 2 boundary tests (frame type 0, id length 64 and 65).

### [x] Task 20: Log tab and hooks
**Description:** Log list with edit and delete, export and import, banner; "Done" on the Run screen and "Add to log" on Identify create prefilled entries.
**Acceptance criteria:**
- [x] An attempt from Run and an identifier result both appear in the log; edit, delete, export, import work; banner changes as specified.
- [x] Storage failure or a corrupt log offers export first and never silently discards.
**Verification:**
- [x] Component tests; manual round trip in a browser (save, reload, export, import).
**Dependencies:** Tasks 13a, 18, 19
**Files likely touched:** `src/ui/log.tsx`, `src/state/log.ts`, `src/ui/run-arm.tsx`, `src/ui/identify.tsx`, `test/log-ui.test.tsx`
**Scope:** M
**Result:** `ui/log.tsx`, `ui/use-log.ts`, `ui/download.ts`, `state/log.ts`. The Log tab has the model banner (also in the title bar), entries newest first (when, character, target and seed, Frame / Offset, result with notes, identification summary), edit of result and notes, delete with a second click, Export JSON (download), Copy JSON, and Import JSON (merge, existing entries win, a bad file changes nothing and says why). The Run's Done card has "Add to log" (once), which builds the entry from the armed character, the options the nudge asked for, constants, cues, idFrame and the aim. Identify's "Add to log" attaches to the newest attempt with the same aim and no identification, else adds a new entry. Storage: entries that cannot be read are kept and written back with the log, shown with a notice and an export before an explicit discard; a failed save or unreadable storage shows a notice with Export and a "log not saved" tag, and loading never overwrites unreadable storage. 26 new tests (471 total). 21 mutations, 20 caught and 1 got a test (idFrame unknown shows no Frame / Offset). Real browser from `file://`: Add to log on Identify, the entry in the Log tab, export captured, reload kept it, re-import added 0, an import with a new id added 1, a bad file was refused with the entry reason, delete worked, no console messages. I cleaned the test entries out of the profile. **Not tried in a browser:** the Done card (covered by a fake-clock test), a real download into the Downloads folder, and a real quota failure.

### Checkpoint 4: Feature complete
- [x] Identifier and log verified against spec criteria; all tests pass
- [x] **Review with owner before hardening** (hardening went ahead on the owner's go-ahead)

---

## Phase 5: Hardening and sign-off

### [x] Task 21: Hardening
**Description:** Run the mutation list from the spec on the core, keyboard and accessibility pass, bundle-size and zero-network checks, and write the device checklist document.
**Acceptance criteria:**
- [x] Each listed mutation fails at least one test (equivalent mutants noted); results recorded in `tasks/mutation.md`.
- [x] Every control reachable by keyboard; readable in light and dark themes.
- [x] `dist/index.html` under 500 KB, zero network requests (DevTools), opens from `file://`.
- [x] `tasks/device-checklist.md` lists the measurements the owner must run (cue error with the capture setup, practice results) and records any done.
**Verification:**
- [x] `npm run build`, DevTools network panel, size check, manual keyboard pass.
**Dependencies:** Tasks 15, 20
**Files likely touched:** `tasks/mutation.md`, `tasks/device-checklist.md`, small fixes across `src/ui/*`
**Scope:** M
**Result:** `tasks/mutation.md` (38 core mutations: 2 equivalent, 4 survived the first run and got tests, the rest were caught), `tasks/device-checklist.md` (the owner's measurements, none done yet). Keyboard: every control is reachable and named (checked in all six tabs in a browser); two gaps fixed, the Run target list and the Calculator match list could only be picked with a mouse (rows now take Enter and Space), and the scrolling tables in Identify, Log and the seed list were not focusable. Both are covered by tests. Light and dark themes checked in a browser, and one colour fixed (the light green was 4.25:1 on white, now 5.5:1; the rest are at least 4.9:1). `dist/index.html` is 156 KB (limit 500 KB), the page makes one request (itself) from `file://`, and the only `fetch` in the bundle is the unused module-preload helper. One flaky test found and fixed: the brute-force check in `shiny.test.ts` timed out at 5s under a full parallel run (now 60s). 480 tests. **Update:** the mutation list was re-run on the current code on 21 Dec 2026 (36 caught, 2 equivalent, 0 survived, see `tasks/mutation.md`). **Not done:** the capture-card cue measurement and the owner's practice presses (they are on the device checklist), and arrow-key movement within the tab bar (the tabs are all reachable with Tab).

### [x] Task 22: Final verification and README
**Description:** Walk every success criterion in the spec, mark each met, unmet or unverified; write a short README with build, open and usage instructions and the known limits.
**Acceptance criteria:**
- [x] A table of every spec success criterion with status and evidence (test name or measurement).
- [x] README covers run from `file://`, local-server fallback, regenerating golden data, known limits (visible tab, no hotkeys, unconfirmed model). (Trimmed later at the owner's request to the essentials: open, limits, develop, golden data, license. Usage and hardware are on the About tab.)
**Verification:**
- [x] All commands in the spec's section 3 run clean.
- [ ] Owner review.
**Dependencies:** Task 21
**Files likely touched:** `README.md`, `tasks/verification.md`
**Scope:** S
**Result:** `tasks/verification.md` lists all 34 criteria: 31 met, 3 partly met (#8 untimed search speed, #14 planner responsiveness at 8 to 15min, #22 cue timing on the capture setup), 0 unmet. Browser pass on `file://`: one request, no console messages, keyboard and contrast clean in both themes. README written. `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` pass (628 tests, 240,287 bytes). **Not verified:** a real hidden tab, audible and on-time sound on a real output, the Run flow through Arm and light theme screenshots in the browser pass, and everything on the device checklist. Owner review is still to do.

### Checkpoint: Complete
- [x] All acceptance criteria met or explicitly recorded as unmet or unverified
- [ ] Ready for owner review

---

## Action items (from the Task 21 code review and the spacing passes)

Work through these in passes before or alongside Task 22. Mark each `[x]` with a one line result when done.

### Review items (Consider)
- [x] **A1: Typed storage problem instead of a string match.** `src/state/persist.ts:43` refuses to write when `problem?.includes('unreadable')`. Make `readAll` return a typed reason (for example `kind: 'unreadable' | 'unavailable'`) and branch on that, so rewording the message cannot disable the overwrite guard. Keep the existing tests and add one that fails if the guard stops working. **Result:** `readAll` returns `kind: 'unreadable' | 'unavailable'` and `writeSection` refuses whenever a kind is set. This is stricter than before: it also refuses when storage could not be read at all, because it cannot tell what would be replaced. Two new test cases (3 mutations caught).
- [x] **A2: Remove the `Six` casts.** Type the Identify form fields as `Six` (`ObsForm.stats` and `evs`), drop the `as unknown as Six` casts in `src/state/identify.ts:80` and `src/ui/identify.tsx:103`, and use `NO_EVS` from `core/identify.ts` instead of the inline zero array. **Result:** `ObsForm.stats` and `evs` are `Six`, parsing builds the tuple without casts, a new `setSix` helper replaces the `map`, and the zero array is `NO_EVS`. All three casts are gone. New `test/identify-state.test.ts` (4 mutations caught, plus the UI edit test).
- [x] **A3: Replace the nested tab ternary in `src/app.tsx`.** Pick the panel with a small map from tab id to panel (or one `renderPanel(id)` function) instead of the long ternary chain at line 72. No behaviour change, the tests are the guard. **Result:** `app.tsx` now has a `panels` record keyed by tab id and renders `panels[t.id]()`. No behaviour change. 485 tests, typecheck, lint and build pass, and all six tabs open in a browser with no console messages.

### Review items (Optional)
- [x] **A4: Move the Identify play-time scan off the main thread.** The "with option changes" scan freezes the page for a few seconds. Reuse the worker with chunked fallback that the target search uses. **Result:** new `src/worker/job-runner.ts` (`runChunked`, `runInWorker`, `serveJob`) holds the one worker or sliced loop; the plan scoring now uses it (`plan-runner.ts` and `plan.worker.ts` shrank to a few lines) and the play-time scan is a generator (`playTimesSteps`, one step per option combination) run through `times-runner.ts` and `times.worker.ts`. Identify shows a percentage during the scan, `failed` (with the reason as a tooltip) on an error, and cancels a scan that is replaced or unmounted. 10 new tests (495 total). Browser: the refactored plan worker produced the Target list from `file://` with no console messages. The Identify scan itself could not be run in the browser, see A7. The Calculator's target search still has its own older runner pair (`chunked-runner.ts`, `worker-runner.ts`) with the same shape, left for a later pass.
- [x] **A5: Debounce the storage write.** Identify and Settings rewrite the whole stored JSON (including the log) on every edit. Write after a short pause and on unload instead. **Result:** measured and not done. With 1000 log entries (800 KB, far more than a real log) a read, parse, stringify and merge costs 1.45ms per write. Debouncing would also break the synchronous save-result reporting the Log tab relies on, so the cost is not worth the complexity. Reopen if the log is ever expected to be much larger.

### New from pass two
- [x] **A7: Identify cannot use the Run's TID after a Run (found while checking A4).** `hasIds` and the character come from the live Run state (`run.id`), but the tabs are locked from Start (and while armed), and the Done card's "Back to the Plan" resets the Run, which clears the ids. So the Identify play-time column can only ever say "needs the TID" in the real app. Likewise the Calculator's "Load from Run" has nothing to load afterwards. Decide the fix with the owner. Options: (a) remember the last Run's character, TID, SID and idFrame when it arms, next to `lastAim`, and let Identify and the Calculator fall back to it; (b) let "Back to the Plan" keep the ids until the next Start. (a) is the smaller change and keeps Start over meaning a clean slate. **Result (option a, chosen by the owner):** new `useLastIds` (`src/ui/use-last-ids.ts`, saved under `lastIds`, parsed by `parseLastIds`) keeps the TID, SID and frame of the newest Run that read them. `app.tsx` uses the live Run's ids when it has them and the last Run's otherwise, for Identify (play times, character) and the Calculator (Load from Run, with the frame). Start over still clears the live Run. The Identify note now names the ids it used ("TID 17070 SID 2128"). 6 new tests in `test/last-ids.test.tsx` (9 mutations caught), 501 tests in all. Real browser from `file://`: after Start over, Identify listed play times for TID 17070, and the option-change scan ran in the worker in 0.4s with a visible percentage while the page kept ticking (20 timer ticks in 0.4s).

### Styling
- [x] **A6: Re-assess and redo the CSS vertical rhythm.** Spacing was patched one screen at a time during the Identify, Settings, Run, Arm and Nudge passes, and rules now overlap (appended blocks at the end of `src/styles.css`, `.small`, `.card > p`, `.check`, `.btn` margins, inline `style={{ marginTop }}` in components, per-component margin overrides). Plan:
  - List every vertical gap in use, then choose one scale (for example 4, 8, 12, 16, 24 px) and name it with CSS variables.
  - Replace per-element margins with one rule set: a stack (`gap`) inside cards, forms and rows, and a single margin rule between a note and what follows.
  - Remove the inline `marginTop` and `marginBottom` styles in the `.tsx` files and the stacked override blocks, folding them into the base rules.
  - Check every tab in light and dark: Run (all five steps and the armed view), Calculator, Identify, Log, Timers, Settings.
  - No logic changes. Tests stay green and a screenshot pass confirms the result.
  - **Result:** `src/styles.css` rewritten around a spacing scale (`--s1` to `--s5`, 4/8/12/16/24 px) and `--control-h` 36 px. One "flow" rule spaces siblings inside `.body`, cards, steps, the keypad and the armed view, with a few tight pairs (heading to content, note after a control). Components no longer set vertical margins, the inline `marginTop`/`marginBottom` styles and dead classes are gone from the `.tsx` files, and `.stack` roots were added where a panel had no container. The Calculator's Seen Pokemon checkboxes now use the 3-column grid. Checked in a real browser from `file://` in dark (Run plan, target, arm, armed with Nudge, Calculator, Identify, Timers, Settings) and light (Log). 501 tests, typecheck, lint and build all pass, 161 KB. Not screenshotted: the Run Done card and the light theme on every tab. Known small gap: in Settings > Planning the stepper labels sit about 5 px lower than the plain input labels.

### From the third hardware attempt (TID 32590, typed name, hit 7338 at 08m04s02F against an aim of 7236 at 08m03s00F)
- [x] **B1: "supported" only when luck is under 5%.** A near candidate in a window that holds one by luck (68 candidates, window 1000 is 100%) no longer gets the badge. It is still listed, with a note. **Result:** `nearTarget` requires `luck < SUPPORT_LUCK` (0.05), the UI says "Too many candidates for this window to count as support", SPEC 5.10 updated. Tests in `identify-search` and `identify-ui`.
- [x] **B2: Identify play times nearest the aimed time.** The list showed the first three minutes of the hour, not the minute aimed at. **Result:** `playTimesSteps/playTimesFor` take `near` (the last armed target's frames, only when the aimed seed is that target's), order by fewest changes then distance, and cap after that. Each time shows `(+62)` from the aim. A typed seed keeps the plain order.
- [x] **B3: Calculator "Load from Run" brings the aimed options, encounters and play time.** **Result:** `app.tsx` builds one `aimedCharacter` (Run character plus the last armed target's options and encounters) for Identify and the Calculator, and the link carries `aimFrames`, which sets the minutes, seconds and frames.
- [x] **B4: Pick the candidate to log, and show how many frames off it was (fourth attempt, preset name SEAN).** The highlight is only "within the window", and Add to log kept just the counts and the nearest seed by distance, which could be a Salac row for a Ganlon Jirachi. **Result:** rows are clickable (aria-selected, Enter), the pick is stored in the log as `picked {seed, frames, shift, changes}` (optional, old entries still load), the Identified column shows `picked 7338, +62 frames` and the changes, and the option changes are named in the play time cells instead of "1 changes". Tests in `attemptlog`, `identify-ui` and `log-ui` (530 in all).
- [x] **B5: A sensible end to a Run.** After the timer ended the tabs stayed locked, the bar still said ARMED with an Abort, and the only exit was "Back to the Plan". **Result:** `RunState.finished` (action `finish`, sent by the armed view when the timer runs out) replaces the armed view's private `done` flag. `tabsLocked(run)` is true from Start until the Run is finished, so the other tabs open on Done. The pill reads DONE, Abort is hidden, `seen`/`markDone`/`abort` are ignored once finished, and the exit is "New attempt" (asks first when the attempt is not in the log). Tests in `run-state` and `log-ui` (538 in all). Not run in a real browser: it needs a real 8 minute timer.
- [x] **B6: The log lost an entry when two tabs were open (attempt 5, 11:29 PM).** Each tab wrote its whole in-memory list, so the tab that wrote last erased entries the other had added. Reproduced with two hook instances on one store. **Result:** `useAttemptLog` re-reads storage before a write and keeps entries it never saw (own deletes and discarded unreadable entries stay gone), and listens to the `storage` event to take over another tab's change without writing. 7 tests in `test/log-tabs.test.tsx` (545 in all). Real browser from `file://` with two pages: the second page showed the first page's entry before adding its own, both ended in storage, and the first page then showed both. Other sections (settings, Calculator, Identify) still use last writer wins, which loses nothing that matters, and are noted in SPEC 5.12.
- [x] **B7: Add to log fills in the result and notes, and the Identified column shows a candidate.** **Result:** `loggedResult` and `observationNote` (core/identify) work out the result (Not shiny, Shiny, or pending when unsure) and a note line, `attachIdentification` fills only a pending result and empty notes, `Identification.nearest` keeps the nearest candidate's play time, offset and berry (like `picked`, which also gained `berry`), and the Log cell shows `picked/nearest SEED · time (+N frames)` with berry, distance, candidate count, option changes and a `hit` tag. Old entries show the counts as before. 556 tests in all.
- [x] **B8: Near the aim by time, not by seed steps (log said "216 away" for 20 frames early).** **Result:** `nearTargetByTime` (core/identify) measures each candidate by its best play time minus the aimed time, `nearTarget` (seed steps) is the fallback for a typed seed or no TID, and both say their `unit`. Identify shows "within N frames of the aimed time (08m 02s 03F): ECE1 (+4)", relabels the window "Near window (frames)" or "(seed steps)", says "Checking play times" and holds Add to log while they come in, and records `nearestDistance` in frames with `nearestUnit: 'frames'` (older entries are seed steps). The Log drops the seed distance when a time offset is shown. 565 tests in all. Not run in a real browser.

### From the eighth attempt (owner notes, 21 Dec 2026). Not started, grouped into two slices
- [x] **C1: Nature column for the shiny seeds.** **Result:** a Natures column (with a tooltip) sits next to Shiny seeds in the target list and in the alternatives table, built from `spreadOf(seed).nature` in the seeds' order. New test in `run-target` that checks every row of both tables against `spreadOf`, and the column indexes in that file moved by one. 568 tests, typecheck and build pass. Not checked in a real browser. Original request: Add a Nature column to the Paths and Alternative paths tables, one nature per shiny seed (the nature comes from the seed through the Jirachi generator). Test the nine seeds' natures against `core/jirachi.ts`.
- [x] **C2: Display polish.** **Result:** `observationNote` takes `identified` and leaves the berry out when a candidate is picked or nearest. `.btn` and `.key` have a pressed style (`:active`, not when disabled). The Log keeps play times, the Frame / Offset pair, the starter, the clock, the shift and each detail in `.nw` (no-wrap) spans, so cells wrap between them. Number-and-unit spacing removed for s, ms, min and Hz in the UI text, comments, tests and docs (the golden data is untouched). New tests in `identify-search`, `identify-ui` and `log-ui`, 567 in all. Not checked in a real browser: the wrapping at a narrow width and the pressed look.
  - Drop the berry from the auto-written note when the log row already has an identified candidate (the Identified column shows the berry).
  - Give buttons a pressed style (`:active`).
  - Stop ugly wrapping in the Log at small widths: keep play times, Frame / Offset pairs, `XX:01-59` and `(+9 frames)` unbroken, and let the cells wrap between tokens instead.
  - Remove the space between a number and its unit (8s, 150ms) in the UI, tests and docs. Words such as "frames" keep their space.
- [x] **C3: About tab.** **Result:** new `src/ui/about.tsx` and an About tab, last in the bar. It has Dead battery and Names cards with a short starting text that only repeats what the SPEC and the device checklist record (the owner is to rewrite it in that file), then the nine shiny seeds table, which moved here from the Calculator. 3 tests in `test/about.test.tsx`, and the Calculator test now checks the table is gone. Original request: A new tab the owner writes in: dead battery context, why not to pick a preset name, why the shiny seeds live in the Calculator tab. Tab order is an open question.
- [ ] **C4: Audio cue (version 2). Done (slices 1 and 2).** Decided by the owner on 21 Dec 2026, written up in SPEC 5.7: Visual, Audio or Both (replaces "Never flash", tooltip on the Both and Bluetooth risks), the four FlowTimer beeps embedded byte for byte (`ping1` default), the final cue at a higher pitch, volume 0 to 100 with a test button, all cues scheduled at Start on the audio clock, a separate audio latency, the browser's reported output delay shown as a hint only, a notice if autoplay is blocked, a separate Practice bias for each mode, and the mode and audio latency added to the log's cue snapshot (old entries still import). Controls in Settings under Cues, mirrored on the Cue test card. Built and tested. Still open (kept unticked on purpose): a Cue test and Practice check on the real output before it is trusted.
  - **Slice 1 result (engine and mode):** `cues/audio.ts` (pure `audioPlan`, `startAudioCues`, decode once per context, `playPreview`, `FINAL_RATE` 1.5), `cues/beeps.ts` (the four WAVs byte for byte), `CueSettings` gains `mode`, `sound`, `volume` and `audioLatencyMs` (older saved settings still load), `soundEnabled`, `flashEnabled` is false in Audio mode, `ui/audio-controls.tsx` (Cue type, tooltip, sound, volume, audio delay, play buttons) in Settings under Cues and on the Cue test card. `CueRunner` schedules every cue at once and shows a notice when the browser blocks sound. In Audio mode the flash controls are hidden. The "Never flash" checkbox stays (it still gives a sweep bar only run in Visual and Both), which differs from the SPEC wording that it is replaced. 615 tests, typecheck and build pass. Checked in real Chrome (Audio mode, Cue test): five sounds scheduled 500ms apart, the last at rate 1.5, no blocked notice. Not heard by a person, and not measured against a real output.
  - **Slice 2 result (bias per mode, log, hint):** `useSettings(store, mode)` keeps `biasByMode` (`{ visual, audio, both }`, saved in its own section) and `plan.biasFrames` and `setPlan({ biasFrames })` are those of the current cue type, so the Offset, Frame box, Calculator, Run and log constants all follow the current type with no other change. An older save with one bias becomes the Visual bias (it was learned with the flash) and Audio and Both start at 0 (`parseBiasByMode`). Reset to defaults clears all three. Settings and Practice name the cue type the bias belongs to. The log's cue snapshot gains `mode` and `audioLatencyMs` (optional on import, validated when present), and the browser's reported output delay shows after Play sound as a hint only (`outputDelayMs`). Practice and the Run needed no change for the audio delay: the runner already plays the sound that much earlier, so the press is compared with the nominal cue time as before. 623 tests, typecheck and build pass, lint shows only the two older errors. Not heard by a person, and not measured against a real output.
- [x] **C5: Tab order.** **Result:** Run, Identify, Log, Calculator, Timers, Settings, About (Run still opens first). The tab test checks the order. 570 tests, typecheck and build pass. Not checked in a real browser. Original request: Change to Run, Identify, Log, Calculator, Timers, Settings, with About (C3) last. Run stays first and the default. Update the tab tests.
- [x] **C6: Collapse Frame and Offset in the Arm step.** **Result:** `run-arm.tsx` puts them in a `<details data-testid="arm-details">` (summary "Details", closed by default) under the target and lead time line. The numbers, labels and the Arm button are otherwise unchanged. New test in `run-target`, 569 tests in all, typecheck passes. Not checked in a real browser. Original request: The app computes the stopwatch time itself, so these two numbers are only for checking against the Windows tool. Fold them into a collapsed "Details" disclosure. The log keeps recording them.
- [x] **C7: Remove the pre-arm "Adjust frame".** **Result:** the Arm step no longer has the -/+/Reset row, `RunState.adjust`, the `adjust` and `resetAdjust` actions and `MAX_ADJUST` are gone, and arming starts the engine at `adjusted: 0`. The check showed the logged aim (`run.target + engine.adjusted`) did include the pre-arm shift, so a nudged Run would have logged a time other than the seed's, which is no longer possible. The armed view's -1/+1/Undo and the Nudge are unchanged. 567 tests. Not checked in a real browser. Original request: It is a per-attempt version of Bias. Remove the pre-arm control and `s.adjust` with its `adjust` and `resetAdjust` actions, and check first whether the logged aim uses the adjusted time (it would skew the "+N frames" distances). Keep the armed view's -1/+1/Undo buttons unless the owner says otherwise.
- [x] **C8: Shrink the luck line in Identify to a tooltip.** **Result:** the sentence is now an "i" tooltip after the status (`data-testid="luck"`) that gives the percentage, the candidates × window / 65,536 working and the 5% support limit. `SUPPORT_LUCK` and the supported rule are unchanged, and "Too many candidates for this window to count as support" stays in the sentence. Tests read the tooltip label (and check the sentence has no percentage). 567 tests. Not checked in a real browser. The Identify window of 1000 is left as set. Original request: Keep the rule (supported needs luck under 5%, B1) and the `SUPPORT_LUCK` check, and show the percentage in a tooltip or a small line instead of a sentence. Related, not changed: the owner's Identify window is 1000, which is about 16 seconds now that the unit is frames, so "supported" can never appear. Ask the owner whether to lower it.

### Log layout (owner request, 21 Dec 2026)
- [x] **C21: One fact per line in the Log.** **Result:** `ui/log.tsx` shows the date and time, the starter and clock, the target play time and `Seed XXXX`, and `Frame N` and `Offset N` on their own lines. The Frame / Offset column is now Timing. The Identified cell reads `picked 3546 · 08m 42s 53F`, then `(+9 frames, late)` (or `early`, or just `(0 frames)`), then the muted line. The bullet between edit and delete is gone. `observationNote` now writes `Lv 5, berry, nature` and the stats on a second line (`.notes` keeps the break). Older entries keep their old notes. Tests updated, one added for the per-line layout. 601 tests, typecheck and build pass. Not run in a real browser.

- [x] **C22: Hidden tab warning (SPEC 9, T22 criterion 23).** **Result:** `CueRunner` (`cues/render.tsx`) listens for `visibilitychange` during a run and shows a notice (`data-testid="tab-hidden"`) when the tab was hidden during the run or at its start. It stays after the run ends and clears when the next run starts, so it can be read after switching back. With sound the notice says the sound was scheduled ahead. Covers the Run, Practice, Cue test and Fixed timer. 5 new tests (jsdom). 628 tests, typecheck, lint and build pass. Not seen in a real browser.

### Code review of 0778e62..HEAD (21 Dec 2026). Verdict: request changes for C9 to C12
Reviewed by an independent code-review pass over `src` and `test` (570 tests and typecheck were green). I checked C9, C10, C11 and C14 to C16 against the code myself. C12 was measured by the reviewer and I have not re-run it. Fixes follow the usual rule: failing test first.

**Slices (one commit each), in this order:** **S1 (done)** = C9, C10, C11, C14 (Identify writes the right thing to the log). **S2 (done)** = C12 (bounded scan memory). **S3 (done)** = C15, C16 (log and finished-Run hardening). **S4 (done)** = C13, C17, C18, C20 (cleanup and documentation). **S5 (done)** = C19 (optional refactor, last, no behaviour change). S4's test tightening (C20) comes after S1 so the same tests are not changed twice, and S5 comes after S1 so the two do not conflict in `identify.tsx`.

**Required**
- [x] **C9: A standalone log entry loses the TID, SID and Frame after a Run reset.** (slice S1) `app.tsx` builds the Identify character from `ids = run.id ?? lastIds`, but `standaloneAttempt` (`src/state/log.ts:67`) reads only `run.id`. After New attempt, Identify shows play times for the remembered TID, and Add to log saves an entry with TID/SID 0 and `idFrame: null` (the Log's Frame / Offset shows "-"), while `picked.frames` came from the other character. Fix: pass the effective ids into `standaloneAttempt` (character tid/sid and `idFrame`). Test with `initialRun()` plus remembered ids. `test/log-state.test.ts` "valid even without a TID" must keep passing for the no-ids case.
- [x] **C10: A typed seed equal to the last aimed seed is logged inconsistently.** (slice S1) In `identify.tsx`, `aimFrames` is set whenever the aim equals the last aimed seed, even when it was typed, but `onAddLog` gets `aimFromRun ? lastAim : null`. The shifts are measured against the Run's time while the entry is made with no aim, so it is a new entry with `aim: null` and a "+N frames" shift. Fix: pass `props.lastAim` whenever `aimFrames !== null`. Test: type the last aimed seed, Add to log, expect the same entry as leaving the box empty.
- [x] **C11: Add to log can run on stale data.** (slice S1) (a) During the typing pause (`holding` with no `found`), `all` and `listed` are the previous list while `entered[0]` is the new input, so a click logs the new level and stats with the old candidates, `supported` and pick. (b) `checking` only covers the by-time case, so with a typed aim and a TID the button works while the play-time scan is still running and the entry gets `picked.frames: null`. Fix: disable Add to log while `holding && found.length === 0` and while the scan is running whenever there are ids. Tests for both.
- [x] **C12: The play-time scan with option changes can use gigabytes.** (slice S2) `playTimesSteps` (`src/core/identify.ts` about 141 to 171) keeps every hit and applies `limitPerSeed` and the sort only after the whole scan. Measured by the reviewer: 3000 candidates, option changes on, took 3.9s and about 1.4 GB, returning 42k rows. A worker that runs out of memory shows only "failed". Fix: keep a bounded best list per seed while scanning (ordered by changes, then distance from `near`, then frames). Keep the existing ordering tests and add one with many candidates that checks the output is unchanged and the kept count stays at the cap.

**Consider**
- [x] **C13: Keep the near-check rule, and document it (slice S4, documentation only).** Decision: do not change it. The check uses each candidate's play time with the fewest option changes (then nearest the aim). A followed plan needs 0 changes, so a near time that needs a change means the run deviated, and counting it would break the luck figure, which assumes about one play time per candidate (with option changes on almost any candidate has a time near the aim). Attempt 4 (73B6 at +68 with one change, Salac) is the example. Work: say in the Identify note and in SPEC 5.10 which time the check uses and why, and optionally add an information-only line such as "also within N frames with 1 option change: 73B6" that never counts as support. The reviewer's second point (luck counts candidates with no play time) is dropped: the chance a random candidate lands in the window is about (2w+1)/65,536 whether or not it has a time.
- [x] **C14: `lastAim` goes stale when a Run is armed at a target with no nudge.** (slice S1) `useLastAim` only calls `setAim` when `bestNudgeAt` returns a nudge, so Identify keeps saying "Using XXXX, the last armed target" for a seed from an earlier Run, while `attemptFromRun` records `aim: null`. Fix: clear `lastAim` (and its saved section) when an armed Run has no nudge. Test in `use-last-aim` or `identify-ui`.
- [x] **C15: Multi-tab log handler details (`src/ui/use-log.ts`).** (slice S3) The `storage` event fires for any section of the one stored blob (Identify writes on every keystroke), so another tab replaces its in-memory log each time. If this tab's own save failed (`saveProblem` set), the next foreign event silently drops its unsaved entries. Fix: skip the replace while `saveProblem !== null`, or compare the stored log section with the last one seen first. Also note the `fromStorage` flag skips one write, so an edit batched into the same render is not saved until the next change (comment it, or use a counter). Add tests for delete then foreign write, and for a failed write then a storage event.
- [x] **C16: Small guards in the Run and the log (slice S3, both halves).** (a) `armedAdjust`, `reaim` and `undo` in `src/state/run.ts` do not check `finished` (the UI hides the buttons but the reducer allows them), so add `|| s.finished` like `abort`, `seen` and `markDone`, with a test. (b) `attachIdentification` (`src/state/log.ts`) attaches to the newest attempt with the same aim and no identification, with no recency limit. Decision: attach only when that attempt is at most 24 hours old (a named constant), otherwise make a new standalone entry (the safe fallback, which the owner can delete, and the Identify message already says which happened). One test for each side of the limit.

**Nit and cleanup**
- [x] **C17: Dead code and stale text.** (slice S4) Remove or use `SearchOptions.berry` in `findCandidates` (Identify filters by berry itself). `playTimesFor` is only called by tests, and `planTargets`, `findPath` and `scoreCombo` appear to be test-only oracles, so decide whether to keep them as oracle code (say so in a comment) or delete them with their tests. Drop `export` from eight values used only in their own file: `LOG_VERSION`, `DEFAULT_MAX_ID_FRAME`, `clampPeriod`, `useFieldError`, `parseWhole`, `TRIAL_MS`, `hideTip`, `showTip`. Fix the stale comment at the top of `src/core/attemptlog.ts` ("and the model status derived from it", the status UI was removed). Make `Identification.nearestUnit` a plain two-value field or document it. SPEC line 215 says `+`/`-` "shift by one frame", which is now only the armed view, so reword it.
- [x] **C18: Identify candidate rows have `aria-selected` with no role.** (slice S4) `tr` with `tabIndex` and a click handler in `identify.tsx` (about line 277), but `aria-selected` is not valid on a plain row. Use `pickable()` from `controls.tsx` the way `run-target` does, or add `role="row"` plus the right attribute, and test the role.
- [x] **C19: `Identify()` is about 230 lines in a 307 line file.** (slice S5) Not urgent. Move the scan and near logic into `useTimes` and `useNear` hooks and the log-building into a helper, with no behaviour change.
- [x] **C20: Tighten weak assertions.** (slice S4) About 18 `toBeTruthy` or `toBeDefined` checks in `test/log-ui.test.tsx` and `test/identify-ui.test.tsx` could be exact. The missing-case tests for C9, C10, C11 and C14 come with those items.

**S1 result (C9, C10, C11, C14).** `standaloneAttempt` takes the effective ids and `app.tsx` passes `run.id ?? lastIds` (C9). Identify passes `props.lastAim` to `onAddLog` whenever the near check used its time, `aimFrames !== null`, so a typed seed equal to the last armed one gives the same entry as an empty box (C10). Add to log is disabled with a reason while the list is catching up with typing and while the play times are still coming in whenever there are ids (C11). `useLastAim` clears the aim, and its saved copy, when an armed Run has no nudge, and writes nothing on load until a Run has been armed (C14). New: `test/last-aim.test.tsx` (3), plus tests in `log-state` (1), `log-ui` (1, through the real Run, New attempt and Identify), `identify-ui` (5). 580 tests, typecheck and build pass, lint shows only the two older errors. Not run in a real browser.

**S2 result (C12).** `playTimesSteps` now keeps a bounded, sorted list per seed (new `insertBest`, a binary insert that drops anything no better than the worst once `limitPerSeed` is reached, with ties going to the earlier hit) instead of collecting every hit and sorting at the end. The output is identical. Tests: the capped scan equals sort-everything-then-cut for 300 seeds with option variants and `near`, and `insertBest` is checked against a sort-and-slice reference (never past the limit, ties, limit of one). Measured on this machine after the change, with the reviewer's scenario (3000 candidates, option changes on, limit 50, near an aim): 36,048 rows in 0.6s and about 150 MB RSS. The reviewer measured 3.9s and about 1.4 GB before the change, and I did not re-run the old code. 583 tests, typecheck and build pass. Not run in a real browser.

**S3 result (C15, C16).** `use-log.ts`: the `storage` handler compares the stored log section with the one this tab last saw (`seenRaw`, updated on its own writes too) and ignores events that did not change it, so Identify typing in another tab no longer replaces this tab's list. When this tab holds entries it could not save, a real change is merged in (nothing unsaved is lost) and the write is retried. The skip-the-next-write flag is now a token of the exact lists taken from storage, so an edit batched into the same moment is written. `state/run.ts`: `armedAdjust`, `reaim` and `undo` return the state unchanged once finished. `state/log.ts`: `attachIdentification` only attaches to an attempt at most `ATTACH_WINDOW_MS` (24 hours) older than the new entry, else it makes a new entry; an unreadable time never attaches, a future one counts as recent. Tests: 4 in `log-tabs`, 1 in `run-state`, 1 in `log-state` (the existing attach tests use a recent time now). 589 tests, typecheck and build pass, lint shows only the two older errors. Not run in a real browser (two tabs with a full store were only simulated).

**S4 result (C13, C17, C18, C20).**
- **C13:** the Identify note now says the near check uses the time with the fewest option changes, "because a plan that was followed needs none" (shown only when the check is by time), and SPEC 5.10 gives the rule and why (it would also break the luck figure). No behaviour change.
- **C17:** removed the unused `SearchOptions.berry` from `findCandidates` (its one test now filters the 54 candidates into 31 Salac and 23 Ganlon). `playTimesFor`, `planTargets` and `findPath` are kept and now say in a comment that the app uses the worker and step forms and these are the whole-run forms the tests use (the app never calls them, but they are the references for the worker and chunked runners, so removing them would remove real coverage). Dropped `export` from `LOG_VERSION`, `DEFAULT_MAX_ID_FRAME`, `clampPeriod`, `useFieldError`, `parseWhole`, `TRIAL_MS`, `hideTip`, `showTip`. Fixed the stale header comment in `attemptlog.ts` and documented `nearestUnit` (present as "frames", absent on older entries, whose distance is in seed steps). SPEC's `+`/`-` sentence now says it is the armed view's buttons.
- **C18:** checked and closed with no code change. WAI-ARIA 1.2 lists `aria-selected` as a supported state of the `row` role, and a `tr` has the `row` role already, so the attribute is valid on these rows. The review's premise that `pickable()` should set a role was also off: `run-target`, `target-finder` and `lookup-panel` use the same pattern. A real grid (`role="grid"`) would add keyboard expectations the rows do not meet, so I left it. I did not run an accessibility checker, so this rests on the spec.
- **C20:** tightened the weak checks in `log-ui` and `identify-ui` (empty state text, Done card text, the New attempt and Add to log buttons' enabled state, the exact confirmation and status messages, the near window's default value, the "none" and "needs TID" notes, the Plan step being active). Removed one check that could never fail (`expect(STORAGE_KEY).toBeTruthy()`). The missing-case tests for C9, C10, C11 and C14 came with S1.
590 tests, typecheck and build pass, lint shows only the two older errors. Not run in a real browser.

**S5 result (C19).** `Identify()` went from about 230 lines to about 150, and `identify.tsx` from 307 to 229 lines. Moved, with no behaviour change: the candidate search and its typing pause into `useCandidates`, the play time scan into `usePlayTimes`, and the near check into `useNear` (all in the new `src/ui/use-identify.ts`), and the building of the log entry (`candidateFor`, `buildLogEntry`) into the pure `src/state/identify-log.ts`. The code was moved as it was, so the existing 590 tests are the guard and all pass unchanged. Added `test/identify-log.test.ts` (7) for the pure part, which had only been covered through the UI. 597 tests, typecheck and build pass, lint shows only the two older errors. Not run in a real browser.
- [x] **C23: Identify near window capped at 100.** **Result:** the Near window field and the saved state accept 0 to 100 (was 0 to 1000). The default stays 20. At 1000 frames (about 16s) the window held so many seeds that "supported" could never appear. A saved larger value is clamped to 100 on load (`MAX_WINDOW` in `state/identify.ts`). SPEC 5.10 states the limit. 1 new test, one UI test now uses 100 for the "likely by luck" case (54 candidates, 16.6%). 629 tests, typecheck and lint pass. Not seen in a browser.
- [x] **C24: About page, Sources card.** **Result:** the owner replaced my longer "Sources and credits" card with a short "Sources" list after the seed table: rschecksum (ginzaru), RNG Reporter ("many names"), FlowTimer (Gunnermaniac), two YouTube guides (Professor Rex, Papa Jefe) and the dissembled binary post (DRayX17), each a link. The Jirachi scripts and `Jirachi_Spreads.txt` came in the zip linked from the Papa Jefe guide, so that link is their credit (author unconfirmed). Checked in the files: the rschecksum readme says "Copyright (C) ginzaru 2014"; "Pandora's Box" is a tool inside RNG Reporter (GitHub `Admiral-Fish/RNGReporter`, GPL-2.0, archived 2019, credits mingot, Slashmolder and OmegaDonut); its own credits thank TCCPhreak, LightningFusion and mingot. `test/about.test.tsx` now checks the six entries, their links and the position. **Later (21 Dec 2026, owner edit):** FlowTimer is credited to stringflow, the post is titled "Dissembled Bonus Disc binary post", and the test follows. The owner's text was not touched.
- [ ] **C25: Licensing (owner decisions, nothing changed in the app yet).** The app has no `LICENSE` and no `license` field. Findings: (1) the dead battery lookup follows a port of RNG Reporter code (GPL-2.0), so a public copy would likely need GPL-2.0-or-later and its source published; (2) the four beeps are FlowTimer's sound files copied byte for byte, and the FlowTimer-Java repo declares no license and credits nothing for the sounds; (3) the credit link for FlowTimer points to stringflow's FlowTimer-Java ("an EonTimer clone"), which may not be the program the beeps came from (credited as Gunnermaniac's); (4) Preact is MIT and its notice is not in the built page; (5) add an unofficial, not affiliated with Nintendo, Game Freak or The Pokemon Company line; (6) rschecksum has no license grant and nothing of it is copied. Decide: license the app (GPL or a rewrite), replace or clear the beeps (re-measure Audio bias after any swap), add the Preact and unofficial lines, publish source. Not urgent while the page stays private.
  - **Decided (owner, 21 Dec 2026): GPL-2.0-or-later, keep the FlowTimer beeps, no generated beeps.** Done: `LICENSE` (official GPL-2.0 text), `NOTICE` (sources, Preact MIT text, the unofficial line, and the beeps stated as not covered by the GPL grant, no license found, included without explicit permission), `"license": "GPL-2.0-or-later"` in `package.json`, a License section in the README. **Done after that:** the owner's name is on the `NOTICE` copyright line, the repo is `github.com/cgbuen/shiny-jirachi-assistant`, and a License card at the end of the About page states GPL-2.0-or-later, links the source, names Preact (MIT), notes the beeps are not covered, and carries the unofficial line (README and `NOTICE` link the repo too; test added). **Still to do:** push the code to the repo (owner), and optionally ask the FlowTimer author about the beeps. **Update 21 Dec 2026:** the code is pushed to GitHub and deployed on Vercel, so the beeps question is no longer only a private-page concern. Still open: ask the FlowTimer author. **Update 22 Dec 2026 (artwork):** the owner drew the logo, About picture and icons and chose CC BY-NC-ND 4.0 for them, separate from the GPL code and for the drawings only (not the Pokemon character). Done: an Artwork entry in `NOTICE`, a sentence in the About License card (with a test) and one in the README License section.

### Deployment (owner request, 21 Dec 2026)
The app is deployed on Vercel (SPEC 5.13; Cloudflare was tried first and dropped, see there). The deployed site is the main target and the single file is an optional offline copy.
- [x] **D0: Split the build.** `npm run build` makes the normal site in `dist/`; `npm run build:offline` makes `dist-offline/index.html` (git-ignored). Favicon links added from `public/icons/`. README, SPEC and plan updated. Typecheck, lint and 629 tests pass. Both builds ran; neither was opened in a browser.
- [x] **D1: Cache control headers.** **Result (21 Dec 2026):** a check of the live site showed Vercel sends `Cache-Control: public, max-age=0, must-revalidate` for the hashed `/assets/*` files, so every visit revalidated them. New `vercel.json` sets `/assets/(.*)` to `public, max-age=604800, immutable` (one week; a year would also be safe). Safe because Vite puts a content hash in each asset name, so a change makes a new URL. `/icons/(.*)` gets `public, max-age=86400` (one day, no `immutable`, since the icon names are not hashed). `index.html` keeps Vercel's default (revalidate). Not yet checked on the live site: after the deploy, `curl -I https://sja.cgbuen.io/assets/<file>` should show the new header.
- [x] **D2: Service worker (offline use of the deployed site).** **Result (21 Dec 2026):** `tools/sw-template.js` is the worker. `tools/sw-plugin.mjs` (a Vite plugin, build only, default mode only) writes `dist/sw.js` after a build with the list of built files and a version taken from their contents. `src/register-sw.ts` registers it after load, only in a production build, never in the offline build, and only on https or localhost (so never on `file://`). Hand-written, so no new dependency. Pages are network first with the cached page as the offline fallback, files are cache first, error responses are never cached, and the worker ignores non-GET, other origins and `/sw.js`. It installs in the background and waits for the old worker's tabs to close: no `skipWaiting` and no `clients.claim`, so a running page is never swapped (a test checks the source). `vercel.json` serves `/sw.js` with `no-cache`. 17 new tests in `test/sw.test.ts` (a fake cache and network around the real worker source). Real Chrome with `vite preview` on localhost: the worker registered and cached all 8 files, the next load was controlled, and with the server stopped a reload still opened the full app. Cue test with the worker active: error -6.8 to -7.8ms, inside the half-frame limit (8.3ms). The same test without the worker gave -0.5, +6.4, +4.2 and +1.6ms on separate runs, so the error is a per-run phase effect, not the worker. **Known limits:** the first visit is not offline-capable until the page is loaded a second time; a very slow (not dead) connection waits for the network before falling back to the cache, since there is no timeout; the Practice mode was not re-run with the worker; and the live site and a real update (new deploy with an old tab open) are not checked yet.
- [x] **D3: Social share preview.** **Result (21 Dec 2026):** `index.html` has a meta description, Open Graph tags (`og:type`, `og:site_name`, `og:title`, `og:description`, `og:url`, `og:image` with its size) and `twitter:card` set to `summary`. URLs use `https://sja.cgbuen.io/`, and the image is `icons/icon-634.png` (square, so a small card). The tags are plain text and make no requests, so the offline build keeps them. Not yet tested on a live site: after deploy, paste the link into Discord or Slack and an Open Graph checker (caches can hold an old preview, so use a fresh URL query such as `?v=2` to test). A large preview would need a new 1200 x 630 image and `twitter:card` set to `summary_large_image`.
- [ ] **D4: Check the deployed site in a real browser.** Favicon and apple-touch-icon show, no console messages, network panel shows the expected files, the Run, Cue test and Log work, and a Lighthouse run. Also open `dist-offline/index.html` from `file://` once more.
- [x] **D5: Housekeeping (changed 21 Dec 2026).** Cloudflare dropped and `wrangler` uninstalled. Nothing else to do for the move. Custom domain is a Vercel domain plus a CNAME in Route 53 (owner, in parallel).

### Code review of 2385363..HEAD (21 Dec 2026). Verdict: approve, no blockers
Whole project since the C review, plus the service worker, `vercel.json` and share tags. 648 tests, typecheck, lint pass and `npm audit` shows 0 vulnerabilities. Read in full: the audio, cue, state, log, Identify (`identify.tsx`, `use-identify.ts`, `identify-log.ts`), `tip.tsx`, `controls.tsx` and service worker files. Seen as diffs only: `settings.tsx`, `cue-test.tsx`, `practice.tsx`, `log.tsx`, `core/identify.ts`. Findings below; nothing needs to block the push.


**Slices (one commit each, so 3 commits at most for the R items)**
- **S6: Audio and settings robustness (code, with tests).** R1 and R2. Both are behaviour or state in the audio and settings code. Touches `audio-controls.tsx`, `use-settings.ts` and their tests.
- **S7: Identify and controls tidy-up (code, no behaviour change).** R3, R4 and R5. Touches `identify.tsx` and `controls.tsx` only, and the existing tests must pass unchanged. R5 is optional and can be dropped if it is not worth the churn.
- **S8: Live checks and notes (docs only).** R6 to R11. The owner pushes first (R6), then the checks run against the deployed site and the results go into D1 to D4 and `tasks/todo.md` in one docs commit.
- **No commit:** R12, R13 and R14 are hardware, an email and owner review. Their results go into S8's docs commit if they happen in time, otherwise a later one.

**Consider**
- [x] **R1: `AudioControls.play()` has no error handling.** (S6) (`src/ui/audio-controls.tsx`) `playPreview` can reject when the beep cannot be decoded, which gives an unhandled rejection and silence. Catch it and show the same notice the Run uses for blocked audio. Add a test with a failing decode. **Result (S6):** `AudioControls.play()` now catches a rejected `playPreview` and shows "The browser could not play this sound." (a refusal still says to click the page and try again). New `test/audio-controls.test.tsx` uses a fake AudioContext: a failing decode shows the message and plays nothing, and a working one plays and shows the reported output delay.
- [x] **R2: Legacy bias state is dead but still saved.** (S6) (`src/ui/use-settings.ts`) `planState.biasFrames` is always overridden by `bias[mode]` yet still written under `constants`. Drop it once `parseBiasByMode` has migrated it, or add a one line comment saying it is legacy. **Result (S6):** `use-settings.ts` keeps the timing constants without the bias (`Constants`, `withoutBias`), so `constants` is no longer saved with a `biasFrames` and the per-type bias is the one source. The old single bias is still read once from the saved `constants` into the Visual bias (the existing migration test passes, and now also checks that `biasFrames` is not written back).
- [x] **R3: Identify rows repeat the `pickable` helper.** (S7) (`src/ui/identify.tsx`, candidate `<tr>`) It spells out `tabIndex`, `onClick` and the Enter or Space `onKeyDown` by hand, while `target-finder.tsx`, `run-target.tsx` and `lookup-panel.tsx` use `pickable(...)` from `controls.tsx`. Use `{...pickable(() => togglePick(c.seed))}` (the `aria-selected` stays). No behaviour change. **Result (S7):** the candidate rows now use `{...pickable(() => togglePick(c.seed))}` from `controls.tsx` (the `aria-selected` stays). Same behaviour, and the existing Identify tests pass unchanged.

**Nit**
- [x] **R4: Small tidy-ups in `identify.tsx`.** (S7) The `Card` inside the `entered.length === 0 ...` ternary is indented one level less than its `<div>`. `SECOND_LEVEL` sits between two functions and belongs with the other constants at the top. The `picked` reset (`useEffect` that clears it when its row leaves the list) could be derived instead, since `pickedSeed` already does half of that. **Result (S7):** the Candidates card is re-indented under its `<div>` and `SECOND_LEVEL` moved up with the other constants. **Not done on purpose:** the `picked` reset effect stays. Deriving it would change behaviour, because a picked row that left the list would come back picked when its candidate returned, and the note beside it says it should go.
- [x] **R5: `FieldGroup` makes a new context value on every render.** (S7) (`src/ui/controls.tsx`) Every field in the group re-renders with it. The cost is tiny with a handful of fields. Wrap `report` in `useCallback` and the value in `useMemo` only if a profile ever shows it. **Result (S7):** `FieldGroup` wraps `report` in `useCallback` and the context value in `useMemo`, so the fields in a group no longer redraw each time the group does. All tests pass unchanged.

**FYI (no action unless it bites)**
- A saved `biasByMode` with one mode missing gives 0 for that mode (no legacy fallback). Pinned by a test in `test/settings.test.ts` and the app always writes all three, so it is deliberate.
- The AudioContext is created after Start and relies on the click still counting as user activation. The blocked notice covers a refusal.
- `Tip` adds its document and window listeners once and never removes them. Fine for a single page app.

**Open checks and owner actions (compiled from this session)**
- [ ] **R6: Push to `main`.** (S8) (owner) Vercel then deploys the split build, `vercel.json` headers, share tags and the service worker. Until then the live site still serves the older build.
- [ ] **R7: Check the headers on the live site.** (S8) `curl -I https://sja.cgbuen.io/assets/<hashed file>` shows `public, max-age=604800, immutable`, `/icons/favicon.ico` shows `max-age=86400`, and `/sw.js` shows `no-cache` (D1, D2).
- [ ] **R8: Check the share preview.** (S8) Paste `https://sja.cgbuen.io/?v=2` into Discord or Slack and an Open Graph checker (D3). Optional: a 1200 x 630 image with `twitter:card` set to `summary_large_image`.
- [ ] **R9: Check the service worker on the live site.** (S8) Load twice, go offline and reload, then deploy a change with an old tab open and confirm the old tab is not swapped and the new version arrives after the tabs close (the one thing D2 could not test locally). Also run Practice once with the worker active.
- [ ] **R10: Finish D4.** (S8) Favicon and apple-touch-icon, console, network panel, Run, Cue test and Log on the deployed site, a Lighthouse run, and `dist-offline/index.html` from `file://`.
- [ ] **R11: Look at the Identify "Play time options" accordion (was "How the play times are worked out") in a browser.** (S8) Needs a Run with a TID. Covered by tests only so far.
- [ ] **R12: Audio on real hardware (C4).** (no commit) Cue test and Practice with Audio and Both on the real output, then measure the Audio bias. Re-measure after any change to the beeps.
- [ ] **R13: Ask the FlowTimer author about the beeps (C25).** (no commit) The beeps are included without explicit permission and the site is now public.
- [ ] **R14: Rest of the old open boxes (owner).** (no commit) The Run flow in a real browser (the first Phase 3 acceptance box), the device checklist on the capture setup, and the owner review boxes.

### Artwork (owner request, 21 Dec 2026)
- [ ] **A1: Replace the placeholder art.** Placeholders are in `src/assets/`: `logo-placeholder.svg` (square, shown at 28 px in the title bar, `alt=""` since the title is beside it) and `hero-placeholder.svg` (square, shown at 160 px, centred above the About cards, `alt=""`). Replace the files, or change the two imports in `src/app.tsx` and `src/ui/about.tsx`. They are imported, not put in `public/`, so Vite hashes them, the offline build inlines them and the service worker caches them with the rest. Give the logo at least 56 x 56 (2x) and the hero at least 320 x 320. If the art carries meaning (not just decoration), give it real alt text and add a test.
- [ ] **A2: Decide on more spots (suggestions, none built).** Best fit: a small picture in the Log empty state ("No attempts yet") and Identify before anything is entered (about 96 px, shown only while the space is empty, so it never takes room from data). Maybe: a larger celebratory picture on the Run "Done" card or next to the Shiny result tag. Also needed outside the app: the 1200 x 630 share image (D3). Avoid: the armed Run view, Cue test and Practice (the player's eyes are on timing there), tab icons and a picture on every card (clutter on a dense tool).

### Narrow-screen checks (owner report, 21 Dec 2026)
- [x] **L1: `.two.even` never collapsed to one column on narrow windows.** The 900 px rule `.two { grid-template-columns: 1fr }` has lower specificity than `.two.even`, so with `.even` the two 380 px columns stayed at any width and the Run plan step's room clock buttons ran past the card edge ("00:00" cut off). It already affected Identify, and spread to About, Calculator and Run when they went to `.even`. **Result:** the media query now names `.two, .two.even`. Measured in Chrome: at 800 px the grid is one 696 px column and nothing spills.
- [x] **L2: Phone widths (about 410 px and below) still cut off the Run plan step and Calculator.** Found with a 360 px emulated phone: the room clock buttons (`XX:00 (no change)`, `XX:01-59 (nudge)`, `00:00`, no wrapping) need 370 px, the single grid column cannot shrink below that (a `1fr` track has an automatic minimum), so the whole column, including the name keyboard and the encounter checkboxes (`.check-grid`), is 370 px wide in a 324 px panel and the card clips it. Identify, Log, Timers, Settings and About fit at 360 px. Not fixed. Likely fixes: let the buttons wrap (or scroll) on narrow screens, and give the grid column `minmax(0, 1fr)`. **Not checked yet:** states that need data (Run steps 2 to 5, Identify with a candidate list, Log with entries, a running Timer) at narrow widths. **Result (21 Dec 2026):** three small CSS changes at the end of `src/styles.css` and in the 900 px rule. (1) The stacked column is `minmax(0, 1fr)`, so it can be narrower than its widest control (this was the whole cause of the cut-off Run and Calculator). (2) At 520 px and below the name keys use 7 columns with taller keys (about 34 px) instead of 13 columns of 17 px. (3) At 520 px and below a segmented control wraps into separate buttons and `.check-grid` wraps. Checked in an emulated 360 px phone in Chrome: Run's plan step and the whole Calculator have no horizontal overflow, the page does not scroll sideways, and Identify, Log, Timers, Settings and About still fit. **Still not checked on a phone:** the states that need data (Run steps 2 to 5, Identify with candidates, Log with entries, a running timer), and real touch use of the keys.

### Bias help and Practice removal (owner request, 22 Dec 2026)
- [x] **B1: Tooltips for Bias** on the Settings Bias field and the Log Identified column (`src/ui/help-text.ts`), saying which way to change it.
- [x] **B2: Removed the +/- 1 frame buttons** (moving the aim goes through Re-submit, Undo steps back) and the dead `adjust` code and `adjusted` field.
- [x] **B3: Identify** hides candidates with no play time and says how many in a note, instead of a checkbox.
- [x] **B4: Removed Practice.** It measured the page's own cue, not the console-side lag Bias has to absorb. Bias now comes from the Log shift.
- [x] **B5: Suggested Bias on Identify.** From the last attempt only (picked candidate, or nearest when supported). The Run's aim now keeps the Bias and cue type it was armed with.
- [ ] **B6: Suggested Bias in the Log Identified cell** (follow-up, same calculation, using the Bias stored on the entry).
- [ ] **B7: Look at B1 and B5 in a browser** (tooltip placement, the Identify line and its Set button after a real Run).
- [x] **B8: Undo moved into the Game Options panel,** shown only after a re-submit with "The aim was moved from ...". The "Locked" message is gone (the panel collapses to one line before the lock could be reached).
- [x] **B9: Identify tidied.** One summary line above the table (counts and hidden count), the pick hint and the no-TID note above the table, only Copy and Add to log below it, then the expandable (which now also explains hidden candidates).
- [x] **B10: Top-right card notes** removed for Identify counts (moved), Find play times and Name. Kept "changed from the defaults" on Timing constants.
- [x] **B11: Identify top reordered.** Summary line first (plain text), then one tinted result block (near-target status and suggested Bias), a one-line pick caption, the table, Copy and Add to log, and an expandable "Play time options" holding the option-changes checkbox and the explanations (open while the checkbox is on). The "Several seeds can share the same stats" hint moved into it. Not yet looked at in a browser.
- [x] **B12: Guards for an impossible TID frame.** Frames later than the Run timer are marked and sorted last (soft: "Use frame N anyway"), the rows the timer could have reached come first, the TID column is "Time since power-on", the Target step notes the window is the save's play time and warns when the first cue is over 30 minutes away. Tests that use the made-up frame 4500 now match "Use frame 4500" with or without "anyway".
- [x] **B13: Spaced target list (Run, Target step).** (Built: `spacedList` in `pathfinder.ts` replaces `visibleList`, with a Spacing choice of 1m, 30s, 20s or All, buckets on fixed multiples of the length. Every row stays so the page does not jump: the best row per bucket first, the rest dimmed below. Caption "N best of M targets". Later: the control is "Best target per" (1m, 30s, 20s, Off) with the (i) on its label, and the Target step has two views: options (alternatives with Use and Keep) and targets (with a back link), to cut the busy screen. Also: the back link sits in the banner, a passed cue says "too late" (a short lead still says "too close"), and the list is frozen when made so rows do not jump as the timer runs ("Update list" re-makes it; the alternatives table uses the same snapshot, so its rows do not reorder either, and a row whose best target passed is dimmed). Only the spaced rows and at least the first 50 rows are drawn, with "Show all N targets" and a short caption ("N best of M targets", or "Showing X of M targets" with spacing Off) plus an (i) that explains it (a list is made for 10 s ahead so a fresh one does not start with rows about to expire; a 3,960 row list took about 100 ms a redraw in jsdom, five times a second). Not yet looked at in a browser.) Plan was: The list shows the first 10 by coverage then earlier time, which for a typical character is consecutive frames of the same seconds (checked on a sample: 162 rows at 8 of 8, all one seed, spread over minutes 7 to 13). Instead: split the window into equal time buckets, take each bucket's best row (highest coverage, then earliest) among rows that pass the minimum coverage, skip empty buckets. A "Spacing" choice above the list (1min, 30s, 20s; default 30s; not saved). No 10-row cap (the table scrolls). Keep greyed too-close rows, Time until cue, the selected box and Next target. Same-second merging is not needed.
- [x] **B14: Nature filter on the Target list.** Built. The plan worker rows carry `seedCoverage` (outcomes per shiny seed, counting every option combination, so exact; the best nudge per outcome could land on another seed). `bestNudges`/`bestNudgeAt`/`nearestNudgeTime` take an optional wanted seed, the Run state keeps it (`want`, set by `pickTarget`), and the Nudge panel, re-aim, last aim and the log use it. A "Nature" select shows beside "Best target per" only on a good path with two or more seeds reaching the minimum alone. New quirks from B13 handled: the nature is part of the list snapshot key (changing it makes the list again, no jump), the ranking, buckets, caption counts and Coverage tooltip all use the filtered rows and the seed's own coverage, it resets when the starter or clock changes, and the options table and the banner verdict stay on any shiny seed. Not yet looked at in a browser.
- [x] **B19: Use button on each Target row.** The "Use this target" button under the long table could be off screen. Each usable row now has a Use button (replaced in B22 by one button under the table), too close and too late rows have a hidden placeholder, the bar keeps only Selected and Next target, and the table is about 55% of the window tall (250 to 480px). `pickable` ignores keys from a button inside the row. The Target list (controls row, table and bar, and the options table) is at most 860px wide, its columns share that width (20, 17, 19, 14, 20 and 10 percent, minimum 800px) with Use right-aligned in the last, and the count caption is pinned to the right edge even when it wraps. Not yet looked at in a browser.
- [x] **B20: Table headers in the normal font.** Headers are labels, so no `<th>` has the monospace `m` class any more (22 headers in 10 files). The data cells keep it for numbers and codes.
- [x] **B15: Identify status line wrapping.** The tag and sentence wrap with no hanging indent and leave an orphan ("for this window."). Plan: tag and text as a flex row, no reading-width cap on that line, and move "Too many candidates for this window" into the (i) tooltip, with the widest window that would count as support.
- [x] **B16: Identify play time column near the aim.** (Built with a choice of 5s, 10s, 30s, 1m or All instead of a fixed 10s.) Show only the times within about 10 seconds of the aim (at least the near window), with "+N outside" for the rest, dim candidates with none in range and sort the others first. Today the column lists 3 times nearest the aim plus "+N", which includes repeats a minute away and far-off times.
- [x] **B17: Identify simplified.** Removed the summary line (berry counts, hidden counts), the pick note, click-to-pick and Copy. Each row has a Log button, with "Log without a candidate" below the table. The range choice sits above the table with "N of M candidates shown" beside it. Candidates with no time in range are not listed (no more dimmed rows). Not yet looked at in a browser.
- [x] **B18: Identify controls and stable rows.** Rows no longer disappear: candidates with no time in the range are greyed and sorted last. The count is "N candidates" with an (i) for the ones with no save time. The "not near" and "not supported" badges are gone (only a green "supported" remains). The near window moved out of the Aimed seed card to a row above the table, renamed "Hit window" and placed right of "Show play times within", next to "Show play times within", with a shared tooltip. Not yet looked at in a browser.
- [x] **B21: One meaning for row highlights, and pointer cursors only on clickable rows.** The solid fill is the row you chose everywhere; Identify's matches near the aim now use the pale tint (like the calculator's shift-0 row) and the clicked candidate the solid fill. The pointer cursor was on every table row (Log, the About seeds table); now only on picking tables (aria-selected) and Identify candidates. Not yet looked at in a browser.
- [x] **B22: Select a row, then one button under the table (Target list, options, Identify).** Per-row buttons (Use, Keep, Log) went back to one pattern, like the TID step: click a row to highlight it, and a primary button under the table names the selection ("Use 08m 37s 36F", "Keep Mudkip · XX:00" or "Use Torchic · XX:00", "Log candidate F500"). Reasons: no button inside a highlighted row to style, the pointer cursor on rows is right again, no hidden placeholders or Use column widths. The Target list bar is pinned to the bottom of the window (sticky) and the table is 42% of the window tall (was 55%), which is what the Use column was for. Not yet looked at in a browser: the sticky bar, the table height, the Identify bar.
- [x] **B23: "Arm" is "Commit" on screen.** Players would not know what "arm" meant. The step is "Commit", the button "Commit to target", the badge COMMITTED, the warnings "Too close to commit" and "Could not commit", the Plan lock "Locked: committed", and Identify and the Calculator say "last committed target". Code, file names, test ids and SPEC keep "arm" (a glossary line in SPEC says so). The step's `data-step` id is now a prop instead of the lowercased title.
- [x] **B24: A long wait.** After the stopwatch passes the end of the play time window the Target step showed the options view with one row of dashes, and the Commit step said "Too close to commit: 801s short". Now the Target step shows a "window has passed" notice with a Start over button (widening the window in Settings is only possible after starting over, because the other tabs are locked while the stopwatch runs), and the Commit step says "Too late to commit: the cue time passed 12:40.1 ago" when the cue time has gone by. Not yet looked at in a browser.
- [x] **B25: Shiny seeds card in the About columns.** The card moved into the two-column section, and Sources and License joined that block (left: Overview, Required hardware and Shiny seeds; right: Game notes, Assistant notes, Sources and License; one order for a narrow window too), is titled "Shiny seeds", says exactly 9 of the 65,536 possible Jirachi (one for each seed) are shiny, and the IVs header is just "IVs" with the order in a note. Not yet looked at in a browser: the column heights.
- [x] **B26: The open tab is in the URL hash.** A refresh went back to Run. The tab is now `#identify`, `#log` and so on: read on load, written on a tab click, and followed on back and forward. An unknown hash opens Run, and while the stopwatch locks the tabs the Run shows whatever the hash says. A hash, not a path, because of the offline `file://` build. Tests: `test/tab-hash.test.tsx`, one in `test/run-target.test.tsx`, and `test/setup.ts` resets the hash before each test. Not yet looked at in a browser: refresh on each tab, back and forward, refresh in the middle of a Run.
- [x] **B27: About notes easier to read.** Bullets in the About cards have 6px between them, Game notes are grouped under Before you start, During the run and What has been tested (the one Jirachi per save note moved up beside Clear data), the aim-for-3 note has sub-bullets for fewer than 3 and 4, the not-tested list is a muted line under its bullet, and the advanced setup list is a closed details section with the OBS sentence inside it (no tooltip). Looked at in a browser at 1280px wide (the card title to first group gap was tightened afterwards, not re-checked). Not yet looked at: a narrow window, and the details section when open.
- [x] **B28: About footer row.** Sources and License moved out of the right column into a full-width row of two cards under the columns, so the columns balance (left ends about 110px above the right at 1280px wide) and the narrow-window order is unchanged. Looked at in a browser at 1280px wide with measured card positions. Not yet looked at: a narrow window.

### Accessibility (owner request, 22 Dec 2026)
Target: WCAG 2.2 AA. Found by reading the code and computing contrast, **not** by a checker or screen reader, so W11 comes before any claim. WS1 and WS2 done, the rest not started.

- [x] **W1: Control borders (1.4.11, needs 3:1).** Inputs, buttons, steppers, segmented controls and checkboxes are outlined only by `--line`, which is 1.48:1 on the panel (light) and 1.46:1 (dark). Add a darker `--control-line` token for control borders and leave `--line` for dividers and cards. **Result (WS1):** new `--control-line` token (`#85858c` light, `#74757d` dark: 3.66:1 and 3.55:1 on the panel, at least 3.1:1 on every surface) on `.input`, `.seg`, `.stepper`, `.btn`, `.namebox`, `.key` and `.sweep`. `--line` is unchanged for dividers and cards. Looked at in a browser, Settings tab, both themes.
- [x] **W2: Small text contrast (1.4.3, needs 4.5:1).** `--mute` on `--grey` is 4.49:1 in light (title bar), `--warn` on `--hi` is 4.43:1 in light (the notice box), and the `.info` icon is 10px at 75% opacity. Darken the light `--mute` and `--warn` a step, drop the opacity on `.info`, and re-run the ratio script over every text and background pair in both themes. **Result (WS1):** light `--mute` `#66666b` (4.84:1 on the grey title bar), light `--warn` `#a84a08` (5.08:1 on the highlight), light `--accent` `#2a65e0` (4.59:1 on the highlight, so link text passes too). The `.info` icon has no opacity now and goes to `--ink` on hover and focus. `test/contrast.test.ts` (44 tests, reads `styles.css`) checks every text and control pair in both themes and fails if a token drops below the limit (checked by putting the old border back). `test/node-fs.d.ts` types its one `node:fs` call because the project has no `@types/node`. Not checked: pairs that are not tokens, such as the cue panel colours and the `opacity` on disabled controls.
- [x] **W3: Tooltips hoverable (1.4.13).** `.tooltip` has `pointer-events: none`, so the pointer cannot move onto it. Make it hoverable and keep it open while the pointer is over the trigger or the box. Escape and focus behaviour stay as they are. **Result (WS2):** `tip.tsx`: the box takes the pointer (no `pointer-events: none`), leaving the trigger waits 200ms (`LEAVE_MS`) so the pointer can cross the gap, entering the box cancels the close, leaving it closes after the same wait, and a press inside the box no longer dismisses it. Escape, blur, a press elsewhere, scroll and resize still close at once. New test "stay open while the pointer is on the box"; the hover test now advances the timer.
- [x] **W4: Target size (2.5.8, 24px minimum).** The `.info` icons are 14px, and the `edit`, `delete`, `remove` and other `.btn.link` buttons are probably under 24px. Measure them in a browser first, then grow the hit area with padding or a pseudo-element without changing the look. **Result (WS2):** measured every interactive element on all seven tabs in a browser. Only the `.info` icons were really too small: the circle stays 14px and a `::before` extends the hit area to 24px. The `.btn.link` buttons are 27px or more, native checkboxes are 13px but sit in 30px labels (an equivalent control), and inline links in the About text are exempt (inline text). The `<summary>` toggles were 19 to 22px tall, now 25 to 28px (`padding-block: 3px` on `details > summary`). The size itself cannot be tested in jsdom, so the check was done by hand.
- [ ] **W5: Page structure (1.3.1, 2.4.1, 2.4.6).** No `h1` (the title is a `<strong>`), no `<main>`, no skip link, and headings jump levels (`h3` in a card with no `h2` above it). Make the title an `h1`, wrap the panel in `<main>`, add a skip link that is visible on focus, and settle one heading order per tab.
- [ ] **W6: Tab keyboard pattern.** `role="tab"` promises arrow keys, Home and End, and one Tab stop for the list. Add roving tabindex and the arrow keys (skipping disabled tabs while the stopwatch locks them), or drop the tab roles. The first is preferred. Keep the hash behaviour.
- [ ] **W7: Flashing (2.3.1).** Check how the visual cue flashes. It must stay under 3 flashes in any second, and the 334ms warning interval sits on that boundary. Record the result in SPEC 5.7. Change the cue or the limit if it fails.
- [ ] **W8: Reflow and zoom (1.4.10, 1.4.4).** Check every tab at 320px wide and at 200% zoom (no loss of content, tables may scroll). Move font sizes from px to rem so a changed browser default font size works, and keep the 10 to 13px text no smaller than it is now.
- [ ] **W9: Screen reader announcements.** Nothing uses `aria-live` or `role="timer"`. Decide and record in SPEC: the stopwatch and cues stay silent (frame-timed, sighted use), but step changes, Commit results and errors are announced through one polite live region. Do not announce the timer itself.
- [ ] **W10: Table rows.** The `aria-selected` on `tr` rows (C18) is valid ARIA, but confirm with a checker and a screen reader that selecting a row is announced. Also look at the disabled `tabIndex={-1}` plus `aria-hidden` button in `run-target.tsx` (line 47).
- [ ] **W11: Run the checkers.** Lighthouse accessibility and axe on every tab in both themes, then a VoiceOver pass over the Run flow, Identify and Log. Fix what they find. Do this after W1 to W10 so the report is clean.
- [ ] **W12: Accessibility statement.** A short note on the About page that says the target (WCAG 2.2 AA), what was tested and with what, and the known gaps (the silent timer, W9). Only after W11. Update the README and SPEC to match.

**Slices (one commit each), in this order:**
- **WS1 (done): Colour and contrast (W1, W2).** CSS tokens only, plus a test that computes the ratio of every listed pair from `styles.css`, so a later change cannot slip below the limits. Look at both themes in a browser.
- **WS2 (done): Tooltips and target size (W3, W4).** `tip.tsx` and CSS. Tests for the hoverable box and for the hit areas (the sizes need the browser, so add a note for the check).
- **WS3: Structure and landmarks (W5).** `app.tsx`, the card headings and a skip link. Tests for one `h1`, one `main`, no skipped heading levels per tab and the skip link target.
- **WS4: Tab keyboard pattern (W6).** `app.tsx` only, with tests for arrows, Home, End, a skipped disabled tab and the locked run.
- **WS5: Flashing and zoom (W7, W8).** Browser checks first. The px to rem change touches `styles.css` throughout, so keep it a slice of its own and check every tab afterwards.
- **WS6: Announcements and table rows (W9, W10).** The live region and the SPEC decision. Needs the owner's yes on what is announced.
- **WS7: Verify and state (W11, W12).** Checker and screen reader pass, fixes, then the statement. Mark W1 to W12 done only with the result of each.
