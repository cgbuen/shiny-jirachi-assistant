# Device checklist

Things only the owner can measure or confirm, on the real console and capture setup. The app does not claim any latency number or any model result until these are filled in. Mark each line with the date and the number.

Status key: `[ ]` not done, `[x]` done (write the result after the dash).

## 1. Cue timing on the capture setup

The page schedules each cue to within half a display frame (about 8 ms at 60 Hz) by its own timestamps. That says nothing about the display and capture chain, so measure it.

- [ ] **Display delay.** Timers tab, Cue test: start a test next to the console output on the capture preview and compare when the panel flashes with when the capture shows the console cue (or use a phone camera at 240 fps pointed at the monitor and the capture window). Write the delay in ms here, enter it as "Display delay" in Settings (a positive number draws the flash earlier), and repeat until the flash and the reference line up.
  - Result: ____ ms (date ____)
- [ ] **Observed error per cue.** With the delay entered, run the Cue test with 5 beeps at 500 ms and read the "observed error" column.
  - Result: worst error ____ ms
- [ ] **Browser and display.** Browser and version, display refresh rate, wired or wireless display.
  - Result: ____
- [ ] **Hidden tab.** Start a Manual timer, switch to another tab for 10 s and come back. The page should warn that the tab was hidden. Confirm it does.
  - Result: ____

## 2. Practice and bias

- [ ] **Ten presses on the capture setup.** Timers tab, Practice: ten rounds with the Run's cue group, pressing Space on the final cue. Record the mean and the standard deviation.
  - Mean: ____ ms, SD: ____ ms, suggested bias: ____ frames
- [ ] **Apply bias and check.** Apply the bias, run ten more presses, and confirm the new mean is near zero.
  - Result: ____
- [ ] **Spread is small enough.** If the SD is above about 25 ms (one and a half frames) the bias cannot fix it. Note it here and decide whether the input path needs work.
  - Result: ____

## 3. A real Run, start to finish

- [ ] **Plan to Arm.** Run tab with the reference character (name, boy, XX:00, Mudkip): Start, read the TID, pick a target, Arm. Confirm Frame and Offset match what the Windows tool gives for the same play time (reference: play time 08m 02s 27F gives Frame 4413 and Offset 494042).
  - Result: ____
- [ ] **Nudge on a live run.** Tick the encounters actually met, set the options the Nudge asks for, mark them done, and confirm the target and the aimed seed make sense.
  - Result: ____
- [ ] **Save lands on the frame.** After the save, read the checksum with the Windows or macOS checksum tool (or the Calculator) and compare with the aimed seed.
  - Aimed seed ____, got ____, distance ____ frames
- [ ] **Done card.** Add the attempt to the log from the Done card and check it appears in the Log tab.
  - Result: ____

## 4. Model checks (these decide the "Model" label in the title bar)

The label stays Unconfirmed until an attempt aimed at one of the nine shiny seeds comes out shiny.

- [ ] **Checksum model.** One attempt whose aim seed is one of the nine and whose Jirachi is shiny (record it in the Log with the result "shiny").
  - Result: ____
- [ ] **Identify with real stats.** Enter the stats, nature and level of a real WISHMKR Jirachi in the Identify tab. The list should contain a seed within the near window of the aim. Record the candidates and the nearest distance.
  - Result: ____
- [ ] **Berry rule.** The Salac/Ganlon split comes from a forum post and is not checked against the game's code. Compare the berry of a real Jirachi with the berry the Identify tab gives for its seed.
  - Result: ____

## 5. Browser behaviours not covered by automated tests

- [ ] **Log download.** Export JSON from the Log tab and check the file lands in Downloads and imports back with "added 0".
  - Result: ____
- [ ] **Storage full or blocked.** In a private window (or with site data blocked) the app should show "log not saved" and keep working.
  - Result: ____
- [ ] **No worker.** Opened from `file://` Chrome blocks workers, so the page uses its inline worker or the chunked fallback. Check that the Target list still appears and the page stays responsive while it scores.
  - Result: ____

## Done so far (by the agent, not the owner)

- Cue scheduling error on a 59.9 Hz display from `file://`: 1.5 to 2.0 ms across 5 cues (Task 10). Capture setup not measured.
- Practice measured a press that was 40 ms late as +41.3 ms (Task 15). Owner's presses not measured.
- Page makes no network requests and opens from `file://` (Task 21).
