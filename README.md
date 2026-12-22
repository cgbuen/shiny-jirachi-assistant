# Shiny Jirachi RNG Manipulation Assistant

A single-file, offline web page for getting a shiny WISHMKR Jirachi from the Pokemon Colosseum Bonus Disc into Ruby or Sapphire with a dead battery, without extracting the save. It plans the run, times the final save to the frame, and identifies the Jirachi afterwards. Generation III only. Background, required hardware and tips are on the page's About tab.

**Status:** the checksum model is not confirmed on hardware yet (no shiny so far). `tasks/device-checklist.md` lists what is still unmeasured.

## Open it

```
npm install
npm run build
open dist/index.html
```

`dist/` is not committed, so build first. The page works from `file://` with no network. If a browser blocks something there, run `npm run preview` and open the address it prints.

## Known limits

- Keep the tab in front and visible during a run. Browsers throttle hidden tabs.
- The final save press is still frame-perfect.
- The log is kept in this browser only. Use Export JSON in the Log tab for a backup.

## Developing

```
npm test             # unit, golden and property tests
npm run typecheck
npm run lint
npm run dev
```

Needs Node 22.12 or newer.

`SPEC.md` is the specification (it also explains the golden test data in `test/golden/`) and `tasks/` holds the plan, the criteria table (`verification.md`) and the device checklist.

## Licence

GPL-2.0-or-later, see `LICENSE` and `NOTICE`. Source: https://github.com/cgbuen/shiny-jirachi-assistant. Unofficial fan tool, not affiliated with Nintendo, Game Freak, Creatures or The Pokemon Company.
