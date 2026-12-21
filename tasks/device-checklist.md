# Device checklist

Things only the owner can measure or confirm, on the real console and capture setup. The app does not claim any latency number or any model result until these are filled in. Mark each line with the date and the number.

Status key: `[ ]` not done, `[x]` done (write the result after the dash).

## 1. Cue timing on the capture setup

The page schedules each cue to within half a display frame (about 8ms at 60Hz) by its own timestamps. That says nothing about the display and capture chain, so measure it.

- [ ] **Display delay.** Timers tab, Cue test: start a test next to the console output on the capture preview and compare when the panel flashes with when the capture shows the console cue (or use a phone camera at 240 fps pointed at the monitor and the capture window). Write the delay in ms here, enter it as "Display delay" in Settings (a positive number draws the flash earlier), and repeat until the flash and the reference line up.
  - Result: ____ ms (date ____)
- [ ] **Observed error per cue.** With the delay entered, run the Cue test with 5 beeps at 500ms and read the "observed error" column.
  - Result: worst error ____ ms
- [ ] **Browser and display.** Browser and version, display refresh rate, wired or wireless display.
  - Result: ____
- [ ] **Hidden tab.** Start a Manual timer, switch to another tab for 10s and come back. The page should warn that the tab was hidden. Confirm it does.
  - Result: ____

## 2. Practice and bias

- [ ] **Ten presses on the capture setup.** Timers tab, Practice: ten rounds with the Run's cue group, pressing Space on the final cue. Record the mean and the standard deviation.
  - Mean: ____ ms, SD: ____ ms, suggested bias: ____ frames
- [ ] **Apply bias and check.** Apply the bias, run ten more presses, and confirm the new mean is near zero.
  - Result: ____
- [ ] **Spread is small enough.** If the SD is above about 25ms (one and a half frames) the bias cannot fix it. Note it here and decide whether the input path needs work.
  - Result: ____

## 3. A real Run, start to finish

- [ ] **Plan to Arm.** Run tab with the reference character (name, boy, XX:00, Mudkip): Start, read the TID, pick a target, Arm. Confirm Frame and Offset match what the Windows tool gives for the same play time (reference: play time 08m 02s 27F gives Frame 4413 and Offset 494042).
  - Result: ____
