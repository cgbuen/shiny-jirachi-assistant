import type { Attempt, Identification } from '../core/attemptlog';
import { newAttemptId } from '../core/attemptlog';
import type { Character } from '../core/checksum';
import type { PlanConstants } from '../core/flowplan';
import { outcomeFor } from '../core/nudge';
import { bestNudgeAt, type Technique } from '../core/planner';
import { applyVariant } from '../core/shiny';
import type { CueSettings } from '../cues/gating';
import { runCharacter, type RunCues, type RunState } from './run';

// Building log entries from the Run and the Identify tab, and attaching an identification to the attempt it
// belongs to. Pure, so it can be tested without the UI.

export interface Context {
  plan: PlanConstants;
  cue: CueSettings;
  runCues: RunCues;
  now: number;
  id?: string;
}

const cueSnapshot = (c: Context) => ({ interval: c.runCues.interval, beeps: c.runCues.beeps, flashMs: c.cue.flashMs, latencyMs: c.cue.latencyMs, noFlash: c.cue.noFlash });

/**
 * The entry for an armed Run: its character with the encounters ticked, the options the nudge asked for
 * (assumed set), the constants and cues in force, and the aim. Null before there is a TID or a target.
 * With no nudge for what was met there is no aimed seed, so `aim` is null.
 */
export function attemptFromRun(run: RunState, technique: Technique, ctx: Context): Attempt | null {
  if (run.id === null || run.target === null || run.engine === null) return null;
  const frames = run.target + run.engine.adjusted;
  const seen = { seenZigzagoon: run.seen.zigzagoon, seenWurmple: run.seen.wurmple, seenWingull: run.seen.wingull };
  const base: Character = { ...runCharacter(run), ...technique.baseline, ...seen };
  const nudge = bestNudgeAt(base, outcomeFor(run.seen), technique, frames);
  return {
    id: ctx.id ?? newAttemptId(ctx.now), at: new Date(ctx.now).toISOString(),
    character: nudge ? applyVariant(base, nudge.variant) : base,
    constants: ctx.plan, cues: cueSnapshot(ctx), idFrame: run.id.frame,
    aim: nudge ? { frames, seed: nudge.seed } : null,
    outcome: { shiny: null, notes: '' }, identification: null,
  };
}

/**
 * Put an identifier result on the newest attempt with the same aim that has none yet, or start a new entry
 * (from `fallback`, the Run's current character and constants) when there is none.
 */
export function attachIdentification(
  attempts: readonly Attempt[], found: Identification, aim: { frames: number; seed: number } | null, fallback: Attempt,
): { attempts: Attempt[]; id: string; attached: boolean } {
  if (aim !== null) {
    const target = [...attempts].reverse().find((a) => a.aim !== null && a.aim.frames === aim.frames && a.aim.seed === aim.seed && a.identification === null);
    if (target) return { attempts: attempts.map((a) => (a === target ? { ...a, identification: found } : a)), id: target.id, attached: true };
  }
  const entry: Attempt = { ...fallback, aim, identification: found };
  return { attempts: [...attempts, entry], id: entry.id, attached: false };
}

/** An entry for an identification with no matching attempt: the Run's character, constants and cues. */
export function standaloneAttempt(run: RunState, technique: Technique, ctx: Context): Attempt {
  const seen = { seenZigzagoon: run.seen.zigzagoon, seenWurmple: run.seen.wurmple, seenWingull: run.seen.wingull };
  return {
    id: ctx.id ?? newAttemptId(ctx.now), at: new Date(ctx.now).toISOString(),
    character: { ...runCharacter(run), ...technique.baseline, ...seen },
    constants: ctx.plan, cues: cueSnapshot(ctx), idFrame: run.id?.frame ?? null, aim: null,
    outcome: { shiny: null, notes: '' }, identification: null,
  };
}
