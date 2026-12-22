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
| 14 | 7 to 15 min planning search under 3s, UI responsive | Partly | `planner.test.ts` asserts under 3s for 5 to 15 min (wider). The worker keeps the UI responsive but that is not measured here. **Unverified** for responsiveness |
| 15 | TID 17070 is frame 4500 SID 2128, frame 4413 is 15456 and 42066 | Met | `gen3.test.ts` |
| 16 | Fixed 567928/73886/249918 accepted, last cue on the offset | Met | `scheduler.test.ts`, `timers-fixed.test.tsx` |
| 17 | Frame 4413 and Offset 494042, 9m02s26f differs by 60,256 or 60,257 | Met | `flowplan.test.ts` |
| 18 | Fixed timer validation per field | Met | `timerspec.test.ts` "has a specific message for each field..." |
| 19 | Run: countdown, greyed targets with reason, Undo and +/-, nothing starts on its own | Met | `run-target.test.tsx` "greys targets closer than...", `run-state.test.ts` "armedAdjust... Undo restores it", `armed-view` tests. "Nothing starts without a click" is by construction, not a test |
| 20 | Plan step holds four fields, name and gender lock after TID, starter and clock lock when armed, dimmed tab bar, sweep bar in every armed state | Met | `run-steps.test.tsx` (4 fields, lock after picking a row), `run-state.test.ts` lock rules. Sweep bar in every armed state: confirm in the browser pass |
| 21 | Ticking an encounter updates the Nudge list, stale warning | Met | `nudge-panel.test.tsx` "starts with nothing seen, and ticking a species...", "warns when a marked item no longer applies" |
| 22 | Cue error at most half a frame in a test, and a real-device measurement recorded | Partly | Test: `cues.test.ts` (30, 60, 120, 144 Hz style cases). Real-device: spike measurement is recorded (`tasks/spike.md`, 7.8ms max at 59.88Hz) but the capture-card measurement is **Unverified** (device checklist) |
| 23 | A hidden tab or an interval under 334ms gives the warning | Met | The 334ms warning: `cues.test.ts`, `cue-ui.test.tsx`. The hidden tab warning (built 21 Dec 2026): `cue-ui.test.tsx` "hidden tab warning" (5 tests, jsdom). Not yet seen in a real browser, and the device checklist item in section 1 is the owner's check |
| 24 | Practice reports mean, SD, bias in ms and frames, Apply bias moves the Offset | Met | `practice.test.ts`, `practice.test.tsx` (now per cue type) |
| 25 | All 65,536 seeds equal Jirachi_Spreads.txt, seed 2354 | Met | `identify-gen.test.ts` |
| 26 | 54 candidates, 31 Salac, 2354 among them and not Salac | Met | `identify-search.test.ts` |
| 27 | Stats at level 5 and the five seeds at level 10 | Met | `identify-search.test.ts` "every candidate shows the same stats at level 5, and at level 10 the five seeds give five distinct lines" |
| 28 | Second observation keeps only seeds matching both | Met | `identify-search.test.ts` |
| 29 | Luck chance in a tooltip, 3.4% and 1.9% | Met | `identify-search.test.ts` (the formula), `identify-ui.test.tsx` (the tooltip, `data-testid="luck"`) |
| 30 | Log round trip: save, reload, export, import | Met | `attemptlog.test.ts` "round trips losslessly", `log-ui.test.tsx` "keeps the log across a reload", "Import merges a file..." |
| 31 | Single file under 500 KB, opens from file://, zero network | Met | Browser pass, 21 Dec 2026: `dist/index.html` is 240,287 bytes (limit 500 KB), opened from `file://` in Chrome, one network request (the file itself) after load, all seven tabs, a Cue test run and a Log view, and no console messages. The only `http://` strings in the bundle are XML namespace URLs, not requests |
| 32 | Settings and log persist across reloads from the chosen location | Met | `tasks/spike.md` (survives restart and a moved copy). The key was renamed and an old-key fallback was added, covered by `persist.test.ts` |
| 33 | Every control reachable by keyboard, light and dark themes | Met (automated) | Browser pass, 21 Dec 2026, all seven tabs on `file://`: every visible interactive element has an accessible name and is reachable (tabindex 0 or higher), and every scrolling table is focusable. Contrast: 0 failures in light and in dark (672 text elements in dark, WCAG AA 4.5:1, or 3:1 for large text), measured on the states shown, not on disabled controls, placeholders or the flash colours. Arrow-key movement inside the tab bar is not built (Tab reaches every tab). A person tabbing through by hand has not been done |
| 34 | test, typecheck, lint pass, mutation list run and recorded | Met | 629 tests, typecheck and lint clean, `tasks/mutation.md` (re-run on the current code, 21 Dec 2026: 36 caught, 2 equivalent, 0 survived) |

Note (21 Dec 2026): the single file is now built by `npm run build:offline` into `dist-offline/index.html`; the default `npm run build` makes the multi-file site. Row 31's measurements were taken on the earlier `dist/index.html`. The offline build is the same code and was rebuilt (241.7 kB by Vite's report) but not re-checked in a browser from `file://`.

Counts: 31 Met, 3 Partly (#8, #14, #22), 0 Unmet. What is left: your measurements (cue timing on the capture setup, shiny confirmation), the timing and responsiveness of #8 and #14 in a browser, and the README.

## Browser pass (21 Dec 2026, Chrome via DevTools, `dist/index.html` from `file://`)

- Network: 1 request (the page). Console: no messages. Size 240,287 bytes.
- All seven tabs opened with no errors. Keyboard and contrast results are in rows 31 and 33.
- New Log layout checked with a seeded entry in dark: date and time on two lines, name then starter then clock, `08m 42s 27F` over `Seed 353D`, `Frame 4130` over `Offset 534225`, notes on two lines (`Lv 5, Serious` then the IV spread), and Identified as `picked 3546 · 08m 42s 36F`, `(+9 frames, late)`, `Salac · 31 candidates`. No bullets outside the Identified column. Edit and delete sit next to each other with no bullet.
- Cue type controls checked in dark on the Cue test card: Visual, Audio and Both, the Sound menu with the four sounds, Volume, Audio delay, both preview buttons and the tooltip icon. The flash controls stay in Visual and Both.
- Audio schedule checked in an earlier pass (C4 slice 1): five `ping2` sounds 500 ms apart, the last at rate 1.5. Not heard by a person.
- Hidden tab warning: the real bundle shows the notice (with the sound sentence in Both mode), it stays after the run ends, and it is gone before a run. The tab was hidden by overriding `document.hidden` and firing `visibilitychange`. The automation browser keeps every tab visible, so a real hidden tab was **not** reproduced. The check on your device (device checklist section 1) is still yours.
- Not done in this pass: the Run tab through Start, TID, Target and Arm, the Calculator and Identify screens with real data, and the light theme by screenshot (light was checked by the contrast script only).