- [ ] **Encounter count per run.** The default extra delay (9726 ms) was calibrated on a route with 3 wild grass encounters (from the YouTube guide's note). A run with more or fewer may need a different value, and the bias cannot fix an error that changes with the count. Write down how many wild encounters each run had (the Log keeps which species were seen, not how many), and put it in the attempt's notes. After a few runs, compare the count with the distance from the aim (section 6). For example, attempt 3 was +62 frames (about 1 s) late and its count was not recorded.
  - Result so far: not recorded for attempts 1 to 8. Record it from the next run.
- [x] **Nudge on a live run.** Tick the encounters actually met, set the options the Nudge asks for, mark them done, and confirm the target and the aimed seed make sense.
  - Result: used on every run in section 6. With the options set as listed, the typed-name runs identified with zero option changes.
- [x] **Save lands on the frame.** After the save, read the checksum with the Windows or macOS checksum tool (or the Calculator) and compare with the aimed seed. Read here from the Jirachi's stats with the Identify tab, not from a checksum tool.
  - Landed within 62 frames of the aim in all five typed-name runs (section 6): 7236 got 7338 (+62 frames), ECDD got ECE1 (+4), 7360 got 7288 (-20), 7236 got 7231 (-5), 353D got 3546 (+9). None was exactly on the aimed seed, so none was shiny.
- [x] **Done card.** Add the attempt to the log from the Done card and check it appears in the Log tab.
  - Result: works, used for every run in section 6. After the timer ends the other tabs open and the exit is "New attempt" (changed 21 Dec 2026).

## 4. Model checks

The app shows no model status. The model counts as confirmed once an attempt aimed at one of the nine shiny seeds comes out shiny and is in the Log.

- [ ] **Checksum model.** One attempt whose aim seed is one of the nine and whose Jirachi is shiny (record it in the Log with the result "shiny").
  - Result so far: no shiny yet. The model does predict where a save lands: in five typed-name runs the Jirachi's seed was 62, 4, 20, 5 and 9 frames from the aim (all non-shiny misses by timing, not by the model). Needs an exact frame.
- [x] **Identify with real stats.** Enter the stats, nature and level of a real WISHMKR Jirachi in the Identify tab. The list should contain a seed within the near window of the aim. Record the candidates and the nearest distance.
  - Result: yes for the five typed-name runs (a candidate with zero option changes within 62 frames of the aimed time, see section 6). Not for the three preset-name runs: no zero-change candidate was near the aim (24 and 34 candidates in attempts 1 and 4, attempt 2 had no consistent candidate).
- [ ] **Berry rule.** The Salac/Ganlon split comes from a forum post and is not checked against the game's code. Compare the berry of a real Jirachi with the berry the Identify tab gives for its seed.
  - Result so far: agrees in the 2 runs where the berry was read from the Jirachi (7338 Ganlon, ECE1 Ganlon), with no contradiction. The berry was not written down for the other runs, so read it from the summary screen next time. Keep this open until a few more are recorded.

## 5. Browser behaviours not covered by automated tests

- [ ] **Log download.** Export JSON from the Log tab and check the file lands in Downloads and imports back with "added 0".
  - Result: ____
- [ ] **Storage full or blocked.** In a private window (or with site data blocked) the app should show "log not saved" and keep working.
  - Result: ____
- [ ] **No worker.** Opened from `file://` Chrome blocks workers, so the page uses its inline worker or the chunked fallback. Check that the Target list still appears and the page stays responsive while it scores.
  - Result: ____

## 6. Hardware attempts (owner, 20 and 21 Dec 2026)

Taken from the app's Log and Identify screens. Distance is the play time of the identified seed minus the aimed play time in frames (positive is late). "Typed" means the name ZZZGG was typed on the keyboard screen. "Preset" means the default name SEAN was picked. Anything not recorded is marked "not recorded".

| # | Name | Clock | Aim | Result | Zero-change candidate near the aim |
|---|---|---|---|---|---|
| 1 | preset | XX:01-59 | 353D at 08m37s01F | Lax Salac Lv5, 26/16/17/15/14/15 | none (24 candidates, none reachable or near) |
| 2 | preset | XX:00 | 353D at 08m57s00F | Timid Ganlon, 26/13/16/16/16/16 | none. A stray yes/no input happened during the run |
| 3 | typed | XX:00 | 7236 at 08m03s00F | Hasty Ganlon, 26/15/14/15/15/16 | **7338, +62 frames** (08m04s02F), Ganlon matches |
| 4 | preset | XX:00 | 7236 at 08m31s01F | Relaxed Ganlon, 26/16/16/15/16/13 | none (34 candidates, only 73B6 near at +68, Salac, one option change). Judged a dirty run |
| 5 | typed | XX:00 | ECDD at 08m02s03F | Mild Ganlon, 25/16/13/17/16/15 | **ECE1, +4 frames** (08m02s07F), Ganlon matches |
| 6 | typed | XX:00 | 7360 at 08m37s03F | not shiny, note "early" | **7288, -20 frames** (08m36s43F), 51 candidates |
| 7 | typed | XX:01-59 | 7236 at 08m25s59F | Quiet Salac, 25/15/16/16/15/13, not shiny | **7231, -5 frames** (08m25s54F), 47 candidates |
| 8 | typed | XX:01-59 | 353D at 08m42s44F | Serious Salac Lv5, 25/15/16/16/15/15, not shiny | **3546, +9 frames** (08m42s53F), 31 candidates |

Attempt 5 used TID 6043 / SID 11071 (Frame 3665, Offset 493640). Attempt 6 used Frame 4085 / Offset 528800. Attempt 7 used Frame 4397 / Offset 517683. Attempt 8 used Frame 4130 / Offset 534509. Other TIDs are in the app's log. The attempt 5 log entry was lost to the two-tab bug below, so it is only known from the owner's screenshots.

What this shows:
- **The model works for typed names.** All five typed-name attempts (3, 5, 6, 7, 8) gave a zero-change candidate within 62, 4, 20, 5 and 9 frames of the aim.
- **Preset names did not match.** Attempts 1, 2 and 4 used the preset name SEAN and none gave a consistent zero-change candidate near the aim. Attempt 2 also had a stray input, so it proves less. Cause not known. Both ways of choosing a name should store the same bytes, so this needs an explanation. Use typed names from now on.
- **Both clock buckets with a hit.** XX:00 (attempts 3, 5, 6) and XX:01-59 (attempts 7 and 8, attempt 7 was the first hardware evidence for it). The 00:00 clock is still untested on hardware.
- **Press timing.** Distances were +62, +4, -20, -5 and +9 frames, with no consistent direction (mean about +10, or about -3 without the +62). The spread is wide, so a Bias set now would be a guess. Once a few more typed runs are in, set it to minus the average and ignore one-offs such as the +62.
- **Berry.** Ganlon matched the in-game berry in attempts 3 and 5. Not recorded for the others.
- **Two tabs.** The attempt logged at 11:29 PM (attempt 5) went missing because two tabs of the app were open and the second overwrote the first. Fixed on 21 Dec 2026 so the log merges on write and follows other tabs.

## Done so far (by the agent, not the owner)

- Cue scheduling error on a 59.9Hz display from `file://`: 1.5 to 2.0ms across 5 cues (Task 10). Capture setup not measured.
- Practice measured a press that was 40ms late as +41.3ms (Task 15). Owner's presses not measured.
- Page makes no network requests and opens from `file://` (Task 21).
- Multi-tab log fix checked in a real browser with two `file://` pages: an entry added in one tab survives a write from the other (21 Dec 2026). The newer Identify near-aim check by play time and the Done-state changes have unit tests but were not run in a real browser by the agent.
