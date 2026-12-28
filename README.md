# Shiny Jirachi RNG Manipulation Assistant

A web app for getting a shiny WISHMKR Jirachi from the Pokemon Colosseum Bonus Disc into Ruby or Sapphire with a dead battery, without extracting the save. It plans the run, times the final save to the frame, and identifies the Jirachi afterwards.

## Offline copy

To run it with no network (for example from a cloned repo), build the single-file version:

```
npm install
npm run build:offline
open dist-offline/index.html
```

`dist-offline/` is not committed, so build first. The page works from `file://`. If a browser blocks something there, run `npm run preview` after a normal build and open the address it prints.

`npm run build` makes the normal multi-file site in `dist/`, which is what gets deployed. That site also opens offline after one visit (a service worker caches it). The offline file does not use one.

## Known limits

- The final save press is still frame-perfect. The app removes only the TID/SID step that other guides need.
- Keep the tab in front and visible during a run as browsers may throttle hidden tabs.
- The log is kept in the browser only. Use Export JSON in the Log tab for a backup.
- Accessibility aims for WCAG 2.2 AA. The stopwatch and cues are not read out, since they are timed for watching the game.

## Developing

```
npm test             # unit, golden, and property tests
npm run typecheck
npm run lint
npm run dev
```

Needs Node 22.12 or newer.

`SPEC.md` is the specification (it also explains the golden test data in `test/golden/`) and `tasks/` holds the open items, the criteria table (`verification.md`), the device checklist and the archived plan.

## License

GPL-2.0-or-later, see `LICENSE` and `NOTICE`. The artwork (`src/assets/` and `public/icons/`) is by cgbuen and is licensed separately under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/), for the drawings only. Source: https://github.com/cgbuen/shiny-jirachi-assistant. Unofficial fan tool, not affiliated with Nintendo, Game Freak, Creatures Inc., or The Pokemon Company.
