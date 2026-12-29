# Spec: Shiny Jirachi RNG Manipulation Assistant (web app)

Status: **Built, in final verification (21 Dec 2026).** All features are implemented and the criteria in section 9 are tracked in `tasks/verification.md` (26 met, 3 partly met, 1 unmet: the offline build is over 500KB, checked 27 Dec 2026). The checksum model is not yet confirmed on hardware (no shiny yet). The wording below is the spec as it stands after the build.

**Wording.** The screen says "Commit" (the step, the "Commit to target" button, the COMMITTED badge, "last finished target"), because "arm" meant little to a new player. The code, file names, test ids and the rest of this document still say "arm" and "armed" for the same thing: the step `arm`, the `armed` state and the armed view.

## 1. Objective

### What and why
One static web page that replaces the current mix of three native apps, a Google Sheet and copy-and-paste for a single job: **receiving a shiny WISHMKR Jirachi from a Ruby/Sapphire cartridge with a dead battery, without extracting the save file.** This is Generation III only, by design.

The technique, as established in the conversation that produced this spec:
- The Jirachi's seed is the 16-bit checksum of save block 0. Nine seeds give a shiny Jirachi (its own OT is TID 20043 / SID 0, so the *player's* IDs do not affect shininess).
- The checksum is a sum of save words (name, TID/SID, options, starter, encounters, clock, play time). Play time moves it one step per frame, so the save must happen on an exact frame.
- On a dead battery the boot seed is fixed (0x5A0), so the TID/SID the game generates is a function of the frame count since power-on. The TID (visible on the trainer card) therefore reveals which frame produced it.

### User and setup
One person. The game runs on **real console hardware**; its video goes through a **capture card** into the computer that runs this app. No accounts, no server, no analytics.

Capture-card delay affects only what the user *sees* of the game on the computer. It does not change when the controller press reaches the console, which is cued by this page. It matters for how the user triggers "Start" (for example by watching the capture for power-on), and that constant is absorbed by the frame adjustment in section 5.9. There is no separate capture-delay field. Display latency of the cue is a separate, adjustable setting (section 5.7).

### Workflow to support
Game facts, from the owner. Order of events in the game, with what can still be changed:
1. Power on. **Name and gender** are chosen first, before the TID and SID exist; they are fixed in the game afterwards.
2. The TID and SID are generated from the frame count since power-on (dead battery).
3. The **room clock** is set just after the IDs and cannot be changed later. With a dead battery the clock starts at 10:00 and does not move. The three choices, in this order and with these labels in the app (no notes in brackets): **XX:00** (no change, just proceed; the practical choice), **XX:01-59** (a small d-pad nudge), **00:00** (not hard, but more tedious to set precisely, confirmed by the owner 27 Dec 2026).
4. The **starter** is chosen next and cannot be changed. Mudkip is preferred (easier rival battle, by its base stats: type matchup does not matter, since the moves both have at this point are neutral against each other); Torchic is the default (mash A). The rival always takes the starter that beats yours (Mudkip: Treecko, Torchic: Mudkip, Treecko: Torchic).
5. The first battle is against a Poochyena. Your starter, the rival's starter and Poochyena are therefore always seen, and a Pokedex entry cannot be un-seen.
6. Walking through the required grass can trigger wild encounters that cannot be chosen: Route 101 grass is 45% Zigzagoon, 45% Wurmple, 10% Poochyena; Route 103 grass is 60% Zigzagoon, 30% Poochyena, 10% Wingull. The actual encounter rate per step is unknown. The only choice the player has is how long to keep encountering. Only Zigzagoon, Wurmple and Wingull change the checksum. The owner calibrated the default extra delay (9726) to **3 wild grass encounters** before the Pokedex, so a different count may shift timing: with fewer than 3 the owner triggers more before going back to the lab, and with 4 restarts the process. The app does not model the count, only which species were seen.
7. The rival is defeated; optional grass patches follow.
8. Receiving the Pokedex is the last event before the Jirachi can be received. That is the save point the timers aim at.
9. **Game options** (text speed, battle scene, style, sound, button mode, frame type) can be changed at any time after the TID and SID exist. They are used at the end to nudge the checksum onto a shiny seed.

Workflow in the app:
1. **Plan** (before power-on): name, gender, preferred starter, preferred clock, desired natures.
2. Power on the console and press **Start** in the same moment. Play the intro at normal speed (no frame-perfect press).
3. Read the TID; look up the frame and SID (**TID** step). The path finder then checks the preferred starter and clock and, if there is no good path, offers other starter and clock combinations (**Target** step).
4. Choose a target play time **P** and **Arm** the timer (the timer is armed minutes before the save).
5. During the countdown, after the rival battle, enter the encounters actually seen (**Nudge**). The app lists the six option values to set in the game that put the checksum at P on a shiny seed, or a nearby P' if none exist.
6. Press on the final cue. Receive the Jirachi. You save twice. The first save has one prompt. The second save adds an overwrite prompt ("There is already a save file. Overwrite?") and yes there is the timed press, so the game options must be set before it. The About page's Game notes and a line under the countdown in the armed view say so.
7. Identify the Jirachi from its stats, check how close it landed to the aimed seed, log the attempt. If it was not shiny, change Bias in Settings by the shift the Log shows and try again.

### Scope (version 1)
- **RSChecksum**: calculator, results table around a play time (find, copy), shiny target finder (with optional option tuning).
- **Gen III dead-battery lookup**: TID and/or SID to frame.
- **Planner**: path finder over starter and clock, outcome coverage of targets, and the Nudge (the option values for the encounters actually seen).
- **Timing**: the Variable Offset engine behind the guided Run screen, and the visual and audio cues. No native timer-file compatibility, no separate Variable Offset screen and no manual Fixed Offset timer (owner decisions).
- **Jirachi identifier**: stats to candidate seeds, near-target check, play times that produce each candidate.
- **Attempt log**.

