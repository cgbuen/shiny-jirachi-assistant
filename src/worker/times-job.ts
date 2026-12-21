import type { Character } from '../core/checksum';
import { playTimesSteps, type PlayTime } from '../core/identify';
import type { Running } from './job-runner';
import type { Progress } from '../core/planner';

/** The play times of some seeds for a character (Identify tab). */
export interface TimesJob { character: Character; seeds: number[]; tune: boolean; limitPerSeed: number; near?: number | undefined }

export type TimesRunner = (job: TimesJob, onProgress: (p: Progress) => void) => Running<PlayTime[]>;

export const runTimesJob = (j: TimesJob) => playTimesSteps(j.character, j.seeds, j.tune, j.limitPerSeed, j.near);
