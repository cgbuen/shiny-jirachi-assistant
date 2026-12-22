import { clampInt } from './u32';

// Gen III dead-battery lookup (SPEC 5.5). With a dead save battery the game seeds its generator with
// 0x5A0 at power-on. Frame j pairs two consecutive 16-bit outputs: the first is the SID, the second the TID,
// so a TID can be traced back to the frame it was generated at (and the SID with it). The generator is
// PokeRng (the same constants as the Jirachi PID): the next state is s * 0x41C64E6D + 0x6073 (mod 2^32).

export const DEAD_BATTERY_SEED = 0x5a0;
/** Highest frame the Variable Offset engine accepts (SPEC 5.6). Searches stop here. */
export const MAX_ID_FRAME = 16_776_959;
const DEFAULT_MAX_ID_FRAME = 20_000;

const next = (s: number): number => (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;

export interface IdRow { frame: number; tid: number; sid: number }

export interface Gen3Query {
  tid?: number | undefined;
  sid?: number | undefined;
  minFrame?: number | undefined;
  maxFrame?: number | undefined;
  /** Sort matches by closeness to this frame (then earlier first) instead of by frame. */
  nearFrame?: number | undefined;
  /** Stop after this many rows when neither TID nor SID is given. */
  maxRows?: number | undefined;
}

export interface Gen3Result { rows: IdRow[]; truncated: boolean }

/** The TID and SID produced at one frame. */
export function idsAtFrame(frame: number): IdRow {
  const j = clampInt(frame, 0, MAX_ID_FRAME);
  let s = DEAD_BATTERY_SEED;
  for (let i = 0; i < j + 1; i++) s = next(s);
  const sid = s >>> 16;
  s = next(s);
  return { frame: j, tid: s >>> 16, sid };
}

/**
 * Every frame in `[minFrame, maxFrame]` (inclusive, clamped to 0..MAX_ID_FRAME) whose TID and SID match the
 * given ones (each filter is optional). A TID can match several frames, so all of them are returned and none
 * is chosen for the caller. Order: by frame, or by closeness to `nearFrame` when given.
 */
export function searchGen3(q: Gen3Query): Gen3Result {
  const lo = clampInt(q.minFrame ?? 0, 0, MAX_ID_FRAME);
  const hi = clampInt(q.maxFrame ?? DEFAULT_MAX_ID_FRAME, 0, MAX_ID_FRAME);
  const filtered = q.tid !== undefined || q.sid !== undefined;
  const cap = Math.max(1, q.maxRows ?? 5000);
  const rows: IdRow[] = [];
  if (lo > hi) return { rows, truncated: false };
  let s = DEAD_BATTERY_SEED;
  for (let i = 0; i < lo; i++) s = next(s);
  s = next(s);
  let sid = s >>> 16;
  let truncated = false;
  for (let j = lo; j <= hi; j++) {
    s = next(s);
    const tid = s >>> 16;
    if ((q.tid === undefined || q.tid === tid) && (q.sid === undefined || q.sid === sid)) {
      if (!filtered && rows.length >= cap) { truncated = true; break; }
      rows.push({ frame: j, tid, sid });
    }
    sid = tid;
  }
  const near = q.nearFrame;
  if (near !== undefined) rows.sort((a, b) => Math.abs(a.frame - near) - Math.abs(b.frame - near) || a.frame - b.frame);
  return { rows, truncated };
}