### Never in this app (permanent)
Generation IV and V anything (including the rest of Pandora's Box and profiles), FlowTimer's IGT Tracking tab, global hotkeys, EonTimer (FlowTimer's behavior replaces it), starter-frame functionality, multiple timer rows, multi-language UI, accounts or sync.

### What done looks like
Every number the web app produces for the reference scenarios in section 9 equals what the native Swift apps produce (they are the oracles), the page works from a local file with no network, and the cue timing has been measured on the user's own device and capture setup.

## 2. Tech stack

| Concern | Choice |
|---|---|
| Language | TypeScript (strict) |
| Build | Vite. `npm run build` makes the normal multi-file site in `dist/` (the deployed app). `npm run build:offline` makes one self-contained `dist-offline/index.html` (inline script, no external files) for cloners who want a `file://` copy |
| UI | Preact (confirmed by the owner). |
| Tests | Vitest (unit, golden, property); Playwright only if approved |
| Heavy work | Shiny target search in a Web Worker if a spike shows it works from `file://`; otherwise chunked on the main thread (section 5.3) |
| Audio | Web Audio API, scheduled on the audio clock |
| Storage | `localStorage` for settings and attempt log; JSON import/export |
| Runtime dependencies | Preact only. No analytics or network calls at runtime. The one exception is the deployed site's Adobe Fonts stylesheet (FF Meta Pro, `use.typekit.net`, 22 Dec 2026), which the offline build leaves out and falls back to system fonts when it is blocked or unreachable. Only weights 400 and 700 exist. Monospace stays the system font. |

SvelteKit is possible but is not recommended: it is a full-stack framework with routing and server rendering, its static output is several module files that do not open from `file://`, and none of its features are needed here. Plain Svelte with Vite would be a fair alternative to Preact; the choice between those two is taste, not capability.

Versions as installed in Task 0 (see `package.json`): vite 8.4, preact 11.3, @preact/preset-vite 2.10, vite-plugin-singlefile 2.3, vitest 5.1, eslint 10.17 with typescript-eslint 8.76, **typescript 6.0.3** (pinned below 6.1 because typescript-eslint 8.76 does not yet support TypeScript 7). `npm audit` reports 5 moderate issues in a build-time dependency chain (`@preact/preset-vite` → `vite-prerender-plugin` → `css-what`); none is in the shipped page and `npm audit --omit=dev` reports 0.

## 3. Commands

All of these exist.

```
Install:        npm install
Dev server:     npm run dev
Typecheck:      npm run typecheck          # tsc --noEmit
Lint:           npm run lint
Unit + golden:  npm test                   # vitest run
Watch tests:    npm run test:watch
Build:          npm run build              # dist/, the deployed multi-file site
Offline build:  npm run build:offline      # dist-offline/index.html, single file for file://
Open build:     npm run preview            # serves dist/; or open dist-offline/index.html directly
Regenerate golden data from the Swift apps and the original data files (macOS only, author only: the Swift ports are not published and must sit next to this folder):
                npm run gen-golden         # tools/golden/gen.sh, see section 7
```

## 4. Project structure

```
shiny-jirachi-assistant/
  SPEC.md                  this file
  tasks/                   open items, verification.md, device checklist, mutation and spike notes, archive/
  design/                  wireframes
  public/                  icons (deployed site only)
  src/
    main.tsx, app.tsx      entry point; the tabs and the URL hash
    register-sw.ts         service worker registration (deployed site only)
    styles.css
    assets/                images
    core/                  pure logic, no DOM, no timers: the tested part
      u32.ts               wrapping 32-bit helpers
      charset.ts           76-character name table (generated, see tools/)
      checksum.ts          character -> words -> fold; results table
      find.ts              "Find in" for the results table
      shiny.ts             Wishmaker PID/shiny seeds; target search; option variants
      gen3.ts              dead-battery frame lookup (LCG, seed 0x5A0)
      planner.ts           outcomes, coverage, nudge, P' search
      nudge.ts             options to set for a nudge; the outcome the ticks make
      score.ts             target score and encounter model
      risk.ts              risk levels and faint chance
      survival-table.ts    faint chances (generated, see tools/)
      pathfinder.ts        starter and clock alternatives; list spacing
      desired.ts           desired natures as a set of shiny seeds
      natures.ts           the 25-nature table
      jirachi.ts           Jirachi from seed; berry
      identify.ts          stats; candidate search
      flowplan.ts          Frame / Offset numbers
      scheduler.ts         cue time computation (pure, clock injected)
      attemptlog.ts        attempt record type, (de)serialization
    worker/                long jobs, in inline workers or in slices on the main thread
      targets.worker.ts    Calculator target search (worker-runner.ts, chunked-runner.ts, protocol.ts)
      plan.worker.ts       Run planning (plan-job.ts, plan-runner.ts)
      times.worker.ts      Identify play times (times-job.ts, times-runner.ts)
      job-runner.ts        shared runner for planning and play times
    ui/                    Preact components, their hooks and small helpers
    state/                 character, Run, settings, Identify, log and persistence
    cues/                  visual cue renderer, sweep bar, audio engine, beeps, gating
  test/
    golden/*.json          expected values generated from the Swift apps / data files
    support/               test helpers
    *.test.ts, *.test.tsx
  tools/
    golden/                Swift drivers + script that produce test/golden/*.json
    gen-charset.mjs        builds src/core/charset.ts from the Swift table
    gen-survival.mjs       builds src/core/survival-table.ts
    sw-plugin.mjs, sw-template.js   write dist/sw.js at build time
```

The native apps and data are read-only references: `RSChecksum/Sources/RSChecksumCore/` (`SeedSettings.swift`, `ShinyTargets.swift`, `GeneratedCharset.swift`), `PandoraMac/Sources/PandoraCore/Gen3.swift` and `Rng.swift`, and for the identifier `Jirachi_Spreads.txt` (all 65,536 seeds) and `Source Files/Jirachi Search.py`.

## 5. Behavior

### 5.1 Screens
#### Tabs

- Tabs, in this order: **Run** (guided, the only tab used during a live run), **Identify**, **Log**, **Calculator** (what-if and post-mortem tool: all character fields, checksum, results table, plain target finder), **Settings** (constants, cue, latency, technique defaults, and a test of the cues) and **About** (background the owner writes, as cards in reading order flowed into balanced columns, one on a phone: overview, required hardware, before you start, during the run (ending in a Known limits notice), assistant notes, and, in a row of two equal cards under the columns, the license on the left and a support line with a link to the owner's web store on the right) and **How it works** (cards in reading order flowed into balanced columns, one on a phone: how a run is planned, the nine shiny seeds table, what the risk level means, path risk, faint risk, with a table of the whole-run faint chance by starter and gender computed from the model, and the sources; the last tab, and `#how` in the URL hash).
- Run is the tab shown first.

#### URL hash

- **The open tab is kept in the URL hash** (`#run`, `#identify`, `#log`, `#calculator`, `#settings`, `#about`), so a refresh, the back and forward buttons and a shared link keep it.
- An empty or unknown hash (including the old `#timers`) opens Run.
- A hash, not a path, because the offline single-file build runs from `file://` and a path needs a server rewrite.
- While the stopwatch locks the other tabs the Run is shown whatever the hash says, the hash is left alone, and its tab opens once the lock ends.

#### Order and layout

- The order follows use: Run, then Identify and Log after a run, then the lookup tools, then settings and background.
- **Decided by the owner:** top-level navigation is tabs (no accordion layout); the Run tab uses a stepper inside it; the **sweep bar is shown at all times**; the armed view keeps the tab bar, dimmed and disabled; the former Character and Targets tabs are merged into the Calculator.

#### Screen reader announcements (22 Dec 2026)

- One polite status region says "Step N of 5: Title." when the Run step changes, "Committed. The timer is running." on Commit, and "Back to the Target step." when a committed Run goes back to Target (Pick a different target, or the Done card link).
- New attempt on the Done card goes to Plan and says "Step 1 of 5: Plan." instead.
- When the timer ends the same region says "Done. Add this attempt to the log." (the Done card itself has no live region, so the Add to log button label change is not read out again).
- The stopwatch, the countdown and the cues are never announced: they are timed to the frame for someone watching the game, so a spoken timer would be late and would talk over the game.
- Errors and the Done card announce themselves (alert and status roles).

#### Run stepper

The **Run** stepper has five steps: **1 Plan, 2 Start, 3 TID, 4 Target, 5 Arm**. A finished step collapses to a one-line summary (click to reopen); later steps are locked until the earlier one is done. The collapsed Plan row stays at the top of the Run tab, so the character is always visible. Name and gender show a lock once the TID is entered; starter and clock stay editable until the timer is armed. After Arm the screen is the armed view with the **Nudge** panel (section 5.4a). Wireframes: `design/wireframes/`.

### 5.2 Shared state
#### Character record

- One character record (name, gender, TID, SID, clock, starter, encounters, six options, play time) used by Run (the live character).

#### Calculator's working copy

- A note at the top of the tab reads "This is an English reproduction of rschecksum, a Japanese Windows application released by ginzaru in 2014 for working out WISHMKR Jirachi seeds. Using this is not necessary for anything on the Run or Identify tabs."
- The **Calculator keeps its own working copy** of a character, so editing it can never change an armed plan; it has "Load from Run" and "Use in Run" buttons (the latter refused while armed).
- "Load from Run" copies the Run's character, the options and encounters of the last armed target (the ones the Nudge asked for, which is what Identify uses too), the ids, and the last armed target's play time.
- What the Run does not have yet (name, TID and SID, play time) is kept from the working copy, and a note under the buttons says so ("Loaded from the Run. No TID or SID there yet, so yours were kept.") until the working copy is edited.

#### Plan step and saved state

- The Plan step edits only name, gender, starter, clock and desired natures (5.4d) (clock choices: XX:00 (no change), XX:01-59 (nudge), 00:00); the encounters (encounters) are entered in the Nudge panel and the options are set by the Nudge (a Run starts with the game's usual options, Fast, Off, Set, Stereo, L=A and frame type 10, and the planner does not depend on them).
- Also kept: `technique` defaults (section 5.4a); `idFrame` (from the lookup); `plan` constants (section 5.9); the selected target; the running timer.
- Saved to `localStorage` on change; "Reset" restores defaults.

### 5.3 Calculator (RSChecksum)
All adds wrap modulo 2^32; in JS use `>>> 0` after every add or shift.

```
name word    = 0xFF000000 + sum over i<7 of (code_i << ((i mod 4)*8)), missing characters count as 0xFF
id word      = (TID << 16) + (girl ? 1 : 0)
secret word  = SID
options word = textSpeed(slow 0, mid 1, fast 2) + (scene off ? 1024) + (style set ? 512)
               + (stereo ? 256) + (frameType - 1) * 8
starter word = treecko 0x08000000 | torchic 0x40000000 | mudkip 0x00000002
seen word    = sum of the two seen starters (Treecko -> Treecko+Torchic, Torchic -> Torchic+Mudkip,
               Mudkip -> Treecko+Mudkip) + 0x10 (Poochyena) + zigzagoon 0x40 + wurmple 0x100 + wingull 0x200000
clock word   = "00:00" 0x1 | "XX:00" 0x180000 | "XX:01-59" 0x3C170000
time word(j) = button (normal 0 | LR 0x01000000 | L=A 0x02000000) + (j mod 60 << 16) + (floor(j/60) mod 60 << 8) + floor(j/3600)
checksum(j)  = fold(sum of the eight words),  fold(n) = ((n >>> 16) + (n & 0xFFFF)) & 0xFFFF
```
- Limits: name up to 7 characters from the 76-character full-width table; TID, SID 0 to 65535; frame type 1 to 20; play time 0 to 59:59:59 (frames 0 to 215,999). Invalid numeric input is clamped, as the native app does.
- Results table: play times from `center - range` to `center + range` (clamped to 0 and 215,999), columns play time / shift / checksum (4 hex digits); default range 60, maximum 9999; the shift-0 row is highlighted; "Find in" an exact, case-insensitive match in a chosen column, wrapping, forward and backward; copy selected rows as tab-separated text.
- The big checksum display always shows `checksum(current play time)`.

### 5.4 Shiny targets
- `Wishmaker.pid(seed)`: with `next(s) = s*0x41C64E6D + 0x6073 mod 2^32` (use `Math.imul`), `r1 = next(seed)`, `r2 = next(r1)`, `pid = (r1>>>16)<<16 | (r2>>>16)`. Shiny iff `(20043 ^ 0 ^ (pid>>>16) ^ (pid & 0xFFFF)) < 8`. The nine shiny seeds are computed at load, not hard-coded; a test pins them: `353D 3D60 7236 7360 9359 A030 CF37 ECDD F500`.
- **Everything aims at these nine seeds.** The Jirachi's seed is the block-0 checksum; the Jirachi is shiny when its PID satisfies the rule above against its own OT (TID 20043, SID 0), so the player's TID and SID never change which seeds are shiny. Every search, coverage count, nudge and path in this app is "does the checksum land on one of the nine". The nine (PID, IVs and nature checked against `Jirachi_Spreads.txt`; IVs in HP/Atk/Def/SpA/SpD/Spe order; the held berry is from the rule in 5.10, which is not checked against the game's code):

  | Seed | Nature | IVs | Berry |
  |---|---|---|---|
  | 353D | Bashful | 24/3/30/12/16/11 | Ganlon |
  | 3D60 | Timid | 15/28/29/3/0/7 | Salac |
  | 7236 | Lonely | 31/23/26/29/18/5 | Salac |
  | 7360 | Serious | 29/10/31/25/23/21 | Ganlon |
  | 9359 | Hasty | 3/12/12/7/11/9 | Ganlon |
  | A030 | Naughty | 21/31/31/18/24/19 | Ganlon |
  | CF37 | Jolly | 11/8/6/14/5/20 | Salac |
  | ECDD | Docile | 19/7/10/19/10/16 | Ganlon |
  | F500 | Careful | 10/0/10/10/26/12 | Salac |

  The How it works tab shows this table. By default any of the nine is accepted. The player can narrow this by nature (5.4d); there is no filter by IVs.
- Search: every `j` in `[min, max]` (inclusive, clamped to 0 and 215,999) whose `checksum(j)` is a shiny seed, for the current character. Input is whole minutes, so the range is `[minMin*3600, maxMin*3600 + 3599]`.
- "Also change the options": repeat for all 1440 combinations of text speed (3), battle scene (2), style (2), sound (2), button mode (3), frame type (20). Each result lists the changes as text, for example `Frame type → 5`.
- Order: earliest first, then a stable key. Show the first 500 and the total match count. The UI stays responsive and shows progress. Target: full-range tuned search under 3s on a recent laptop (the native app takes 0.7s).
- **Worker risk:** Chrome blocks workers loaded from a `file://` URL. The plan's first task is a spike (inline Blob worker versus chunked main-thread search); the spec requires only that the UI stay responsive and the page work from `file://`.
- A selected target can be copied into the Calculator's working copy ("Use this target": play time and options). The Run screen uses the planner's list (5.4a), not this tab.

### 5.4a Planner, path finder and Nudge
Built on the checksum (5.3) and the target search (5.4); pure functions in `src/core/planner.ts`.

#### Technique defaults (Settings, all editable)

There is no baseline: the Nudge may set any of the six options (no per-option permission, no limit on the number of changes), so any starting options reach a shiny seed and the starting options do not change which paths exist. The settings are "Hide targets with risk above" (Low, Medium or High, default High so nothing is hidden) and the planning window in minutes (default 7 to 10).

#### Outcomes

The three optional species give 8 outcomes (each of Zigzagoon, Wurmple, Wingull seen or not). The seen word for an outcome is the fixed part (two starters, Poochyena) plus the chosen species' constants. The application does **not** assume which outcome will happen (the player cannot choose and the encounter rate is unknown).

#### Nudge for (P, outcome)

- All allowed option variants (up to 1440, section 5.4) are tried at play time `P` with that outcome's seen word.
- A variant is a *nudge* if the checksum is a shiny seed.
- Rank by a stable key (the option values in a fixed order), so the same play time and outcome always give the same nudge.

##### What the Run remembers

- The Run remembers the options of the nudge and the encounters ticked with the aimed target (`lastAim`), so Identify works out play times for the same character, and a log entry with no nudge records the usual starting options plus the encounters.
- `lastAim` changes only when the armed timer finishes: a Run left before then (Start over, Pick a different target, a reload) saved nothing, so the previous aim stays.
- A finished Run that is reopened with "Haven't saved yet? Pick a later target" saved nothing either, so the aim from before it comes back.
- It also keeps who it was aimed for (name, gender, starter, clock, TID, SID and frame).
- Identify's play times and a new log entry use those whenever that aim is the one in use, so a later unfinished Run cannot mix its TID or starter into an earlier Jirachi.
- In this document "the last armed target" means the last one whose timer finished.

##### Coverage

- The outcome is *covered* if any variant is a nudge.

#### Path finder

- After the TID is known (so the SID too), score the preferred (starter, clock) over the planning window and the reachability margin (section 5.14).
- If the overall risk of the preferred starter and clock is Low (5.4c), show it as the path.
- Otherwise (a weak path or a risky starter) show a banner (with its risk level), with a table of the alternatives: the other starters and clocks (XX:00, XX:01-59; all three clocks), each with its overall risk, best play time and a note (columns in 5.4c).
- Alternatives are sorted by the chance the run works (whole percents, high first), ease of the clock (XX:00, then XX:01-59, then 00:00), then earliest reachable target.
- Name and gender are fixed and are never offered.
- Picking an alternative updates the Plan; the rival's starter follows automatically.
- Both the target list and the alternatives table show the nature of the Jirachi each listed shiny seed gives (a Natures column next to Shiny seeds, in the same order as the seeds).

#### Nudge panel (armed view)

Species checkboxes (Zigzagoon, Wurmple, Wingull; start unticked; may be corrected), then for the current ticks all six option values as a short two-column list (option, value to set). If the ticked outcome has no nudge at P: the nearest `P'` (smallest absolute change in frames) that is at least the cue span plus 3s ahead and has a nudge for this outcome, with a button that re-submits the frame (the same Undo and Submit as the Variable Offset engine). Later ticks recompute the list, and a line below the table says the options change as Pokemon are checked off (there is no per-option "done" tick). The panel collapses to a one-line status when the final cue span starts.

#### Performance

About 8 times the single-outcome tuned search over the planning window, over all 1440 option combinations; target under 3s for 7 to 15 minutes for one starter and clock. Measured on the dev machine: 0.7s for one combination, 6.4s for all nine (shown when there is no good path); the UI stays responsive and shows progress.

#### Not claimed

All of this relies on the checksum model, which has not been confirmed on real hardware (the app does not show a status for it). Per the model the species differences are small constants, so options can compensate: Zigzagoon is +64, which is exactly 8 frame-type steps; Wurmple is +256, exactly the Sound setting; Wingull is +32 in the folded result (4 frame-type steps), exact except where the fold carries. The search is exhaustive and does not depend on this approximation.

### 5.4b Target score

#### Score of a target

- Coverage (how many of the 8 outcomes reach a shiny seed) is replaced by a score from 0 to 100: the estimated chance that the run ends on a shiny, each outcome weighted by how likely it is.

##### Encounter model

- Encounter model (`src/core/score.ts`): Route 101 gives nothing 10%, Zigzagoon 45%, Wurmple 45%.
- Route 103 gives nothing 30% (Poochyena), Zigzagoon 60%, Wingull 10% (Ruby and Sapphire, confirmed on Bulbapedia, levels 2 to 3 on Route 101 and 2 to 4 on Route 103).
- The grass on the way out is the fewest tiles each route needs, counted by the owner: 10 on Route 101 and 11 on Route 103, each one unbroken run.
- The return trip is ignored because the ledges skip the grass.
- Per pokeruby `StandardWildEncounter`, every step onto a grass tile can start a battle: a step from a non-grass tile first passes a 60% roll, then the rate of 20 (times 16, out of 2880) gives 320/2880 = 11.1%.
- So the entry step is 6.7% and each other grass step 11.1% (`GRASS_TILES_101`, `GRASS_TILES_103`, `ENTRY_ROLL`, `STEP_ENCOUNTER_CHANCE`, `battleCountChances`).
- That is about 1.07 battles on Route 101 and 1.18 on Route 103 (2.24 in all).
- A run needs 3 battles, with any shortfall topped up on Route 101 (`REQUIRED_BATTLES`), which happens about 61% of the time.
- That gives outcome weights of about Zigzagoon+Wurmple .52, Zigzagoon .27, Wurmple .09, Zigzagoon+Wingull .05, all three .04, Wurmple+Wingull .02, Wingull .003, none .004 (they sum to 1).

##### Re-aims and display

- An outcome that is not reached directly still gets full credit when a re-aim reaches it: the nearest play time (by absolute difference, earlier on a tie) that is still in the window and at least the cue span plus 3s ahead.
- The score is not shown.
- Each row shows its overall risk (5.4c) and its time shifts, the re-aims and the largest of them ("2 time shifts, up to 3.4s", "None needed", or "no fix for N" for outcomes nothing reaches).
- Outcomes under 1% weight are not counted in those numbers.
- Internal bands, never shown: Great at 95 or more, Good at 80 or more, Risky below.
- They are path risk Low, Medium and High (5.4c).

##### Ranking and filtering

- Targets are ranked by shinies per minute of attempt: score divided by (1 minute for the TID plus the expected play time), where the expected time adds the shift of each re-aimed outcome plus 30s per re-aimed outcome (`REAIM_PENALTY_FRAMES`, a judgment value so a clean target beats one that leans on re-aims).
- Ties go to the earlier play time.
- Targets whose overall risk (5.4c) is above the Settings limit are hidden (High hides none), and all are shown if no reachable one passes.

##### Row detail

- The row detail lists all 8 outcomes in this fixed order, set by the grass tables above: Zigzagoon+Wurmple; Zigzagoon; Wurmple; Zigzagoon+Wingull; Zigzagoon+Wurmple+Wingull; Wurmple+Wingull; Wingull; none.
- For each: the changes to make, or "no nudge".

### 5.4c Risk level

The user sees a risk level (Low, Medium, High), not the numeric score (which stays internal, section 5.4a). Risk is the chance the run goes wrong, from two causes, and the save's own difficulty (the one-frame window) is not part of it.

- **Path risk** comes from the target score: Low at 95 or more, Medium at 80 or more, High below. It is shown in the banner only. The tables show the overall risk.
- **Faint risk.**
  - A faint ends the run (it breaks the timing, as does a blackout or a battle count other than 3).
  - The rival battle and the wild battles leave no time to heal, so the chance is for the whole run.
  - `tools/gen-survival.mjs` simulates it with a fixed seed (100,000 runs per outcome) and writes `src/core/survival-table.ts`: per player gender, starter and encounter outcome (`OUTCOMES` order).
  - The app only reads the table.
  - Model: the player's starter at level 5 with random IVs and nature attacks every turn in the rival battle (Tackle 95% accurate, crits 1 in 16, damage rolls 85 to 100) and tries to run in each wild battle (Bulbapedia, Escape, Gen III and IV: Speed at least the wild's escapes at once, otherwise the odds are `(floor(speed*128/wildSpeed) + 30*earlierTries) mod 256` on the unmodified Speeds against a roll from 0 to 255, and a failed try uses up the player's turn so the wild Pokemon gets a free move, picked at random).
  - The rival is May for a boy and Brendan for a girl, uses the starter that beats the player's, has all IVs 0, and has a nature fixed by `personality = (0x78 for May, 0x88 for Brendan) + (nameHash << 8)`, `nature = personality % 25`, where nameHash is the sum of the character codes (A = 0xBB) of the uppercase trainer name and species name.
  - Its AI flags are 0x7 (CheckBadMove, CheckViability, TryToFaint): each move starts at 100, the best score wins, ties are random.
  - A move that would knock the player out gets +4.
  - Growl or Leer is penalized by the player's HP below 70%, by the stat already being lowered and by random rolls (`Random() % 256 < value`, pokeruby `BattleAICmd_if_random_less_than`), so Leer is used about half the time while the player's HP is above 70% and Growl rarely.
  - Wild levels are 2 to 3 on Route 101 and 2 to 4 on Route 103 (Bulbapedia), and a wild Pokemon picks a random non-empty move slot (`Random() & 3` until the slot holds a move, pokeruby `OpponentHandlecmd20`).
  - The encounter sequence uses the model in 5.4b.
  - Result for a whole run: about 12% for Mudkip with either rival, Torchic 32% (May) or 26% (Brendan), Treecko 23% (May) or 46% (Brendan).
- **Risk** for a path is one minus the chance the run works: per outcome, the outcome counts when the path covers it and the player does not faint, weighted by the outcome's chance. Low is under 15%, Medium under 35%, High above (judgment values, `RISK_LOW` and `RISK_HIGH`). Rows are ranked by working runs per minute of attempt (same formula as 5.4b with the faint chance applied), and the options table by the chance the run works.
- **Display.**
  - The Target banner tag reads "Low risk", "Medium risk" or "High risk" with "Path risk X. Faint risk Y (against May's Treecko)." (no window, which is in the line above the step).
  - The banner is a plain title row with no border in a bordered box (a hidden copy of the link keeps the row the same height in both views), and shows the starter and clock only (the (i) gives the risk limits).
  - The options table sits under an "Other starters and clocks" heading with an (i) that explains clicking a row and Use, and the Update list link at the right of that line, with columns Starter, Clock, Overall risk, Best play time, Shiny seeds, Natures and Note, and the Note names the cause ("path risk Low, faint risk Medium") when the overall risk is not Low.
  - The targets table has a Risk column (the overall risk of that play time, faint chance included) and a Time shifts column ("2 time shifts, up to 3.4s", "None needed" when the play time reaches every likely outcome as it is, "no fix for N" when no play time in the window does).
  - The banner outline is neutral and the tag is green (Low), orange (Medium) or red (High, `--bad`, contrast 5.5:1 or better on every surface in both themes).
  - The other starters and clocks are scored and offered first when the overall risk is not Low, so a risky starter (Treecko against May's Torchic at about 23%) is offered the safer ones even when its path is fine (`needsAlternatives` in `pathfinder.ts`).
  - The Settings choice "Hide targets with risk above" (`maxRisk`) hides play times whose own overall risk is above the level (High hides none, and if every reachable play time is hidden all are listed).
  - Tooltips are one or two sentences and name the How it works tab, whose cards (What the risk level means, Path risk, Faint risk, Putting them together, What the estimate leaves out) have the details, the encounter odds and what is not confirmed.
- **Checked sources:** the rival's data, AI, personality code, the AI's random roll and the wild move choice in pret/pokeruby, grass rates, levels and the escape rule on Bulbapedia, base stats, moves and the rival matchup on Serebii. The nature step `personality % 25` and the uppercase names were confirmed by the owner. The decomp's own run-away code was not read (Bulbapedia's formula is used).

### 5.4d Desired natures

For a player collecting particular Jirachi. The nine shiny seeds have nine different natures, so picking natures is picking seeds.

- **Control.** On the Plan step, under Preferred starter, a closed `<details>` whose summary reads "Desired natures: any", the names ("Desired natures: Jolly, Timid") or, with three or more, "Desired natures: 6 of 9" ("none" with nothing ticked). Inside: All and None buttons and nine checkboxes, alphabetical, in three columns, each a target at least 44px tall on touch screens and 28px with a mouse, so the open section does not push Continue below the keypad beside it. All and None are small buttons.
- **State.** Part of the saved plan, so it lasts across attempts and reloads. The default is all nine. A saved value that is missing or unusable reads as all nine.
- **None ticked.** The Plan cannot be confirmed and Start is disabled; the reason is shown.
- **Changes.** Allowed until commit (the game does not fix it). A change clears a picked target and goes back to the Target step.
- **Effect.** Run tab only (the Calculator and Identify are unchanged). With fewer than nine ticked, every search, score, coverage, list, starter and clock alternative, Nudge, re-aim and logged aim counts only the desired seeds. No Nudge or re-aim may land on a seed that is not desired. The Target step's single-nature choice offers only desired natures.
- **Shown.** The collapsed Plan row adds the names, or "6 natures" with three or more (nothing with all nine). The Target step says which natures its targets are for.
- **Downsides.** A line inside the control says that fewer natures means fewer targets, so the starter or clock may need to change, the risk may be higher, or the run may need starting over.
- **Current choice has no target.** When the current starter and clock have none but another combination does, the Target step says so: switch only if starter and clock are not yet chosen in the game (the app cannot know), otherwise start over or add natures. It offers Start over, and the options view preselects the best combination that has a target. This applies with all nine ticked too.
- **Nothing reaches them.** When no starter and clock has a target for the desired natures, the Target step says so and offers Start over (a new TID) or changing the natures. How often this happens, from a simulation of 40 random TID and SID pairs over 7 to 10 minutes: with one desired nature, the current starter and clock had any target in 27% of cases and at least one of the nine combinations in 98%.

### 5.5 Gen III dead-battery lookup
- Seed 0x5A0, PokeRng as above. For frame `j`, the SID is one 16-bit output and the TID the next (exact pairing: follow `Gen3.search` in the Swift source).
- Input: TID (required for the on-the-fly use), optional SID, frame range (default 0 to 20,000), optional "approximate frame" to sort by closeness.
- Output: every matching frame with TID and SID. A TID can match several frames in a wide range, so the UI shows all of them and never silently picks one.
- Selecting a row sets the shared `idFrame`.

### 5.6 Timing

#### Variable Offset: what the engine does (used only by the Run screen)

Use it when the first event happens at an uncertain moment. Start the timer at a known moment (power-on). When the first event has happened, the app knows *which frame it happened at* (the TID lookup); it then schedules the final cue at `frame / fps` after Start plus a fixed offset.
- Rules: Start runs a stopwatch counting up; **Submit** (done by Arm) with a Frame (below 16,776,960) sets the target to `startTime + frame/fps*1000 + offset + adjusted` ms, `adjusted` being signed frames times `1000/fps`; Submit is allowed only while running, not already submitted, and the target is at least `interval * (beeps - 1)` ahead (the Run screen applies the larger margin in section 5.14); in the armed view a move to another play time goes through the Game Options card's re-submit (5.4a), and Undo steps it back; the timer ends at the target. FPS is a plain number setting (default 59.7275).
- **Display (confirmed):** after Arm, show **time remaining** large, elapsed small.

The screen that uses the engine is section 5.14.

### 5.7 Cues
Cue times come from a pure function (`scheduler.ts`), then are rendered.
- **Visual.**
  - For each cue time T, flash the **cue panel** (the section holding the countdown and the sweep bar, never the whole page) for 120ms (configurable), using `requestAnimationFrame`: cue on the display frame whose presentation time is nearest T, so the scheduling error is at most half a display frame.
  - The final cue uses a different color.
  - The **sweep bar** (a progress bar across the cue span with a tick at each beep and a line at the final cue) is **shown at all times** while a timer runs, in addition to the flash (owner decision).
  - **Two modes only (owner decision, replacing the earlier full-page flash):** *Panel flash* (default) and *Sweep bar only* ("No flashing").
  - There is no full-page or small-square option.
- **Cue latency offset** (ms, signed, default 0): applied to visual cues; a separate Audio latency applies to audio. This is where the display and capture-card setup is calibrated.
- **Photosensitivity.** Flash colors are mid-tone by default. If the interval is below 334ms (more than three flashes per second), show a warning and require explicit confirmation. Respect `prefers-reduced-motion` (default to Sweep bar only). A "no flashing" switch is always available. **Checked against WCAG 2.3.1 (22 Dec 2026):** the rule is no more than three flashes in any second, so the gap between any two flashes must be 334ms or more. The Run has one group of cues, so its interval is the gap. The flash is the cue panel only, in blue and orange (not saturated red).
- **Audio (built 21 Dec 2026, owner decision).** The cue interface let audio be added without changing the scheduler. What it does:
  - **Cue mode:** Visual, Audio or Both (default), one setting.
    - With Both, the tooltip says to press on the sound and use the flash as a backup.
    - Under the Audio controls a line always reads "Bluetooth audio plays late. Use wired or built-in speakers if you can." (a page cannot reliably tell that Bluetooth is in use).
    - A save from before cue types existed (one Bias in the constants) stays Visual, the type that Bias was measured with.
    - The "Never flash" switch stays, because Visual with no flash is the sweep bar only run (Audio hides the Visual group, since it never flashes, and ticking Never flash hides the flash length and display delay, which only affect the flash).
    - The Cues card is laid out in short groups: interval, beeps and cue type on one row, an Audio group (sound, volume, audio delay, play buttons on one row), and a Visual group (Never flash, flash length, display delay).
    - The delay explanations live in tooltips, and every tooltip sits beside its label.
    - A tooltip warns that Both can disagree (the display delay and the audio latency are calibrated separately, so the flash and the sound may not line up and it is unclear which to trust, so pick one for the final press), that Bluetooth often adds 100ms or more, and that Audio alone has no flash, so the photosensitivity warning does not apply.
  - **Sound:** the four beeps bundled with FlowTimer (`ping1` the default, `ping2`, `click1`, `clack`), embedded byte for byte and decoded once with Web Audio. The final cue plays the same sound at a higher pitch (`playbackRate`). Volume is a 0 to 100 gain (default 100) with a "play sound" test button.
  - **Timing:** every cue of a group is scheduled at Start on the audio clock, so a throttled or hidden tab cannot make one late. A separate audio latency (ms, signed) sits next to the display one. The page may show the browser's reported output delay as a hint but never applies it.
  - **Autoplay:** Start is a click, so audio is allowed. If the browser still blocks it, a short notice says so.
  - **Bias per mode:** `biasFrames` for Visual, one for Audio, one for Both, all in Settings. The Offset uses the bias of the current mode.
  - **Where:** Settings under Cues. The log's cue snapshot gains the mode and the audio latency, and entries or exports without them still import (the entry's constants already hold the bias of the cue type in use).
- **Hidden tab warning.** While a run is going (Run and the cue test in Settings), if the tab is hidden or was hidden when the run started, the page shows a notice under the cue panel: the flash and the sweep bar may have been late (with sound: the sound was scheduled ahead and should still be on time), keep the page in front and run it again. It stays after the run ends and clears when the next run starts. It does not stop the run.
- **Known limits, shown in the UI:** the page must stay visible (browsers pause drawing for hidden or fully covered tabs, so put it on its own monitor or window area); display latency is not measurable by the page, hence the calibrated offset; keys work only while the tab has focus; Safari Low Power Mode may cap drawing at 30fps.

### 5.8 Bias
- Bias is a number of frames in Settings, added to the Offset (section 5.9). Positive means the cue is later. If saves land early, raise it by the miss. Since version 2 it is kept for each cue type (Visual, Audio, Both), because the flash and the sound reach you at different times. Tooltips on the Bias field and the Log explain the direction.

### 5.9 Frame and Offset (integration)
- Constants (editable, saved), **defaults from the user's sheet**: `fps 59.7275`, `idFrameAdjustment -87`, `finalFrameAdjustment -20`, `extraDelayMs 9726`, `biasFrames 0`.
- For a selected target with play frames `P` and an `idFrame`:
  - `frame  = idFrame + idFrameAdjustment`
  - `offset = round((P + finalFrameAdjustment + biasFrames) * 1000 / fps + extraDelayMs)`
  - With `idFrame` unset, only the offset is shown.
- The constants other than `fps` are specific to the user's routine (same encounters, same Start sync); the UI says so.

### 5.10 Jirachi identifier
Finds which seeds could have produced an observed Jirachi, and checks the result against the aim.

#### Inputs and generation

**Inputs.** One or more observations, each: level (1 to 100, default 5), six stats (HP, Atk, Def, SpA, SpD, Spe), six EVs (default 0). A stat that is not typed yet shows as an empty field, not 0. A second observation (same Jirachi at another level) narrows further; all observations must match. The displayed nature (required) and the optional held berry (Salac, Ganlon, unknown) are asked once, in a "Nature and berry" card, because a level up does not change them. That card and the "Last target" card share one two-column row. The row below has the observations, in cards titled "Stats" and "Stats at another level" (the second is not shown until added). The aimed seed is always the last armed target's. It is shown read-only in the "Last target" card as a list ("Seed: F500", "Play time: 08m 02s 27F"), which is absent when there is no aim. There is no field to type one (removed 28 Dec 2026).

**Without a TID** (this browser has never had a Run read one) a note replaces the intro line: "Without using the Run tab, this only shows the seeds, IVs, natures and berries that match your Jirachi. To see save times and how close you got, and to add the attempt to your Log, start from the Run tab." The candidates are listed, and the Last target card and the log buttons are not shown.

**Generation from a seed** (all 65,536 seeds, no table file needed): `r1..r4` from the LCG; `pid = (r1>>>16)<<16 | (r2>>>16)`; nature index `pid mod 25`; with `v1 = r3>>>16`, `v2 = r4>>>16`: HP `v1&31`, Atk `(v1>>5)&31`, Def `(v1>>10)&31`, Spe `v2&31`, SpA `(v2>>5)&31`, SpD `(v2>>10)&31`.

- Held berry from `r5` (the fifth output, `x = r5>>>16`): Salac if `floor(x/3)` is even, otherwise Ganlon.
- **Berry rule status:** taken from the user's screenshot of a forum post, consistent with the user's Jirachi (it holds Salac and the rule cut 54 candidates to 31), but not verified against the disassembly.
- The UI shows no badge for this (owner decision) and treats the berry as an optional filter.
- The device checklist keeps the check open.

**Stats at level L** (base 100 in every stat): HP = `floor((200 + IV + floor(EV/4)) * L / 100) + L + 10`; other stats = `floor((200 + IV + floor(EV/4)) * L / 100) + 5`, then the nature: +10% is `floor(x * 110 / 100)`, -10% is `floor(x * 90 / 100)`, using the game's standard nature table (index `i`: raised stat `i div 5`, lowered `i mod 5` over Atk, Def, Spe, SpA, SpD; equal means neutral). Note: `Jirachi Search.py` has Adamant and Naughty wrong in its *printed* nature list (it shows +Def); its seed search does not use that table, so results are unaffected, but the web app must use the correct table (test below).

#### Outputs

- Candidate list: seed (4 hex), PID, shiny?, IVs, nature, berry, count. Searches all seeds in well under 100ms.
- **No double logging.** A button that has logged the same observations, berry and candidate stays "Added" until Identify is cleared or that log entry is deleted. Starting over, a new Run or a different aim does not re-enable it. It is saved, so a reload keeps it.
- **Clearing.** The observations (level, stats, EVs), nature, held berry, approximate save time and picked row are cleared when a Run's timer runs out, since there may be a new Jirachi, whether or not anything was logged. Starting over or picking a different target saves nothing, so it clears nothing. A Clear button above the observations does the same by hand (for a Jirachi made without the Run tab, or after a reload). The play time range and option changes settings are kept.

#### Near-target check

- **Near-target check, by time when it can be.**
  - With the Run's TID and the last armed target's time, each candidate's best play time (fewest option changes, then nearest the aim) is compared with the aimed time in **frames**.
  - There is no status sentence and no Hit window (22 Dec 2026): it only decided a "within N frames" sentence and a tint (and the sentence went too: the tinted row and its shift in the Play time column say the same) once the luck check was gone, so it was removed with its saved setting and the `window` field of a log entry (older exports that carry it still import, and an older copy of the app would refuse new exports).
  - The one nearest row gets the pale tint (not the solid fill, which means the player's own pick), unless it is greyed as out of range.
  - This matters because the checksum moves 1 per frame only inside a second and 256 per second, so 20 frames early across a second boundary is 216 seed steps.
  - Candidates with no play time are never the nearest, and the log buttons wait for the play times.
  - The time used for the near check is the candidate's best one: the fewest option changes first, then the nearest the aim.
  - This is on purpose.
  - A plan that was followed needs no option changes, so a near time that needs one means the run deviated, and counting it as support would be wrong.
  - The Identify note says so.
  - When the play times cannot be worked out (the search failed), it falls back to **seed steps** (checksum distance).
  - The log says which unit it used.
  - While the play times are still coming in, a muted line says "Checking play times to see how near the aimed time they are..."
  - Older exports that carry `supported` still import, and the field is dropped.
- **Approximate save time (no aimed time).** With a TID but no aimed time (no finished Run), an optional "Approximate save time" (minutes or minutes:seconds, such as 8 or 8:02) and a "Range (minutes either side)" (default 10, 1 to 60) stand in for it. The play time scan asks for the times nearest it, so they are not cut off at the earliest 50, and only times within the range are listed. Rows with none within it are greyed and moved down, and each row says how many times are outside. Empty means no filter. It makes no near-miss check and is not stored in the log entry (the logged candidate time is the one nearest it).

#### Suggested Bias

- **Suggested Bias (22 Dec 2026).**
  - It follows the row the player clicks.
  - When the aim is the last armed target and the Run remembered its Bias and cue type, clicking a candidate row shows a line under the near-target status: the picked candidate's shift (play time minus aimed time, in frames), "The candidate you picked was 15 frames early." followed by a text link "Set Visual Bias to +15" that sets it (its tooltip says what the Bias was for that attempt, and the line stays one line so the table does not move; the Both cue type reads "Audio & Visual Bias" in these lines).
  - The suggestion is `Bias used for that attempt - shift` for that cue type (an early save raises the Bias by the miss, a late one lowers it).
  - With no row clicked the line says "Click a row for a Bias suggestion."
  - The nearest candidate is never used, and nothing needs the match to count as support.
  - Only the last attempt is used, not an average.
  - It shows for a picked candidate at any distance (the player chose it).
  - A shift of 0 reads "The candidate you picked was on the aimed time, so no Bias change is needed." so the line never disappears and the table never moves.
  - Nothing is shown for a Run saved before the Bias was kept.
  - If the Bias in Settings already equals the suggestion, the line reads "The candidate you picked was 4 frames late. No Bias change needed: your Audio & Visual Bias is already -4." in the muted style (like the aimed-time line) and has no button.
  - **In the Log:** the newest entry only, with a picked candidate, a cue type and a nonzero shift, gets a "Set Visual Bias to +15" text link (small, accent, underlined) as a last line of its Identified cell, using the Bias and cue type stored on the entry.
  - It goes once Settings has that Bias.
  - Older entries show no line.

#### Candidate table

- **Controls above the table.**
  - One row holds "Show play times within" (5s default, 10s, 30s, 1m or All, saved, only with a TID and an aimed time) on the left.
  - At the right is the count, "N candidates", where N is the candidates that have a save time for this character.
  - While "Show play times within" leaves some of them greyed it reads "3 of 14 candidates" (those in range, then the total), and with every candidate in range (All, or no aimed time) just the total.
  - With a TID and some left out, an (i) says how many more match the stats but have no save time.
  - Rows stay put when the range changes: candidates with no time within the range are greyed and moved to the bottom (they can still be picked for Log candidate, and show their nearest times), so the table never changes height.
  - With no aimed time, the range does not apply.
  - The near check always uses every candidate and every time.
- **Play times per candidate:** for the current character, the play times (with option variants if enabled) whose checksum equals each candidate seed, so a candidate can be compared with when the save was actually made.
  - When the aimed seed is the last armed target's, each seed's times are ordered nearest to the aimed time first (after fewest option changes), the cap keeps the nearest, and each time shows its distance in frames from the aimed time (for example `08m 04s 02F (+62)`).
  - With no aimed time the order is by time.
  - The scan keeps only the best few play times of each seed as it goes (ordered by option changes, then distance from the aim, then time), not every hit, so memory stays small however many candidates there are and with all 1,440 option variants on.
  - The result is the same as sorting every hit and cutting.
- **Option changes** a play time needs are named, not counted (for example `(+68, Sound → Stereo)`), so they can be checked against the Options screen photo.
- **Scrolling to the selected row.**
  - Four tables move their own scrolling box (never the page, never focus, instantly) so the selected row is in view, by the least distance and only when it is out of view: the Run Target list (when the list is made or refreshed, and when the default pick moves on, unless the player has scrolled the list or clicked a row), the TID frames list (when it re-sorts, unless a row was clicked), Identify's candidates (when the default nearest row appears or changes, never after a click) and the Calculator's results (the shift 0 row, which is centered in the box when the table first shows, even if the tab was built hidden, and again 250ms after a play time change that moved it out of view; not for the range, which only adds rows on both sides).
  - The other three move by the least distance.
  - None of them scroll while the tab is hidden or while the box has keyboard focus, and only the Calculator scrolls on its first show.
  - The Calculator's Find uses the same scroller.
- **Row choice.** The solid fill (the same fill every table uses for the row you chose) marks the row Log candidate will use. With an aimed time it is the candidate nearest the aim as soon as the play times are in, so Log candidate works without a click, and clicking another row moves the choice there (clicking the chosen row again keeps it). There is no separate tint on the nearest row. With no aimed time or no play times nothing is chosen until a row is clicked. One row at a time, not saved, and it changes no result. The suggested Bias line follows only a row the player clicked, never the one chosen by default.

#### Logging

- **Logging a candidate.**
  - The rows hold no buttons.
  - Under the table (pinned to the bottom of the window while the table is on screen, so the confirmation stays in view), "Log candidate F500" (disabled until a row is clicked, and it names the clicked one) adds the attempt to the log with that candidate, and "Log without a candidate" beside it logs only the counts (and the nearest candidate to the aim).
  - There is no Copy button.
  - After logging, the clicked button reads "Added ✓" and is disabled, and an "Open the Log →" button joins the buttons.
  - It stays that way until the stats, berry or (for Log candidate) the chosen candidate differ from what was logged, the logged entry is deleted, or Identify is cleared.
  - A new Run or a reload keeps it.
  - The message ("Added to the log as a new entry." or "Added to the attempt with this aim.") is only announced to screen readers, not drawn.
  - The "Open the Log →" button and the logged note belong to the identification in progress: they clear when a new Run starts or the aim changes, so an earlier Run's do not show before anything is logged.
- Logging attaches the observation and result to an attempt (section 5.11).
  - With a candidate (Log candidate), the log also keeps that candidate's seed, its play time (fewest option changes, then nearest the aim), the offset in frames from the aimed time (null with no aimed time) and the option changes.
  - With no pick the log keeps the nearest candidate to the aimed seed instead, with the same details (its play time and offset, when the play times are known), plus the counts and the nearest seed.
  - Logging also works out the attempt's **result** and **notes**, filling only what is still empty: the result is Not shiny when no candidate is shiny, Shiny when the picked candidate (or every candidate) is, and stays Pending when the stats fit both; the notes are two lines, like `Lv 5, Hasty` then `26/15/14/15/15/16` (the level, the berry when it is shown, the nature, then the stats on the second line).
  - The berry goes between the level and the nature (`Lv 5, Ganlon, Hasty`) only when no candidate is picked or nearest, because the Identified column shows the berry of the candidate it lists, and only when it is known (filtered or shared by every candidate).
  - In the Log, a play time, a seed, a frame, an offset, a clock and a `(+9 frames, late)` shift never break across lines, because each sits on its own line (see section 5.11).
  - Logging is held while the play times are still coming in (with a TID, whether or not the aim is typed) and while the candidate list is catching up with a number being typed, so an entry never mixes new stats with an old list.
  - The aim recorded is the last armed target whenever the near check used its time, including when its seed was typed.
  - A new entry with no matching attempt takes the TID, SID and frame Identify used, which after a Run reset are the remembered ones.
  - When a Run's timer finishes with no nudge for what was met, the last aim is cleared (it would belong to an older Run).
  - It attaches only to an attempt made in the last 24 hours (`ATTACH_WINDOW_MS`, measured to the new entry's time).
  - Otherwise it makes a new entry and leaves the old one alone, which the message under the button says.

### 5.11 Attempt log
- One record per attempt: timestamp, character snapshot, constants, cue settings, `idFrame`, aimed target (play time, seed), outcome (shiny yes/no, free notes), optional identifier observation and result (candidate count, nearest candidate to the aim and its distance).
  - When a candidate was picked, its seed, play time, offset from the aim in frames and option changes.
  - The Log's Identified column shows the picked candidate, or the nearest when none was picked, on three lines: `picked 7338 · 08m 04s 02F`, then `(+62 frames, late)` (`early` for a negative shift, `(exact frame)` for an exact one, and no line when there is no aimed time), then a muted line (berry, how many seeds away from the aim, the candidate count and any option changes, joined by `·`).
  - Older entries and entries without play times show the counts and the distance, as before.
- List view with edit and delete; JSON export and import. Stored in `localStorage`.
- **Count.** Just above the table, right-aligned, muted and small ("12 attempts", "1 attempt"), like the candidate count on Identify. An empty log has no table and no count.
- **Delete asks first (22 Dec 2026).** Delete turns the row's two buttons into `confirm` (danger style, first slot) and `keep` (second slot, where delete was), so a fast double click on delete lands on keep. Both slots keep one width (4.75rem) so the table's columns and the row height do not move between the two states.
- **Row layout.** One fact per line, and no bullet characters outside the Identified column. Columns: When (date, then time), Character (name, then `TID 17070`, then `SID 2128`; the TID and SID lines are left out for an entry with no TID frame and both values 0), Starter / Clock (starter, then room clock), Target (play time, then `Seed 353D`), Timing (`Frame 4130`, then `Offset 534509`, then the Bias the entry was run with, such as `Bias +3`, with no cue type name), Result (the tag, then the notes with their line break kept) and Identified. Edit and delete are separated by a space, not a bullet. Entries saved before this layout keep their old one-line notes.
- There is no model status banner or title bar badge. Whether the checksum model holds is judged from the log entries themselves (an attempt aimed at a shiny seed that came out shiny).

### 5.12 Persistence and offline
- Settings and log: `localStorage` under one versioned key; unreadable data resets to defaults with a visible notice, and the log is never silently discarded (offer export first).
- **Several tabs.**
  - Every tab holds its own copy of the log, so a tab never erases what another added.
  - Before each write it re-reads storage and keeps any entry it never saw (its own deletes stay deleted, and an unreadable entry it discarded stays discarded), and a change to the log made in another tab (the `storage` event, ignored when the stored log is the same as this tab last saw, since the one stored blob also holds Identify and the settings) replaces this tab's copy without a write.
  - If this tab has entries it could not save (a full store), it adds the other tab's entries to its list instead of replacing it, so nothing unsaved is lost.
  - An edit made in the same moment as such an event is still written.
  - Other settings are small single values saved as they change: the tab that saved last wins, which is fine for settings but is why the log needed the merge.
- **Delivery:** the deployed site is the normal build (`dist/`, section 5.13). The offline copy is a single `dist-offline/index.html` (`npm run build:offline`) that opens from `file://` and makes no network requests; it is the secondary target, kept for people who clone the repo. **File-origin risk:** whether `localStorage` persists across file locations and whether an inline worker runs from `file://` differ by browser; the first task is a spike in the user's browser. A local static server (for example `python3 -m http.server`) is the fallback.
- **Service worker (added 21 Dec 2026, tasks/archive/todo.md D2).** The deployed site registers `sw.js` so it opens offline after a first visit. It does not affect cue timing (it only changes how files load). It never runs from `file://`, in the dev server or in the offline build, and there is no install prompt or manifest. Pages come from the network first and fall back to the cache, so an online visit always gets the latest deploy. Hashed files come from the cache first. A new version installs in the background and waits until no tab uses the old one, so an open page (a running timer) is never swapped. The worker does not call `skipWaiting` or `clients.claim`, and a test checks that.

### 5.13 Deployment (added 21 Dec 2026)
- **Hosting:** Vercel, connected to the GitHub repo (Vite preset: `npm run build`, output `dist/`). A push to `main` deploys to production; other branches and PRs get preview URLs. The custom domain on a subdomain is a CNAME in the owner's DNS to the target Vercel shows, so no DNS move is needed.
- **Two builds, one source.** The default build is a normal site: hashed files in `dist/assets/` and the icons from `public/icons/` (favicon, 300px icon, apple-touch-icon). The offline build (`--mode offline`) inlines everything, skips `public/` and strips the icon links, so it stays one file with no dead requests.
- **Done, tracked in tasks/archive/todo.md:** the social share preview (Open Graph and Twitter card tags in `index.html`, D3), security headers in `vercel.json` (a Content-Security-Policy that allows this site, the Typekit stylesheet and fonts, and blob: workers, plus nosniff and a strict-origin-when-cross-origin referrer policy), cache headers in `vercel.json` (D1: one week and immutable for the hashed `/assets/*` files, one day for `/icons/*`, no-cache for `/sw.js`) and the service worker (D2, section 5.12). Nothing in the app depends on the host.

### 5.14 Run screen

#### Guided Run screen (the recommended way to use Variable Offset)

One tab, a five-step stepper, the same engine underneath:
1. **Plan**: name (keypad), gender, preferred starter, preferred clock, desired natures (5.4d); nothing else. Notes show what is locked in the game and when.
2. **Start**: big button; stopwatch counts up. The app never starts by itself. When the cue type makes sound, a line says "Sound cues are on. Bluetooth audio plays late, so use wired or built-in speakers." (the last point to change it: Start locks the other tabs). The Commit step's Details name the cues by what will happen: flashes, beeps, both, or ticks on the sweep bar.
3. **TID**: enter TID (and SID if known); the lookup panel lists matching frames; picking one sets `idFrame` and the SID. Frames later than the timer reads (plus 10s for a late Start) cannot be the TID just seen, so they sort last, are marked "later than the timer" and need "Use frame N anyway" with a notice (a soft guard, so a made-up TID still works). Without a typed Approx. frame, the rows the timer could have reached come first, nearest the timer. The frame column is headed "Time since power-on", since it is not the save's play time.

##### Step 4

**Target**: the scored list and path finder (section 5.4a).

- The step has two views (a local choice, not saved).

###### Views

- The **targets view** is the list for the current starter and clock.
- The **options view** is the alternatives table (section 5.4a).
- With a Low overall risk it opens on the targets, with a higher risk on the options, but only until a target has been picked in this Run (`settled` in the run state, cleared by changing the TID row and by New attempt or Start over).
- Changing the starter or clock (the Plan step's edit) also clears it and starts a fresh look at the new combination: it opens on the options when that combination's overall risk is not Low, on its targets otherwise (the options table's Use button still goes straight to that row's targets).
- After that, coming back through Pick a different target or Pick a later target opens on the targets, with the banner's "Other starters and clocks" link still there.

###### Changing and keeping choices

- If changing starter or clock clears a picked target, the step says "You changed the starter, so your picked target was cleared." ("the clock", or "the starter and clock" when both were changed; also announced) until another is picked.
- Coming back to the step with a target still picked ("change", or Pick a different target before committing) keeps it and its nature selected while it can still be reached.
- "change" on the TID step reopens the lookup with the current TID and SID filled in and that frame chosen.
- Abort and reopen also keep the species ticked in the Nudge panel, since those encounters already happened in the game.

###### Options view and targets view

- The options are fixed from the same snapshot as the list, so as the timer runs they do not reorder or change their best time.
- A row whose best target has passed is dimmed and says so in the Note column, and the "Update list" link under the table makes them again from the current time.
- The "Update list" link under the options table is always drawn and only invisible until needed.
- In the targets view a one-line header (same height as the options header, so both tables start at the same place) has "Targets" and the count at the left, and the Update list link (its space always reserved) and "Best target per" with its label beside it at the right, so the page does not shift either way.
- The options table has no height limit (at most 9 rows).
- The view the step opened on is kept too (it does not flip when the timer passes the last good target).
- In the options view clicking a row highlights it (the current choice is highlighted at first and marked "current choice" in the Note column), and one button under the table (pinned to the bottom of the window like the Target list's bar, with the explanation above the table) names it: "Keep Mudkip · XX:00" for the current row (shows its targets without a change) or "Use Torchic · XX:00" for another (changes the Plan, the rival's starter follows, and shows that row's targets).
- The rows hold no buttons.
- The targets view always has a "← Other starters and clocks" link at the right of the banner, which scores the other combinations on first click and opens the options.
- The options intro reads "Click a row, then Use it to change the Plan" (there is no sentence about Keep), and the "Update list" link does not wrap.

###### Nature

- **Nature.**
- A "Nature" choice (Any, or a nature) appears beside "Best target per" only when the path is Great and two or more shiny seeds each score Good or better by themselves at some play time.
- With a nature chosen the list holds only play times that reach that seed directly, the Risk column is for that seed alone (counting every option combination, not only the best nudge, which may land on another nature, and re-aims to that seed), and the choice is kept into the Run: the Nudge panel, a re-aim and the logged aim all look for a nudge to that seed (`want` in the Run state).
- The choice resets when the starter or clock changes, and the options table and the good-path verdict still use any shiny seed.

###### Spacing and row count

- Every target stays in the list, so the table keeps its height.
- A **Best target per** choice (1m, 30s default, 20s or Off, not saved, with an (i) on its label) splits the play time into fixed buckets of that length.
- The best row of each bucket (most shinies per minute, then the earliest) comes first in time order, then all the other rows in time order with dimmed text (no tag, and still pickable), so what is left out of the spread is still there.
- Off dims none.
- Buckets with no row are skipped.
- Until "Show all N targets" (in the bar under the table), the spaced rows and the too-close rows before them are all drawn, and the other (dimmed) rows fill up to 50 in all, because a long list (thousands when there is no good path) is slow to redraw five times a second.
- With Off every row counts as spaced, so only the 50 apply.
- All rows are drawn when the selected row lies beyond those.
- The table scrolls.
- Beside the choice a caption says "N targets", "N best of M targets" when the spacing dims some, or "Showing X of M targets" when only the 50-row limit hides some (with spacing Off).
- An (i) beside the count appears only when rows are not drawn, and says the list shows the first of them to keep the page smooth and that Show all, under the table, draws the rest.
- The dimming is explained in the tooltip on "Best target per".
- When no reachable target is within the "Hide targets with risk above" limit (passed play times do not count), a muted line above the table says so: "No target is within your Low risk limit, so all are listed." (with the level set).

###### List timing and unreachable targets

- **The list is made for 10 seconds ahead** (about the time to pick a row and press Use and Arm): a target counts as usable in it, and can be the default pick, only if it will still be usable 10 seconds from now, so a fresh list does not start with rows about to turn grey.
- A row inside that lead still shows its real state and can be picked by hand.
- **The list does not move while the timer runs:** which rows are listed and their order are fixed when the list is made (opening the step, or changing the starter, clock, spacing or view), and each row only changes where it stands.
- A row turns grey with "too close" when its lead time is positive but under the cue span plus the margin, and with "too late" when the cue time has passed (negative lead), each with its own tooltip and message under the table.
- Once a listed target has gone grey, an "Update list" link beside the count makes the list again from the current time.
- Targets already too close to be cued (less than the cue span plus a 3s margin ahead of the current elapsed time) are greyed with the reason.

###### Selecting a target and layout

- Clicking a row selects (highlights) it; the first usable row is selected by default, and the rows hold no buttons.
- The **bar under the table** has the primary button "Use 08m 37s 36F" (the time in the fixed-width font at the table's 13px, so its spaces are not too wide next to the word; it names the selected row, picks that play time and moves to Arm in one click, and is disabled when the row is too close or too late), then "Show all N targets" (when rows are not drawn), all on one line, with the reason when the selected row cannot be used on its own line below.
- The bar is pinned to the bottom of the window while the table is on screen, so the button is never scrolled away.
- The table is about 42% of the window tall (at least 220px, at most 400px) so the controls and the bar stay in view.
- The controls row, the table and the bar share a width of at most 860px (left-aligned, and so does the options table, so the edge does not move between the two views), so the count and Use stay near the data on a wide window; the columns share that width in set proportions, and below 800px the table scrolls sideways.

###### Window passed and late TID frame

- **Window passed.**
- When every play time in the Settings window is already behind the stopwatch (a long wait, for instance), the step shows a notice instead of the banner, the options and the list: the window has passed and its last cue time went by so long ago, the way on is Start over (a button in the notice, with no confirmation since the notice says the run is over), and to plan later play times the window is widened in Settings after starting over (the other tabs are locked while the stopwatch runs).
- It is a different case from a path below Great, where the window is still open but no target scores 95.
- If the TID frame is more than 30 minutes later than the timer reads the step says the TID frame may be wrong (it gives the frame's time after power-on, which does not change, says it is far later than the timer reads, and has no counting numbers, so the text does not reflow every tick).
- The test is on the frame, not on the first cue's distance, because the first cue also includes the window's play time (a late window would trip a cue test with a good TID).
- Numbers that change with the timer and sit inside a sentence (Elapsed in the step headers, the too close and too late messages, the late-frame message) use the fixed-width font, so the words after them do not move.
- The window in Settings is for the save's play time, and the step says so.

##### Step 5

**Arm**: shows the target as a play time and the time until the final cue and the Commit to target button.

- There is no frame adjustment before arming: the Bias setting covers a steady lag, and the armed view has no frame buttons: a move to another play time goes through the Nudge panel's re-submit, and Undo steps that back.
- The Frame and Offset (section 5.9) sit in a collapsed Details section, for checking against the Windows tool, because the app uses them itself and the log keeps them.
- Under the target line, the Commit to target button and a "Pick a different target" button (same size, secondary colour) share a row.
- The target line reads "final cue in 802.3s" (no full stop, so the changing digits do not shift anything after them), and a second line says to commit as early as you can (the Nudge happens while the timer runs).
- The top of the Details section says how many cues flash, how far apart, and that the last is at the target.
- Arming switches to the **armed view**.

#### Armed view

Tab bar dimmed and disabled; an always-visible **Pick a different target** (a plain secondary button, same label as the Commit step's; its tooltip says it goes back to the Target step with the stopwatch running and the TID kept); time remaining large, elapsed small, the target, the **sweep bar** (always shown; ticks at each cue and a line at the final cue), a read-only one-line character summary, and the **Nudge panel** (section 5.4a). The **countdown panel** (time remaining, elapsed, target and sweep bar) flashes only during the cue span (final cue in a different color); nothing else on the page flashes. The countdown can last many minutes.
##### After the target time

- After the target time the Run is **finished**: the pill reads DONE, Pick a different target goes, and the other tabs open again (they stay shut from Start until now).
- The card says "Done. Log this attempt" and Add to log makes a prefilled entry (section 5.11).
- Its one way out is **New attempt**, which resets the Run (as Start over does).
- If the attempt is not in the log yet it asks first ("This attempt isn't in the log yet. Start a new one anyway?", Yes, new attempt or Keep this attempt).
- Until the attempt is logged, a small text link under the buttons reads "Haven't saved yet? Pick a later target".
- It sends the `reopen` action: back to the Target step with the stopwatch (just the time of Start) and TID kept, tabs locked again, no limit on how often.
- It is hidden once the attempt is logged, so saved and not saved are two separate paths, and its line keeps its height so nothing moves.
- Once the attempt is logged, an "Identify the Jirachi →" button joins the row (after New attempt) and opens the Identify tab.
- It is not shown before logging, since Identify attaches to the logged attempt.
- The Done card stays when you visit another tab and come back.
- The last Run's TID, SID and aim are kept separately, so Identify and the Calculator still have them.

##### Text on screen

- The Done card reads "Target 08m 24s 00F · 3D60 · Modest" (or says there is no aimed seed for the species ticked).
- Under the countdown the line reads "elapsed 0:40.2 · target play time 07m 08s 45F · ECDD · Docile" and follows the species ticked.
- On the Run screen the Target row, once a target is picked, shows the shiny seeds and natures that play time can reach, as "7360 · Serious" (the seed actually aimed at depends on the species met).
- User-facing copy says "game options" and does not use the word Nudge.
- Only the Start title bar carries a timer.
- The Target title is blank until a target exists, then reads "07m 23s 05F · 7360 · Serious" (also after "change"), and is blank again after Pick a different target or Haven't saved yet.
- The Commit title has no summary.
- The Target step ends with "Play times here are for your game save's clock (using the default or your 7-15min window in Settings), not time since power-on."

##### Game Options card

- The Game Options card has one line above six equal boxes, "Check off Pokemon you encounter during the run (the first 3 are already counted by required battles):", with your starter, the rival starter and Poochyena checked and disabled, then the three usable ones, one column on phones.
- With no nudge and none of the three ticked (which may only mean none met yet), the card has no warning border and no table: "No options to set yet. Check off Pokemon as you meet them and this will update.", then "Back at the lab without meeting any of these three? Move your target N frames later, to (time), and set: (options)" with a plain Move target button.
- With no nudge and any of the three ticked, the card has the warning border and reads "This play time won't work with the Pokemon you met.", then "Move your target N frames later, to (time), then set: (options)" with a primary "Move target to (time)" button.
- When the aim has moved and no nudge exists, the Move target and Undo buttons share one row with "The aim was moved from ..." right after Undo, and no sentence about the cue span margin is shown (the nearest time is already limited to times that far ahead).
- Disabled checkboxes use the default cursor.
- Below the options table one paragraph says the options change as Pokemon are checked off (and that Identify uses them), to set the final options back at the lab before saving, and to save twice and choose yes at the overwrite prompt on the final cue.

## 6. Code style

Pure functions in `src/core`, no classes, no global state, explicit unsigned handling. Example of the expected style:

```ts
/** Fold a 32-bit sum to the 16-bit checksum (same as SeedSettings.fold). */
export const fold = (n: number): number => (((n >>> 16) + (n & 0xffff)) & 0xffff);

/** Wrapping 32-bit add of any number of terms. */
export const add32 = (...xs: number[]): number => xs.reduce((a, b) => (a + b) >>> 0, 0);

export function checksumAt(c: Character, frames: number): number {
  return fold(add32(nameWord(c), idWord(c), c.sid >>> 0, optionsWord(c),
                    starterWord(c), seenWord(c), clockWord(c), timeWord(c, frames)));
}
```

Conventions: `camelCase` functions, `PascalCase` types, file names kebab-case, 2-space indent, no default exports, no `any`, no magic numbers without a named constant and a comment pointing at the oracle. Comments say *why* (and cite the oracle), not what.

## 7. Testing strategy

1. **Golden (differential) tests.** `tools/golden` compiles the existing Swift sources with a small driver that prints JSON (checksums, shiny searches, Gen III frames, timer specs, flow numbers), and reads `Jirachi_Spreads.txt` for the identifier. `test/golden/*.json` is committed; `npm test` compares the TypeScript output exactly. Identifier: for **all 65,536 seeds**, PID, IVs and nature equal the spreads file (the native check found 0 differences).
2. **Property / brute-force tests.** The shiny search equals "check every frame" over the full range for several characters; the tuned search equals brute force over all 1440 variants on a short window; every result reproduces when its changes are applied; ordering invariants hold; the identifier's stat formula inverts (a seed's own stats at level L find that seed).
3. **Boundary tests.** Range ends inclusive (min and max exactly on a hit), clamping at 0 and 215,999, empty ranges, name length 0 and 7, TID/SID 0 and 65535, 32-bit wrap cases, timer limits at the exact edge, level 1 and 100, EV 252.
4. **Nature table test.** All 25 natures against the game table (Adamant +Atk -SpA, Naughty +Atk -SpD, Mild +SpA -Def, and so on).
5. **Mutation checks** on the core before sign-off (break the shiny threshold, PID halves, adjustment sign, sort key, range ends, stat formula, nature table; each must fail a test). Equivalent mutants are noted, not hidden.
6. **Scheduler tests with a fake clock.** Cue times, last cue exactly at the offset, Submit enable rules, Undo, "too close" detection in the Run screen.
7. **UI.** Component tests for the keypad, tables and Run flow; one browser run (Chrome DevTools or Playwright) to check each tab renders the reference scenario, no console errors, no network requests.
8. **Device checklist (manual, cannot be automated).** Cue timing measured on the user's real display with the capture setup; audio checked on the real output. The spec does not claim any latency number until this is done.

## 8. Boundaries

**Always**
- Run `npm test`, `npm run typecheck` and `npm run lint` before declaring a task done.
- Keep `src/core` free of DOM, timers and randomness.
- Cite the oracle (Swift file, spreads file or Python script) in a comment for every formula and constant.
- Report failing tests, skipped checks and unverified behavior plainly (the berry rule and the checksum model are unverified).
- Keep user data local; no network requests at runtime, apart from the Adobe Fonts stylesheet on the deployed site (the offline build makes none).

**Ask first**
- Adding any dependency beyond Preact, Vite, Vitest, TypeScript.
- Adding Playwright or installable mode (the service worker is built, section 5.12).
- Publishing the page anywhere other than the Vercel deployment (section 5.13) or a local file.
- Changing the constants' defaults or the log export format.
- Editing the native Swift apps (they are oracles).

**Never**
- Send any character, timer, log or usage data to a server, or add analytics.
- Auto-start or auto-arm a timer on the user's behalf.
- State a timing accuracy (ms or frames) that has not been measured on the real setup.
- Commit golden data that was not produced by the Swift apps and the original data files.
- Remove or weaken a failing test to get a green run.
- Add anything from the permanent exclusion list in section 1.

## 9. Success criteria

Reference character **R** (a fixed test case: the character of the owner's first attempt, not an app default; the app's defaults are the technique defaults in section 5.4a): name `ＺＺＺＧＧ`, boy, TID 17070, SID 2128, clock XX:00, Mudkip, Zigzagoon seen, options Fast / battle scene Off / Set / Stereo / L=A / frame type 2.

Calculator
- [ ] R at 8m02s27f gives **F500**; at 8m02s24f gives **F4FD**.
- [ ] Name `Ｊａｙ`, boy, TID/SID 0, XX:00, Treecko, default options (Mid, scene On, Shift, Mono, Normal, frame 1), play time 0 gives **25D9**.
- [ ] The results table has `2*range+1` rows (clamped), the shift-0 row is highlighted, find wraps in both directions.
- [ ] Seen-species identities (exact, from the model): for any character, adding Zigzagoon to the seen set gives the same checksum as raising the frame type by 8 steps (for frame types up to 12), and adding Wurmple gives the same as switching Sound from Mono to Stereo. Wingull is checked only through the brute-force tests below (it equals 4 frame-type steps except at a fold carry).

Shiny targets
- [ ] The nine shiny seeds equal the list in section 5.4 (the How it works card is titled "Shiny seeds" and says exactly 9 of the 65,536 possible Jirachi are shiny).
- [ ] R, current options, range 0 to 15 minutes (minute 15 included, so up to 15m59s59f): **16** matches, all F500, spaced **3599** frames, first at 0m02s35f, last at 15m02s20f, including 8m02s27f, 9m02s26f, 10m02s25f. (0 to 12 minutes gives 13.)
- [ ] R, tuned, range 5 to 8 minutes: **1,572** matches; the first four are `05m02s30f`, `06m02s29f`, `07m02s28f`, `08m02s27f` (no changes); the next is `05m02s06f` with `Frame type → 5`.
- [ ] R, tuned, range 0 to 59 minutes: **11,232** matches, in under 3s, UI responsive meanwhile.

Planner (section 5.4a)
- [ ] For several characters, `coverage(P)` equals a brute-force count over all 8 outcomes and all 1440 variants; the nudge returned for (P, outcome) reproduces: applying its option changes at P gives a shiny seed.
- [ ] The nudge for a play time and outcome does not depend on the character's starting options.
- [ ] The ranking is shinies per minute (score over 1 minute plus expected play time with the 30s re-aim penalty), then earlier play time, then a stable key; ties are deterministic.
- [ ] The path finder lists alternatives only when the preferred starter and clock have an overall risk above Low; the rival's starter follows the starter; all three clocks are considered; name and gender are never offered.
- [ ] `P'` search: the returned P' is the nearest play time with a nudge for the ticked outcome that is at least cue span + 3s ahead; none when none exists.
- [ ] A 7 to 15 minute planning window search finishes in under 3s in the browser with the UI responsive.

Gen III
- [ ] TID 17070 finds frame **4500**, SID **2128**. Frame 4413 gives TID 15456, SID 42066.

Run
- [ ] With `idFrame` 4500 and R at 8m02s27f (28947 frames): Frame **4413**, Offset **494042**; `73886 + 494042 = 567928`. For 9m02s26f the offset is 60,256 or 60,257ms larger.
- [ ] In the Run screen, after Arm the remaining time counts down to the target; targets already too close are greyed with a reason; Undo (shown in the Game Options panel once the aim has been moved) works; nothing starts or arms without a click.
- [ ] The Plan step holds only name, gender, starter, clock and desired natures; name and gender lock after the TID is entered; starter and clock lock when armed; the armed view keeps the dimmed tab bar and the sweep bar is visible in every armed state.
- [ ] In the armed view, ticking an encounter updates the Nudge list; a species ticked later changes it, and a line below the table says the options change as Pokemon are checked off.

Cues
- [ ] Visual cue scheduling error is at most half a display frame in a recorded test (from `requestAnimationFrame` timestamps), and a real-device measurement with the capture setup is recorded.
- [ ] A hidden tab or an interval below 334ms produces the specified warning.

Identifier and log
- [ ] For all 65,536 seeds, PID, IVs and nature equal `Jirachi_Spreads.txt`. Seed 2354 gives PID B1CB01F5, IVs 31/3/11/25/11/17, Mild.
- [ ] Level 5, Mild, stats 26/15/13/17/15/15, EVs 0: **54** candidates, **31** of them Salac (including 1720, 1C0C, 1F18, 2D3C); 2354 is among the 54 and is not Salac.
- [ ] Stats at level 5 of every one of those 54 seeds equal 26/15/13/17/15/15; at level 10 the five seeds 02F9, 1720, 1911, 1C0C, 1F18 have five distinct stat lines (42/25/23/29/26/25, 42/26/23/30/25/26, 42/26/22/29/25/25, 42/25/22/30/25/25, 42/25/22/29/26/26).
- [ ] A second observation at another level reduces candidates only to seeds matching both.
- [ ] An attempt round-trips through the log (save, reload, export, import).

Non-functional
- [ ] The offline build (`dist-offline/index.html`, until 21 Dec 2026 `dist/index.html`) is a single file, under 500KB, opens from `file://`, makes **zero** network requests (checked in browser dev tools).
- [ ] Settings and log persist across reloads in the user's browser from the chosen file location (the spike in section 5.12 result is recorded).
- [ ] Every control reachable by keyboard; readable in light and dark themes.
- [ ] `npm test`, `typecheck` and `lint` pass; the mutation list from section 7 was run and recorded.

**Not claimed by this spec:** that the checksum model matches the real game. The app shows no model status (section 5.11): the log's results are what tells.

## 10. Decisions and open questions

### Decided by the owner
| # | Decision |
|---|---|
| Hardware | Console plus capture card into the app's computer; delays handled by adjustment fields |
| Cues | Visual first, then audio (built, with a per-cue-type bias) |
| Hosting | Local first; deployed on Vercel since 21 Dec 2026, with the single-file build kept as `build:offline` |
| Timer rows | Single row |
| Identifier | In version 1 |
| Attempt log | In version 1 |
| Constants | Keep the sheet's values as defaults (-87, -20, 9726ms) |
| Starter frame | Dropped |
| Out forever | Gen IV/V, IGT, global hotkeys, EonTimer, starter frame |
| Navigation | Tabs; no accordion layout |
| Run screen | Stepper inside the Run tab; sweep bar always shown; armed view keeps the tabs, dimmed |
| Plan step | Name, gender, starter, clock only; encounters and options are not in Plan. Desired natures were added later (5.4d) |
| Encounters | Not assumed: every target is scored over all 8 outcomes (coverage); the player enters what was seen after the rival battle |
| Options | Fast / scene Off / Set / Stereo / L=A / frame type 10 at the start of a Run; the nudge sets all six at the end |
| Desktop | Desktop only for version 1 |
| Timers | No Timers tab: the manual Fixed Offset timer was removed (the Run is the only live path, and the cue test in Settings covers checking the cues). Also dropped: the advanced Variable Offset view and Save/Load of native timer files |
| Calculator | Character and Targets tabs merged into one "Calculator" tab with its own working copy; not part of the live run |
| Clock choices | Plan lists XX:00 / XX:01-59 / 00:00, in that order, with no notes in brackets; the path finder considers all three |

### Confirmed by the owner (second round)
- **Hosting and PWA:** single local file for version 1; no service worker. A PWA would not add delay or variance to the cues (it only changes how files are loaded) but needs https or localhost, risks stale versions, and is unnecessary offline because the single file already works offline. Revisit when deploying; keep the code free of `file://`-only assumptions. **Update (21 Dec 2026):** deployed. The deployed app is now the main target and the single file is the optional offline copy; a service worker for the deployed site was added later that day (tasks/archive/todo.md D2, section 5.12).
- **Variable Offset behavior:** guided **Run** screen as the only use (plan, start, TID lookup, target, arm), countdown shown as time remaining. The native count-up advanced view is dropped.
- **Framework:** Preact. SvelteKit is not suited to a `file://` single file; plain Svelte is equally capable, so Preact was chosen for familiarity and size. A local single file is the delivery target, and any framework can build to one.

### Defaults assumed (not yet answered; change any time)
- **D. Berry rule:** included as an optional filter (section 5.10). Later decision: no "unverified" badge in the UI; the rule is still unchecked and is recorded in the device checklist.
- **E. Identifier inputs:** up to two observations, with EVs; no stat-judge range input in version 1.
- **F. Log backup:** JSON export and import is the backup.
- **G. Run screen margin:** a target counts as reachable only if it is at least the cue span plus 3s ahead of the current elapsed time.

## 11. Milestones (as planned; all built, see `tasks/archive/todo.md` for the detailed tasks and status)

0. Spike: single-file build opening from `file://`, worker versus chunked search, `localStorage` persistence, `requestAnimationFrame` cue test in the user's browser.
1. Core in TypeScript plus golden data from Swift and the spreads file.
2. Calculator and results table UI.
3. Shiny targets.
4. Gen III lookup and shared state.
5. Planner (outcome coverage, nudge, path finder).
6. Visual cue (the cue test, now in Settings).
7. Run screen: Plan, Start, TID, Target, Arm, then armed view with Nudge (Variable Offset engine underneath).
8. Bias.
9. Jirachi identifier.
10. Attempt log.
11. Device checklist and mutation run.

## 12. History

What changed along the way. Current behavior is in the sections above.

### Spec drafts

Changes since draft 3: owner decisions on layout (tabs; Run is a stepper; sweep bar always shown; armed view keeps the tabs, dimmed), and a corrected description of the real run order (name and gender first, then clock, starter, rival battle and encounters, then options as a final "nudge"). New: a **Plan** step, a path finder over starter and clock, and a **Nudge** panel (section 5.4a). The Plan step no longer holds encounters or options.

Changes in draft 3 (since draft 2): owner confirmed single local file for version 1, the guided Run screen with time-remaining display, and Preact. Questions D to G were not answered; their defaults are assumed (section 10) and can be changed at any time.

### Removed features

- **Practice mode (removed)**: it measured press error against the page's own cue, which cannot see display, controller or Game Boy Player lag. Bias is set from the shift the Log shows instead.
- **No luck figure (22 Dec 2026).**
  - The status line used to carry a green "supported" tag and a tooltip with the chance of a hit by luck (`candidates * (2*window+1) / 65536`, under 5% to count).
  - It gated the Bias suggestion and was confusing, so the tag, the tooltip and the "widest window" text are gone.
  - The chance, `SUPPORT_LUCK`, `widestSupportedWindow` and the stored `supported` field are deleted.

### Hosting

Cloudflare Workers was tried first on 21 Dec 2026 and dropped: a Worker's custom domain needs the whole DNS zone on Cloudflare, and the domain's DNS stays at Route 53.
