import type { Character } from '../core/checksum';
import type { ShinyTarget, SearchProgress } from '../core/shiny';

export interface SearchJob { character: Character; minFrames: number; maxFrames: number; tune: boolean }
export interface SearchResult { targets: ShinyTarget[]; totalMatches: number }

/** How many targets are sent back. The total count is always sent. */
export const LIST_LIMIT = 500;

export type ToWorker = SearchJob;
export type FromWorker =
  | { kind: 'progress'; progress: SearchProgress }
  | { kind: 'done'; result: SearchResult };

/** Starts a search. `done` resolves to null when cancelled and rejects on failure. */
export interface RunningSearch { done: Promise<SearchResult | null>; cancel(): void }
export type Runner = (job: SearchJob, onProgress: (p: SearchProgress) => void) => RunningSearch;
