import TimesWorker from './times.worker?worker&inline';
import { runChunked, runInWorker } from './job-runner';
import { runTimesJob, type TimesRunner } from './times-job';

export const chunkedTimesRunner: TimesRunner = (job, onProgress) => runChunked(job, runTimesJob, onProgress);

export const workerTimesRunner: TimesRunner = (job, onProgress) =>
  runInWorker(job, () => new TimesWorker(), () => chunkedTimesRunner(job, onProgress), onProgress);
