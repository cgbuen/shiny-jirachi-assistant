# Mutation results (Task 21)

Dated 21 Dec 2026. It predates `score.ts` and `risk.ts` and later changes to the planner and path finder, which have not been mutation tested. Some files and tests named below no longer exist.

Each line breaks one thing in `src/core` and runs the whole suite (`npm test`). "Caught" means at least one test fails. Method: apply one change, run the suite, restore the file. 38 mutations. After the fixes below, none is uncaught: 2 are equivalent and 4 needed a new test.

| Area | File | Result | First failing tests |
|---|---|---|---|
| shiny threshold | `src/core/shiny.ts` | EQUIVALENT (no seed has a value of exactly 8) | |
| shiny threshold (low) | `src/core/shiny.ts` | Tests 10 failed, 465 passed (475) | test/identify-gen.test.ts, test/planner.test.ts, test/shiny.test.ts |
| shiny OT TID | `src/core/shiny.ts` | EQUIVALENT (20043 and 20044 differ only in the low three bits) | |
| PID halves swapped | `src/core/shiny.ts` | caught by `PIDs and the shiny rule match the native code` (`test/shiny.test.ts`), re-run alone and in the full suite | |
| PID halves swapped (spread) | `src/core/jirachi.ts` | Tests 20 failed, 455 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| LCG constant | `src/core/jirachi.ts` | Tests 20 failed, 455 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| IV order (Spe/SpD) | `src/core/jirachi.ts` | Tests 19 failed, 456 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| IV source word | `src/core/jirachi.ts` | Tests 19 failed, 456 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| nature = pid % 25 | `src/core/jirachi.ts` | Tests 20 failed, 455 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| berry rule parity | `src/core/jirachi.ts` | Tests 10 failed, 465 passed (475) | test/identify-search.test.ts, test/identify-ui.test.tsx, test/shiny.test.ts |
| checksum fold | `src/core/checksum.ts` | Tests 24 failed, 451 passed (475) | test/checksum.test.ts, test/pathfinder.test.ts, test/planner.test.ts |
| MAX_FRAMES | `src/core/checksum.ts` | Tests 4 failed, 471 passed (475) | test/attemptlog.test.ts, test/checksum.test.ts, test/identify-search.test.ts |
| play time minutes clamp | `src/core/checksum.ts` | Tests 1 failed, 474 passed (475) | test/checksum.test.ts |
| offset adjustment sign | `src/core/flowplan.ts` | Tests 11 failed, 464 passed (475) | test/flowplan.test.ts, test/run-state.test.ts, test/run-target.test.tsx |
| bias sign | `src/core/flowplan.ts` | Tests 4 failed, 471 passed (475) | test/flowplan.test.ts, test/practice.test.ts, test/practice.test.tsx |
| frame adjustment sign | `src/core/flowplan.ts` | Tests 9 failed, 466 passed (475) | test/flowplan.test.ts, test/run-state.test.ts, test/run-target.test.tsx |
| offset extra delay | `src/core/flowplan.ts` | Tests 11 failed, 464 passed (475) | test/flowplan.test.ts, test/run-state.test.ts, test/run-target.test.tsx |
| rounding half away | `src/core/flowplan.ts` | Tests 1 failed, 474 passed (475) | test/flowplan.test.ts |
| rank sort: coverage | `src/core/planner.ts` | Tests 14 failed, 461 passed (475) | test/identify-ui.test.tsx, test/log-ui.test.tsx, test/nudge-panel.test.tsx |
| rank sort: worst | `src/core/planner.ts` | Tests 3 failed, 472 passed (475) | test/planner.test.ts |
| rank sort: frames | `src/core/planner.ts` | Tests 4 failed, 471 passed (475) | test/pathfinder.test.ts, test/planner.test.ts |
| range end (planner to) | `src/core/planner.ts` | survived. Test added, now caught: `the last play frame` in `test/planner.test.ts` | |
| range start (planner from) | `src/core/planner.ts` | survived the first run (the one failure was the flaky timeout). Test added, now caught: `range ends` in `test/planner.test.ts` | |
| nudge search limit | `src/core/planner.ts` | survived the first run (flaky timeout only). Test added, now caught: `range ends` in `test/planner.test.ts` | |
| path minimum coverage | `src/core/pathfinder.ts` | Tests 2 failed, 473 passed (475) | test/pathfinder.test.ts, test/settings.test.tsx |
| path earliest | `src/core/pathfinder.ts` | Tests 1 failed, 474 passed (475) | test/pathfinder.test.ts |
| stat formula HP +10 | `src/core/identify.ts` | Tests 19 failed, 456 passed (475) | test/identify-search.test.ts, test/identify-ui.test.tsx, test/log-ui.test.tsx |
| stat formula base | `src/core/identify.ts` | Tests 16 failed, 459 passed (475) | test/identify-search.test.ts, test/identify-ui.test.tsx, test/log-ui.test.tsx |
| stat formula EV/4 | `src/core/identify.ts` | Tests 1 failed, 474 passed (475) | test/identify-search.test.ts |
| nature +10% | `src/core/identify.ts` | Tests 4 failed, 471 passed (475) | test/identify-search.test.ts, test/identify-ui.test.tsx |
| nature -10% | `src/core/identify.ts` | Tests 2 failed, 473 passed (475) | test/identify-search.test.ts, test/shiny.test.ts |
| nature rounding | `src/core/identify.ts` | Tests 17 failed, 458 passed (475) | test/identify-search.test.ts, test/identify-ui.test.tsx, test/log-ui.test.tsx |
| nature table order | `src/core/natures.ts` | Tests 7 failed, 468 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/shiny.test.ts |
| nature raised index | `src/core/natures.ts` | Tests 22 failed, 453 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| nature boostable order | `src/core/natures.ts` | Tests 21 failed, 454 passed (475) | test/identify-gen.test.ts, test/identify-search.test.ts, test/identify-ui.test.tsx |
| seed distance wrap | `src/core/identify.ts` | Tests 2 failed, 473 passed (475) | test/identify-search.test.ts, test/shiny.test.ts |
| candidate match: all stats | `src/core/identify.ts` | Tests 15 failed, 460 passed (475) | test/identify-search.test.ts, test/identify-ui.test.tsx, test/log-ui.test.tsx |
| level range | `src/core/identify.ts` | survived the first run (flaky timeout only). Test added, now caught: `test/identify-search.test.ts` | |

