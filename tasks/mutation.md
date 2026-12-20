# Mutation results (Task 21)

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

`matches brute force (checksumAt)` in `test/shiny.test.ts` takes about 1 s alone but timed out at the default 5 s once or twice in a dozen full runs, because 31 workers share the machine. It now has a 60 s timeout. Rows that listed only `test/shiny.test.ts` for an unrelated mutation (range start, nudge search limit, level range) were that timeout, not a real catch. Those three were re-run and found to survive, which is how the new tests came about.
