# Project rules

## No space between a number and its unit

Write `100s`, `500ms`, `30fps`, `300px`, `500KB`, `8min`, `50%`. Never `100 s`.

This applies everywhere: UI text, code comments, test names, the spec, docs, task notes and wireframes. It covers separate elements too: `<span>{seconds}</span><small>s</small>`, with no space between them. Spelled-out words keep their space (`15 frames`, `3 seconds`).

`test/units.test.ts` fails when a spaced unit gets in.
