# Verification

Status of each SPEC section 9 criterion, redone on 27 Dec 2026 against the current spec and tests. **Met** has evidence named. **Partly** has a part that is not measured, or a criterion that no longer matches the app. **Unmet** is a gap. Nothing here has been confirmed against the real game (the SPEC does not claim it).

Checked on 27 Dec 2026: `npm test` (859 tests), `typecheck` and `lint` pass, and `npm run build:offline` was run. No browser pass was done this time: browser results below are dated 21 Dec 2026 and the UI has changed since.

| # | Criterion (short) | Status | Evidence |
|---|---|---|---|
| 1 | R at 8m02s27f gives F500, at 8m02s24f F4FD | Met | `checksum.test.ts` |
| 2 | Jay at 0 gives 25D9 | Met | `checksum.test.ts` |
| 3 | Results table 2r+1 rows, shift 0 highlighted, find wraps | Met | `checksum.test.ts`, `find.test.ts`. The highlight is not asserted by name |
| 4 | Seen-species identities | Met | `planner.test.ts` "exact species identities" |
| 5 | Nine shiny seeds equal the list | Met | `shiny.test.ts`. The criterion says "About card", but the card is on How it works |
| 6 | R, current options, 0 to 15min: 16 matches | Met | `shiny.test.ts` "R, current options" |
| 7 | R tuned 5 to 8min: 1,572 matches | Met | `shiny.test.ts` "R, tuned" |
| 8 | R tuned 0 to 59min: 11,232 in under 3s, UI responsive | Partly | The count is tested. In Chrome on 21 Dec it took 0.31s with no long tasks (`archive/todo.md`, Task 6). Not repeated |
| 9 | Coverage equals brute force, the nudge reproduces | Met | `planner.test.ts` |
| 10 | Nudge does not depend on starting options | Met | `planner.test.ts` |
| 11 | Ranking: shinies per minute, then earlier, deterministic | Met | `score.test.ts` "ranking", `planner.test.ts` "masks and ranking" |
| 12 | Path finder rules | Partly | `pathfinder.test.ts`, `run-target.test.tsx` "what gets scored". **The criterion says 00:00 is flagged as hard to set, and the app shows no such note** (`run-target.test.tsx` asserts that it does not) |
| 13 | P' is the nearest play time at least cue span + 3s ahead | Met | `planner.test.ts` "nearest play time with a nudge", `run-state.test.ts` |
| 14 | 7 to 15min planning search under 3s, UI responsive | Partly | `planner.test.ts` asserts under 3s for 5 to 15min. Responsiveness is not measured |
| 15 | TID 17070 is frame 4500, frame 4413 is 15456 | Met | `gen3.test.ts` |
| 16 | Frame 4413, Offset 494042, 567928 | Met | `flowplan.test.ts`, `run-state.test.ts` |
| 17 | Run: countdown, greyed targets, Undo, nothing starts on its own | Met | `run-target.test.tsx`, `run-state.test.ts`, `nudge-panel.test.tsx` |
| 18 | Plan step fields, locks, dimmed tabs, sweep bar | Met | `run-steps.test.tsx`, `run-state.test.ts`. The criterion does not list desired natures, which the Plan step also holds |
| 19 | Ticking an encounter updates the Nudge list | Met | `nudge-panel.test.tsx`. The "note" is the line saying the options change as Pokemon are checked off, not a warning to check again |
| 20 | Cue error at most half a frame, and a real-device measurement | Partly | `cues.test.ts`, and `spike.md` (7.8ms largest at 59.88Hz). **The capture setup is not measured** (device checklist section 1) |
| 21 | Hidden tab and interval under 334ms warnings | Met | `cue-ui.test.tsx`, `cues.test.ts` |
| 22 | All 65,536 seeds equal `Jirachi_Spreads.txt` | Met | `identify-gen.test.ts` |
| 23 | 54 candidates, 31 Salac | Met | `identify-search.test.ts` |
| 24 | Stats at level 5 and level 10 | Met | `identify-search.test.ts` |
| 25 | A second observation narrows | Met | `identify-search.test.ts` |
| 26 | An attempt round-trips through the log | Met | `attemptlog.test.ts`, `log-ui.test.tsx` |
| 27 | Offline build: single file, under 500KB, `file://`, zero requests | **Unmet** | **514,746 bytes, over 500KB.** It was 240,287 bytes on 21 Dec. A likely cause is `src/assets/hero.png` (166KB, inlined), not confirmed. Zero requests was last checked on 21 Dec |
| 28 | Settings and log persist across reloads | Met | `spike.md`, `persist.test.ts` |
| 29 | Keyboard reachable, light and dark themes | Met (automated) | `contrast.test.ts`, `tab-keys.test.tsx`, browser pass of 21 Dec, Lighthouse (`archive/todo.md`, W11). No VoiceOver pass |
| 30 | test, typecheck, lint pass, mutation list recorded | Met | Run on 27 Dec. `mutation.md` was run on older code |

Counts: 25 Met, 4 Partly (#8, #12, #14, #20), 1 Unmet (#27).

## Not covered by section 9

These have tests but no success criterion: desired natures (`desired.test.ts`, `desired-ui.test.tsx`), and the risk level and score (`risk.test.ts`, `score.test.ts`).
