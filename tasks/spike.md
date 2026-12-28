# Task 1 spike: `file://` behavior

Throwaway page: `spike/` (source), built with `npm run spike:build` to `dist-spike/index.html` (git-ignored). It tests three things from a single file opened by double-click. Status: **Complete.** Chrome automation results and the owner's own measurements are both recorded.

## Results so far (Chrome 159, macOS, driven through Chrome DevTools; not the owner's setup)

| Question | Result |
|---|---|
| Inline (Blob) worker from `file://` | **Works.** 300 M loop iterations: worker 466ms (page frame gap up to 33ms), chunked on the main thread in 8ms slices 664ms (frame gap up to 34ms). Chunked is about 1.4x slower and equally smooth at this load. |
| `localStorage` on `file://` | **Available, persists across a reload.** In Chrome every `file://` page shares one origin (`file://`): a copy of the page in another folder read the same value. So data survives moving or renaming the file, but any other local HTML file could read or overwrite our keys. Keys must be namespaced and versioned. Not yet tested: persistence after a full browser restart; Safari and Firefox. |
| `requestAnimationFrame` cue timing, 60s, 121 cues at 500ms | The automation Chrome drew at **30Hz** (median frame 33.3ms), so this is **not representative** of a real display. All 121 cues landed 11.3 to 11.4ms after the scheduled time (constant, because 500ms is a whole number of 33.3ms frames), inside the half-frame bound of 16.65ms: 0 cues beyond it, 0 dropped frames, tab visible throughout. |
| Network | The built app page (`dist/index.html`) made exactly one request (itself); no console messages. |

What the cue result does show: the scheduling rule (fire on the frame whose time is nearest the target) holds; with a fixed interval that divides evenly into the frame period the error is a constant, which the "cue latency" setting absorbs. With a 60Hz display the half-frame bound is 8.3ms.

## Owner's results (MacBook Air M4, Brave 1.101.66 on Chromium 159.0.8154.107, 1710x1107 built-in display, 60Hz, Low Power Mode off, no capture card in use during the tests)

| Question | Result |
|---|---|
| Blob worker and chunked search | Both printed `ok: true`. (The automation Chrome above ran on this same machine, so its timings, 466ms worker and 664ms chunked for 300 M iterations, apply.) |
| `localStorage` after quitting the browser fully | **Value still there.** |
| `localStorage` from a copy in another folder | **Same value** (shared `file://` origin, as seen in the automation run). |
| Display and cue timing, 60s, 121 cues | **59.88Hz** (median frame 16.7ms, largest 17.8ms, 0 frames over 1.5x the median). Cue error **mean 7.67ms, largest 7.8ms, 0 cues beyond half a frame (8.35ms)**. Tab visible throughout. |

Full-page background flash (the variant used in the app), 121 cues: median frame 16.7ms (59.88Hz), cue error **mean 7.09ms, largest 7.2ms**, 0 cues beyond half a frame (8.35ms), 0 frames over 1.5x the median, tab visible. So the full-page flash schedules as well as the small square; paint latency to the eye is still unmeasured and is what the latency setting covers. The capture card was not in use for any of the tests; the first run with it is part of Task 21's device checklist.

How to read the cue number (small-square run): the error was almost constant (7.67 to 7.8ms) because 500ms is exactly 30 frames at 60Hz, so every cue sits at the same position within a frame. That position depends on when Start was pressed relative to the display's refresh, so it differs from run to run and is uniformly spread over plus or minus half a frame (about 8.3ms at 60Hz, which is about half a game frame). It cannot be removed by the page, and the practice bias cannot cancel it because it changes every run. It is small next to human tapping variation, but it is the floor for scheduling error. This run happened to land near the worst case. The full-page flash was measured afterwards (see above).

## Final decisions

Since then: the chunked fallback was built after all (`src/worker/chunked-runner.ts`), and Practice was removed.

1. **Target search (Tasks 5a, 6, 7a):** write each search as a generator that yields progress, and run it in an inline Blob worker. The chunked main-thread fallback is **not built now**: the owner's browser is Chrome, where the worker works. Keeping the generator shape means a fallback is a small addition if another browser is ever used.
2. **Persistence:** namespaced, versioned `localStorage` key (`shiny-jirachi-assistant:v1`). It survives reloads, a full browser restart and moving the file, and the origin is shared by every local file. The log export stays the backup.
3. **Cue timing:** the page's scheduling error is bounded by half a display frame (8.3ms at 60Hz) and constant within a run. The cue latency setting and Practice cover the rest (display and capture-card latency, the player's tapping bias). The full-page flash variant was later measured on this display too (largest error 7.2ms). Task 21 repeats the measurement with the capture card in use.

## Provisional decisions made from the automation run (superseded by the final decisions above)

1. **Target search (Task 6, 5a, 7a):** write each search as a generator that yields progress. Run it to completion inside an inline Blob worker; if the worker cannot be created or errors, fall back to pulling the same generator in 8ms slices on the main thread. One implementation of the search, two thin runners. Chrome needs no fallback, but Safari and Firefox have not been tested.
2. **Persistence:** `localStorage` with a namespaced, versioned key (for example `shiny-jirachi-assistant:v1`). The log export remains the real backup. Because the origin is shared, store nothing the owner would not want another local page to read (nothing sensitive is stored).
3. **Cue timing:** the owner's measurement on the real display decides the default flash length and whether the latency setting needs a wider range.

## What the owner needs to run

1. Open `dist-spike/index.html` (inside the project folder) by double-clicking it, in **the browser you will use for real runs**, on **the monitor you will use** (not a different one).
2. Section 1: click "Run worker", then "Run chunked". Both should print `"ok": true`.
3. Section 2: click "Write value", reload the page (value should still be there). Quit the browser fully, reopen the file: is the value still there? Copy the file to another folder, open the copy: same value or not?
4. Section 3: click "Start 60s cue test" and keep the window in front and visible, no scrolling. If the strobing bothers you, tick "flash only a small square" first.
5. Copy the "Results" box at the bottom and paste it into the chat, together with the answers to step 3.

Also tell me: which browser (and version), whether the display is a 60Hz monitor, whether macOS Low Power Mode was on, and whether a capture-card preview window shares the screen.
