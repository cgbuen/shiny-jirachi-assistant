# Verification (Task 22, draft)

Status of each SPEC section 9 criterion. **Met** has evidence named. **Unmet** is a gap in the app. **Unverified** needs a measurement or the real game. Draft written 21 Dec 2026 from the test names and code, before the browser pass. Nothing here has been confirmed against the real game (the SPEC does not claim it).

| # | Criterion (short) | Status | Evidence |
|---|---|---|---|
| 1 | R at 8m02s27f gives F500, at 8m02s24f F4FD | Met | `checksum.test.ts` "R at 8m02s27f is F500 and at 8m02s24f is F4FD" |
| 2 | Jay at 0 gives 25D9 | Met | `checksum.test.ts` "Jay with default options at 0 is 25D9" |
| 3 | Results table 2r+1 rows, shift 0 highlighted, find wraps | Met | `checksum.test.ts` "results has 2*range+1 rows...", `find.test.ts` "continues from the current row and wraps around in both directions". The highlight is not asserted by name, check in the browser pass |
| 4 | Seen-species identities | Met | `planner.test.ts` "Zigzagoon equals 8 frame-type steps... and Wurmple equals Sound Mono to Stereo", "Wingull adds 32..." |
| 5 | Nine shiny seeds equal the list | Met | `shiny.test.ts` "are the nine from the spec, computed not hard-coded" |
| 6 | R, current options, 0 to 15 min: 16 matches, spacing 3599 | Met | `shiny.test.ts` "R, current options" |
| 7 | R tuned 5 to 8 min: 1,572, first four, fifth Frame type 5 | Met | `shiny.test.ts` "R, tuned: 1,572 in 5 to 8min..." |
| 8 | R tuned 0 to 59: 11,232 in under 3s, UI responsive | Partly | The count is asserted (`shiny.test.ts`). The 3s and responsiveness are not measured. **Unverified** |
| 9 | coverage equals brute force, nudge reproduces a shiny seed | Met | `planner.test.ts` "scoreWindow equals brute force", "every returned nudge reproduces..." |
| 10 | Nudge does not depend on starting options | Met | `planner.test.ts` "the nudge for a play time is the same whatever the starting options" |
| 11 | Ranking coverage, time, stable key, deterministic | Met | `planner.test.ts` "orders coverage high, then earlier time...", "is deterministic whatever the input order" |
| 12 | Path finder rules (alternatives only when needed, rival, three clocks, 00:00 flagged, no name or gender) | Met | `pathfinder.test.ts` (rival, "never including the preferred one or varying name and gender"), `run-target.test.tsx` for the 00:00 flag |
| 13 | P' search nearest with cue span + 3s | Met | `planner.test.ts` "returns the nearest hit at or after notBefore...", `scheduler.test.ts` margin tests |
| 14 | 8 to 15 min planning search under 3s, UI responsive | Partly | `planner.test.ts` asserts under 3s for 5 to 15 min (wider). The worker keeps the UI responsive but that is not measured here. **Unverified** for responsiveness |
| 15 | TID 17070 is frame 4500 SID 2128, frame 4413 is 15456 and 42066 | Met | `gen3.test.ts` |
| 16 | Fixed 567928/73886/249918 accepted, last cue on the offset | Met | `scheduler.test.ts`, `timers-fixed.test.tsx` |
| 17 | Frame 4413 and Offset 494042, 9m02s26f differs by 60,256 or 60,257 | Met | `flowplan.test.ts` |
| 18 | Fixed timer validation per field | Met | `timerspec.test.ts` "has a specific message for each field..." |
| 19 | Run: countdown, greyed targets with reason, Undo and +/-, nothing starts on its own | Met | `run-target.test.tsx` "greys targets closer than...", `run-state.test.ts` "armedAdjust... Undo restores it", `armed-view` tests. "Nothing starts without a click" is by construction, not a test |
| 20 | Plan step holds four fields, name and gender lock after TID, starter and clock lock when armed, dimmed tab bar, sweep bar in every armed state | Met | `run-steps.test.tsx` (4 fields, lock after picking a row), `run-state.test.ts` lock rules. Sweep bar in every armed state: confirm in the browser pass |
| 21 | Ticking an encounter updates the Nudge list, stale warning | Met | `nudge-panel.test.tsx` "starts with nothing seen, and ticking a species...", "warns when a marked item no longer applies" |
| 22 | Cue error at most half a frame in a test, and a real-device measurement recorded | Partly | Test: `cues.test.ts` (30, 60, 120, 144 Hz style cases). Real-device: spike measurement is recorded (`tasks/spike.md`, 7.8ms max at 59.88Hz) but the capture-card measurement is **Unverified** (device checklist) |
| 23 | A hidden tab or an interval under 334ms gives the warning | **Unmet (half)** | The 334ms warning is Met (`cues.test.ts`, `cue-ui.test.tsx`). There is **no hidden-tab detection** in the code: no `visibilitychange` handler. The only text is "keep this window in front" in Practice and Cue test |
| 24 | Practice reports mean, SD, bias in ms and frames, Apply bias moves the Offset | Met | `practice.test.ts`, `practice.test.tsx` (now per cue type) |
| 25 | All 65,536 seeds equal Jirachi_Spreads.txt, seed 2354 | Met | `identify-gen.test.ts` |
| 26 | 54 candidates, 31 Salac, 2354 among them and not Salac | Met | `identify-search.test.ts` |
| 27 | Stats at level 5 and the five seeds at level 10 | Met | `identify-search.test.ts` "every candidate shows the same stats at level 5, and at level 10 the five seeds give five distinct lines" |
| 28 | Second observation keeps only seeds matching both | Met | `identify-search.test.ts` |
| 29 | Luck chance in a tooltip, 3.4% and 1.9% | Met | `identify-search.test.ts` (the formula), `identify-ui.test.tsx` (the tooltip, `data-testid="luck"`) |
| 30 | Log round trip: save, reload, export, import | Met | `attemptlog.test.ts` "round trips losslessly", `log-ui.test.tsx` "keeps the log across a reload", "Import merges a file..." |
| 31 | Single file under 500 KB, opens from file://, zero network | Partly | 238 KB now (was 156 KB at Task 21, the sounds are most of the growth). Zero network was checked at Task 21 and must be re-checked after the audio and rename changes. **Re-verify** |
| 32 | Settings and log persist across reloads from the chosen location | Met | `tasks/spike.md` (survives restart and a moved copy). The key was renamed and an old-key fallback was added, covered by `persist.test.ts` |
| 33 | Every control reachable by keyboard, light and dark themes | Partly | Checked at Task 21 in six tabs. There are now seven tabs and new controls (About, audio controls). **Re-verify** |
| 34 | test, typecheck, lint pass, mutation list run and recorded | Met | 623 tests, typecheck and lint clean, `tasks/mutation.md` (38 mutations, none uncaught). The mutation run predates the Identify rework and bias change. Re-run if you want it current |

Counts: 28 Met, 5 Partly (#8, #14, #22, #31, #33), 1 Unmet (#23, the hidden tab warning). What is left: the browser pass, the zero-network recheck, a decision on the hidden tab warning, and the measurements only you can make.
