import type { AimedFor } from './identify';
import type { Attempt, DerivedOutcome, Identification } from '../core/attemptlog';
import { newAttemptId } from '../core/attemptlog';
import type { Character } from '../core/checksum';
import type { IdRow } from '../core/gen3';
import type { PlanConstants } from '../core/flowplan';
import { outcomeFor, type Seen } from '../core/nudge';
import { bestNudgeAt } from '../core/planner';
import type { OptionVariant } from '../core/shiny';
import { applyVariant } from '../core/shiny';
import type { CueSettings } from '../cues/gating';
import { runCharacter, type RunCues, type RunState } from './run';
import { aimWant } from './run-aim';

// Building log entries from the Run and the Identify tab, and attaching an identification to the attempt it
// belongs to. Pure, so it can be tested without the UI.

export interface Context {
  plan: PlanConstants;
  cue: CueSettings;
  runCues: RunCues;
  now: number;
  id?: string;
}

const cueSnapshot = (c: Context) => ({ interval: c.runCues.interval, beeps: c.runCues.beeps, flashMs: c.cue.flashMs, latencyMs: c.cue.latencyMs, noFlash: c.cue.noFlash, mode: c.cue.mode, audioLatencyMs: c.cue.audioLatencyMs });

/**
 * The entry for an armed Run: its character with the encounters ticked, the options the nudge asked for
 * (assumed set), the constants and cues in force, and the aim. Null before there is a TID or a target.
 * With no nudge for what was met there is no aimed seed, so `aim` is null and the options are the Run's starting ones.
 */
export function attemptFromRun(run: RunState, ctx: Context): Attempt | null {
  if (run.id === null || run.target === null || run.engine === null) return null;
  const frames = run.target;
  const seen = { seenZigzagoon: run.seen.zigzagoon, seenWurmple: run.seen.wurmple, seenWingull: run.seen.wingull };
  const base: Character = { ...runCharacter(run), ...seen };
  const nudge = bestNudgeAt(base, outcomeFor(run.seen), frames, aimWant(run));
  return {
    id: ctx.id ?? newAttemptId(ctx.now), at: new Date(ctx.now).toISOString(),
    character: nudge ? applyVariant(base, nudge.variant) : base,
    constants: ctx.plan, cues: cueSnapshot(ctx), idFrame: run.id.frame,
    aim: nudge ? { frames, seed: nudge.seed } : null,
    outcome: { shiny: null, notes: '' }, identification: null,
  };
}

/** An identification attaches only to an attempt made this recently. A Run and its Identify are minutes apart. */
export const ATTACH_WINDOW_MS = 24 * 3600 * 1000;

/**
 * Put an identifier result on the newest attempt with the same aim that has none yet and was made in the last
 * `ATTACH_WINDOW_MS` (measured to the new entry's own time), or start a new entry (from `fallback`, the Run's
 * current character and constants) when there is none. An old entry with the same target is never touched.
 */
export function attachIdentification(
  attempts: readonly Attempt[], found: Identification, aim: { frames: number; seed: number } | null, fallback: Attempt, derived?: DerivedOutcome,
): { attempts: Attempt[]; id: string; attached: boolean } {
  // What the player already set is never replaced: only a pending result and empty notes are filled in.
  const outcome = (o: Attempt['outcome']): Attempt['outcome'] =>
    ({ shiny: o.shiny ?? derived?.shiny ?? null, notes: o.notes === '' ? derived?.notes ?? '' : o.notes });
  if (aim !== null) {
    const now = Date.parse(fallback.at);
    // A time that cannot be read, or one in the future (the clock moved), is treated as not too old.
    const recent = (a: Attempt) => { const t = Date.parse(a.at); return Number.isNaN(now) || Number.isNaN(t) ? false : now - t <= ATTACH_WINDOW_MS; };
    const target = [...attempts].reverse().find((a) => a.aim !== null && a.aim.frames === aim.frames && a.aim.seed === aim.seed && a.identification === null && recent(a));
    if (target) return { attempts: attempts.map((a) => (a === target ? { ...a, identification: found, outcome: outcome(a.outcome) } : a)), id: target.id, attached: true };
  }
  const entry: Attempt = { ...fallback, aim, identification: found, outcome: outcome(fallback.outcome) };
  return { attempts: [...attempts, entry], id: entry.id, attached: false };
}

/**
 * An entry for an identification with no matching attempt: the Run's character, constants and cues, with the options
 * and encounters of the last aimed target when there is one. `ids` are the TID, SID and frame to record. They default
 * to the live Run's, but after a Run is reset the Identify tab still uses the remembered ones, so the caller passes those.
 */
export function standaloneAttempt(run: RunState, ctx: Context, aimed: { options: OptionVariant; seen: Seen; who?: AimedFor | undefined } | null = null, ids: IdRow | null = run.id): Attempt {
  const from = aimed?.seen ?? run.seen;
  const seen = { seenZigzagoon: from.zigzagoon, seenWurmple: from.wurmple, seenWingull: from.wingull };
  // Who the aim was made for wins over the live Run, which may be a later one that was left unfinished.
  const who = aimed?.who;
  const id = who ?? ids;
  const identity = who ? { name: who.name, gender: who.gender, starter: who.starter, clock: who.clock } : {};
  return {
    id: ctx.id ?? newAttemptId(ctx.now), at: new Date(ctx.now).toISOString(),
    character: { ...runCharacter(run), ...identity, tid: id?.tid ?? 0, sid: id?.sid ?? 0, ...(aimed?.options ?? {}), ...seen },
    constants: ctx.plan, cues: cueSnapshot(ctx), idFrame: id?.frame ?? null, aim: null,
    outcome: { shiny: null, notes: '' }, identification: null,
  };
}
