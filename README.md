# Shiny Jirachi RNG Manipulation Assistant

A single-file, offline web page that helps you get a shiny WISHMKR Jirachi from the Pokemon Colosseum Bonus Disc into Ruby or Sapphire when the cartridge battery is dead and you cannot extract the save.

The Jirachi's seed is the checksum of save block 0, and nine checksums give a shiny. The page plans a run, times the final save to the exact frame, and afterwards identifies which seed your Jirachi actually landed on. Generation III only.

**Status: not confirmed on hardware.** The checksum model predicts where a save lands (in five typed-name runs the Jirachi was 4 to 62 frames from the aim), but no run has been shiny yet. See `tasks/device-checklist.md` for what is still unmeasured.

## What you need

- A GameCube with a Game Boy Advance (or Game Boy Player or Game Boy Interface) and a link cable
- Pokemon Colosseum Bonus Disc (US)
- Pokemon Ruby or Sapphire with a dead battery
- A capture card, so the game video reaches the computer that runs this page
- A desktop browser. Chrome is the one tested.

## Open it

The built page is one file with no network use. Build it once, then open it.

```
npm install
npm run build
open dist/index.html
```

`dist/` is not committed, so build it first. After that you can copy `dist/index.html` anywhere and open it by double-clicking.

If a browser blocks something when opened from `file://` (storage or workers in some browsers), serve the folder instead:

```
npm run preview
```

and open the address it prints. The page works either way. Without a worker it falls back to searching in chunks on the main thread.

## How to use it

Run tab, in order:

1. **Plan.** Pick a name (type it with NEW NAME, preset names did not work), gender, starter and room clock.
2. **Start.** Power on the console and press Start in the same moment. Play the intro at normal speed.
3. **TID.** Read the TID from the trainer card. The page finds the frame and SID.
4. **Target.** Pick a target play time. The page offers other starter and clock choices if the plan has no good path.
5. **Arm.** The timer runs. After the rival battle, enter the wild encounters you actually had in the Nudge panel and set the game options it lists.

Press on the final cue, receive the Jirachi, then:

- **Identify** tab: enter the Jirachi's stats and nature to see which seed it came from and how close that was to the aim.
- **Log** tab: the attempt is saved from the Done card, with the result.

Other tabs: **Calculator** (what-if checksums and a plain target finder), **Timers** (a manual fixed timer and Practice, which measures your press error and suggests a bias), **Settings** (constants, cue type, display and audio delay) and **About** (background and the nine shiny seeds).

Cues can be visual, audio or both. Each cue type keeps its own bias.

## Known limits

- **Keep the tab in front and visible.** Browsers throttle hidden tabs and the page warns if it was hidden during a run.
- **No hotkeys.** The page only sees keys while it has focus, and there are no global hotkeys.
- **The final press is still frame-perfect.** The page removes the first frame-perfect step (landing on a chosen TID and SID), not the save.
- **Timing is calibrated on a route with 3 wild grass encounters.** A different count may shift timing, and a bias cannot fix an error that changes with the count.
- **Only straight minimal runs have been tried.** Nicknames, catches, blackouts, healing and shopping are untested.
- **Your log lives in this browser only.** Clearing site data, a private window or another browser loses it. Use Export JSON in the Log tab for a backup.
- **Cue timing on a real display and capture chain has not been measured.** The page schedules cues to within about 8 ms by its own clock. Display delay is yours to measure (device checklist, section 1).
- Bluetooth audio can add delay. Use the Audio delay setting or a wired output.

## Developing

```
npm test             # vitest run (unit, golden and property tests)
npm run test:watch
npm run typecheck    # tsc --noEmit
npm run lint
npm run build        # dist/index.html
npm run dev          # Vite dev server
```

Needs Node 22.12 or newer (Vitest requires it, developed on 24). The only runtime dependency is Preact.

### Golden data

`test/golden/*.json` holds expected values produced by the native Swift apps (`RSChecksum`, `PandoraMac`, `FlowTimerMac` in the parent folder) and by `Jirachi_Spreads.txt`. `npm test` compares the TypeScript output with them exactly. They are committed, so you do not need Swift to run the tests. Do not edit them by hand.

To regenerate them (macOS with `swiftc`, from the Xcode command line tools, and the native app folders next to this one):

```
npm run gen-golden                 # every driver
bash tools/golden/gen.sh checksum  # or just one: checksum, shiny, planner, deadbattery, flowplan
```

The Swift sources are compiled unmodified and are read-only references.

### Where things are

- `SPEC.md` is the specification, including the success criteria (section 9)
- `tasks/plan.md` and `tasks/todo.md` are the plan and task list
- `tasks/verification.md` maps each success criterion to its evidence
- `tasks/device-checklist.md` lists what only the owner can measure on the real console
- `src/core/` is the pure, tested logic. `src/ui/` is the screens, `src/cues/` the visual and audio cues, `src/state/` persistence.
- `design/wireframes/` has the screen layouts

## Licence

GPL-2.0-or-later, see `LICENSE`. Source: https://github.com/cgbuen/shiny-jirachi-assistant. `NOTICE` lists where the work comes from, the Preact licence, and one exception: the four beep sounds are FlowTimer's files, are not covered by the GPL grant, and have no licence that I could find.

This is an unofficial fan tool, not affiliated with Nintendo, Game Freak, Creatures or The Pokemon Company.
