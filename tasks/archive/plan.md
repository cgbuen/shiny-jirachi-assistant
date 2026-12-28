# Implementation Plan: Shiny Jirachi RNG Manipulation Assistant (web app)

Archived on 27 Dec 2026. All of it is built.

Source of truth: [`../SPEC.md`](../../SPEC.md) (draft 4 plus later edits). Task details, acceptance criteria and verification steps are in [`todo.md`](todo.md). Status: **built; in final verification (see `../verification.md`).** The plan below is the original and was not rewritten after the build.

## Overview

Build a single-file, offline, Preact + TypeScript web app for the dead-battery Ruby/Sapphire WISHMKR Jirachi workflow: checksum calculator, shiny target finder, Gen III TID/SID lookup, a guided Run screen with a visual-cue timer (Variable Offset engine), a Jirachi identifier, practice/bias tools and an attempt log. Every number is checked against the existing native Swift apps and the original data files, which act as read-only oracles.

## Architecture decisions

- **Pure core, thin UI.** All arithmetic lives in `src/core` with no DOM, timers or randomness, so it can be tested exhaustively and reused unchanged by a worker. UI components only call it. *Why:* every earlier port was verified by differential testing; this keeps that possible.
- **Golden data from the Swift apps, committed.** `tools/golden` compiles the native sources with a small driver and emits JSON; TypeScript tests compare exactly. *Why:* it is the only defense against 32-bit and rounding drift that does not depend on the author's reading of the code. Needs macOS plus Swift only to regenerate, not to run tests.
- **Scheduler is a pure function over an injected clock.** The renderer (visual cue now, audio later) only consumes cue times. *Why:* timing logic is testable with a fake clock, and audio can be added without touching it.
- **Single `dist/index.html`, no network, no service worker.** *Why:* works from `file://` (owner's decision); PWA postponed. **Changed 21 Dec 2026:** the app is deployed, so `npm run build` is the normal multi-file site and the single file is `npm run build:offline` (`dist-offline/index.html`). Since then a service worker was added for the deployed site only (todo.md D2, SPEC 5.12); the offline file never registers one.
- **Run screen is the only live surface; the Variable Offset engine sits underneath with no separate screen.** *Why:* owner's decisions (time-remaining display, guided steps; advanced view and native timer files dropped).
- **Spike first.** `file://` behavior (worker, `localStorage`, `requestAnimationFrame`) decides the search strategy and persistence approach; it is cheap and removes the biggest unknown before the UI is built on it.
- **Nothing auto-starts or auto-arms**; every timer action is an explicit click.

## Dependency graph

```
T3a wireframes (no deps; gates T4, T6, T12, T13)
T0 scaffold ─┬─ T1 spike (file:// facts) ───────────────┐ (decides T6 search strategy)
             │                                           │
             └─ T2 golden tooling ── T3 core checksum ───┼─ T4 Calculator tab UI ──┐
                                        │                │                        │
                                        ├─ T5 core shiny ─┬────────── T6 Calculator target finder
                                        │   └─ T5a core planner (coverage, nudge) ─ T7a path finder (needs T7)
                                        ├─ T7 core gen3 ─────────┐                │
                                        ├─ T8 core flowplan+fixed validation ──┐         │
                                        │                               │         │
                                        │   T9 core scheduler ──────────┤         │
                                        │        │                      │         │
                                        │   T10 cue renderer            │         │
                                        │        │                      │         │
                                        │   T11 Timers tab (Fixed) ─────┘         │
                                        │        │                                │
                                        │   T12 Run: start + lookup ─ (T7) ───────┤
                                        │        │                                │
                                        │   T13 Run: target step + arm ── (T5a, T6, T7a, T8, T9, T12)
                                        │        │
                                        │   T13a armed view + Nudge ── (T5a, T10, T13)
                                        │        │
                                        │   T14 Settings
                                        │   T15 Practice + bias
                                        │
                                        ├─ T16 core identify I (generation, spreads golden, nature table)
                                        │        └─ T17 core identify II (stats, search, near-target)
                                        │                 └─ T18 Identify tab UI
                                        └─ T19 core attempt log ── T20 Log tab UI (hooks into T13, T18)
                                                                            │
                                                          T21 hardening ── T22 final verification
```

Core-only tasks T5, T7, T8, T16/T17 are independent after T3 and can run in parallel. UI tasks share state files and run sequentially.

## Phases

### Phase 0: Foundation and unknowns
- [x] T0 Scaffold and single-file build
- [x] T1 Spike: `file://` behavior in the owner's browser
- [x] T2 Golden tooling (Swift driver, `npm run gen-golden`)
- [x] T3 Core: checksum and name table

### Phase 1: Calculator
- [x] T3a Wireframes (owner approves layout before UI is built)
- [x] T4 Calculator tab: working copy, keypad, fields, big checksum, results table, find, copy

**Checkpoint 1:** `npm test`, `typecheck`, `lint`, `build` pass; reference character R gives F500 at 8m02s27f in the real page; zero network requests; persisted across reload. *Review with owner before continuing.*

### Phase 2: Targets and numbers
- [x] T5 Core: shiny seeds and target search
- [x] T5a Core: outcome coverage and nudge
- [x] T6 Calculator target finder
- [x] T7 Core: Gen III lookup
- [x] T7a Core: path finder (starter and clock)
- [x] T8 Core: Frame/Offset plan and Fixed timer validation

**Checkpoint 2:** all core modules golden-tested; Calculator target finder shows 16 / 1,572 / 11,232 for the reference cases; tuned full-range search under 3s with a responsive UI.

### Phase 3: Timer and Run screen
- [x] T9 Core: scheduler (cue times, submit rules, reachability)
- [x] T10 Visual cue renderer
- [x] T11 Timers tab: manual Fixed Offset timer (single row, no file I/O)
- [x] T12 Run screen part 1: Plan, Start, TID
- [x] T13 Run screen part 2: Target (coverage, alternatives) and Arm
- [x] T13a Armed view and Nudge panel, done prompt (nudge-panel.tsx, armed-view.tsx, nudge.ts, armed reducer actions)
- [x] T14 Settings (constants, cue, technique defaults)
- [x] T15 Practice mode and bias

**Checkpoint 3:** the full workflow runs end to end in a real browser for R (start, enter TID 17070, pick F500 target, arm, countdown, cue, done); fake-clock tests cover every timer rule; manual measurement of visual cue error recorded. *Review with owner; device checklist needs the owner's setup.*

### Phase 4: Identifier and log
- [x] T16 Core: Jirachi generation, spreads golden, nature table
- [x] T17 Core: stats, candidate search, near-target check
- [x] T18 Identify tab
- [x] T19 Core: attempt log and model status
- [x] T20 Log tab and hooks from Run and Identify

**Checkpoint 4:** identifier reproduces 54 / 31 candidates and the level-10 stat lines; log round-trips; banner states match the spec.

### Phase 5: Hardening and sign-off
- [ ] T21 Hardening: mutation run, keyboard/a11y, bundle size, zero-network check, device checklist document
- [ ] T22 Final verification against every success criterion in the spec, README

**Checkpoint: Complete.** All spec success criteria met or explicitly listed as unmet; owner reviews.

## Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Worker or `localStorage` do not work from `file://` in the owner's browser | High (search UX, persistence) | T1 spike before building on either; fallback is chunked main-thread search and a documented local-server mode |
| Visual cue error larger than assumed (display, capture setup, browser throttling) | High (the whole point) | Pure nearest-frame scheduler tested with simulated frames; real measurement in T10/T15/T21; latency offset and bias fields; the app never claims an accuracy it has not measured |
| Arithmetic drift in 32-bit wrap or rounding | High | Golden tests against Swift from T3 onward; boundary and property tests; mutation run in T21 |
| Golden tooling depends on macOS and Swift | Medium | Golden JSON is committed; tooling only needed to regenerate; documented |
| The checksum model has never matched a real hit | High (correctness of the whole technique) | Spec forbids claiming it; attempt log banner (T19/T20) says Unconfirmed until a shiny result is logged |
| Held-berry rule is from an unverified forum post | Low | Optional filter labelled "unverified" (default D); never used to hide results silently |
| Planner search costs about 8 times the plain target search (8 outcomes), 6 starter/clock combos on top | Medium (responsiveness) | Restrict to the planning window (5 to 15min); measure in T5a and T7a; chunk or worker per the T1 decision |
| The nudge relies on the unconfirmed checksum model (species differences are small constants that options can offset) | High (if wrong, the plan is wrong) | Search is exhaustive and does not rely on the offset identities; the Confirmed banner stays off until a real shiny result is logged |
| Task sizes creep (Run screen, cue renderer) | Medium | Run screen split into T12/T13; each task capped at about 5 files; re-split if a task exceeds that |
| Spreads file (about 65k rows) as test data | Low | Test reads `../Jirachi_Spreads.txt` read-only; a recorded digest guards against a missing or edited file |

## Open questions

None blocking. Defaults D to G in the spec are in effect until the owner changes them. T1's result may change T6's implementation; T21's device checklist needs the owner's real capture setup.