## Survivors and equivalent mutants

- **Equivalent (2):** the shiny threshold `< 9` (no seed has a value of exactly 8) and the OT TID 20044 (20043 and 20044 differ only in the low three bits, and the rule only asks whether the value is below 8). Noted, not hidden.
- **Survived the first run, now caught (4):** the planner's last frame (`MAX_FRAMES`), its first frame (0), the nearest-nudge distance limit, and the identifier's level limit of 100. Each got a test and the mutation was re-applied to confirm the new test fails.

## A flaky test found on the way

`matches brute force (checksumAt)` in `test/shiny.test.ts` takes about 1s alone but timed out at the default 5s once or twice in a dozen full runs, because 31 workers share the machine. It now has a 60s timeout. Rows that listed only `test/shiny.test.ts` for an unrelated mutation (range start, nudge search limit, level range) were that timeout, not a real catch. Those three were re-run and found to survive, which is how the new tests came about.

## Re-run (21 Dec 2026, 629 tests)

The first run predates the Identify rework (time-based near check), the per-cue-type bias, the audio engine and the 100 frame window cap, so the same list was run again on the current code (38 mutations, one change at a time, whole suite, file restored after each).

- **36 caught, 2 equivalent, 0 survived.** The two equivalent ones are the same as before: shiny threshold `< 9` and OT TID 20044.
- **1 mutation was rewritten.** `rank sort: worst` no longer exists, because the planner now ranks by coverage and then frames only (`planner.ts`). That row is dropped. `rank sort: frames` now flips `a.frames - b.frames` after coverage and is caught by 8 tests in `test/pathfinder.test.ts`.
- **Every row with exactly 2 failures was checked by name.** In each, one failure was the real catch (for example `includes MAX_FRAMES itself when the range reaches past it`, `EVs add floor(EV / 4) to the IV term`, `validates the observation`) and the other was the flaky timeout below. So no row was counted as caught by a timeout alone.
- **Counts are higher** in most rows than in the first table because the suite grew from 475 to 629 tests, for example `PID halves swapped (spread)` 20 to 25 failures and `nature raised index` 22 to 38.

### Flaky test, second one

`returns the nearest hit at or after notBefore, matching a brute-force walk` in `test/planner.test.ts` takes about 1s alone but ran 5.3s in the mutated full runs (the machine was busy), so it failed at the default 5s in every row that had 2 failures. It now has a 60s timeout, like the `shiny.test.ts` one. A full clean run passed before and after.
