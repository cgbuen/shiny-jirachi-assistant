import { useEffect, useRef, useState } from 'preact/hooks';
import { formatPlayTime, hex4, type Character } from '../core/checksum';
import { spreadOf } from '../core/jirachi';
import { minutesToFrames, type ShinyTarget } from '../core/shiny';
import type { FinderInputs } from '../state/calculator';
import { LIST_LIMIT, type Runner, type SearchResult } from '../worker/protocol';
import { copyText } from './clipboard';
import { Card, Check, FieldGroup, NumberField, pickable } from './controls';
import { plural } from './plural';

type Phase =
  | { kind: 'idle' }
  | { kind: 'running'; done: number; total: number }
  | { kind: 'done'; result: SearchResult; ms: number; searched: Character }
  | { kind: 'error'; message: string };

const changeText = (t: ShinyTarget) => (t.changes.length === 0 ? 'none' : t.changes.join(', '));
const rowKey = (t: ShinyTarget, i: number) => `${t.frames}-${i}`;
/** Everything the search depends on except the six options and the play time. */
const identityOf = (c: Character) => JSON.stringify([c.name, c.gender, c.tid, c.sid, c.clock, c.starter, c.seenZigzagoon, c.seenWurmple, c.seenWingull]);

export function TargetFinder(props: {
  character: Character; inputs: FinderInputs; onInputs: (f: FinderInputs) => void; runner: Runner; onUse: (t: ShinyTarget) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const running = useRef<{ cancel(): void } | null>(null);
  const f = props.inputs;
  const invalid = f.fromMinutes > f.toMinutes;

  useEffect(() => () => running.current?.cancel(), []);

  const start = () => {
    const [minFrames, maxFrames] = minutesToFrames(f.fromMinutes, f.toMinutes);
    const searched = props.character;
    const t0 = performance.now();
    setSelected(null); setNote('');
    setPhase({ kind: 'running', done: 0, total: 1 });
    const job = props.runner({ character: searched, minFrames, maxFrames, tune: f.tune },
      (p) => setPhase({ kind: 'running', done: p.done, total: p.total }));
    running.current = job;
    job.done.then(
      (result) => { running.current = null; setPhase(result === null ? { kind: 'idle' } : { kind: 'done', result, ms: performance.now() - t0, searched }); },
      (e: unknown) => { running.current = null; setPhase({ kind: 'error', message: e instanceof Error ? e.message : String(e) }); },
    );
  };
  const cancel = () => running.current?.cancel();
  const clear = () => { setPhase({ kind: 'idle' }); setSelected(null); setNote(''); };

  const result = phase.kind === 'done' ? phase.result : null;
  const target = result && selected !== null ? result.targets[selected] ?? null : null;
  const stale = phase.kind === 'done' && identityOf(phase.searched) !== identityOf(props.character);

  const copyList = async () => {
    if (!result) return;
    const text = result.targets.map((t) => `${formatPlayTime(t.frames)}\t${changeText(t)}\t${hex4(t.seed)}`).join('\n');
    setNote((await copyText(text)) ? `Copied ${result.targets.length} ${plural(result.targets.length, 'row')}.` : 'Copy failed: select the rows and copy by hand.');
  };

  return (
    <Card title="Find play times for this character">
      <FieldGroup id="tf-range">
        <NumberField label="From (minutes)" value={f.fromMinutes} min={0} max={59} narrow onChange={(fromMinutes) => props.onInputs({ ...f, fromMinutes })} />
        <NumberField label="To (minutes)" value={f.toMinutes} min={0} max={59} narrow onChange={(toMinutes) => props.onInputs({ ...f, toMinutes })} />
        <Check label="Tune options (try all 1,440 option combinations)" checked={f.tune} onChange={(tune) => props.onInputs({ ...f, tune })} />
        {phase.kind === 'running'
          ? <button type="button" class="btn" onClick={cancel}>Cancel</button>
          : <button type="button" class="btn primary" disabled={invalid} onClick={start}>Find targets</button>}
        <button type="button" class="btn" disabled={phase.kind === 'running' || phase.kind === 'idle'} onClick={clear}>Clear results</button>
      </FieldGroup>
      {invalid ? <p class="notice" role="alert">From must not be greater than To.</p> : null}

      <div role="status" class="finder-status">
        {phase.kind === 'running' ? (
          <progress max={phase.total} value={phase.done} aria-label="Search progress">{Math.round((100 * phase.done) / phase.total)}%</progress>
        ) : null}
        {result && phase.kind === 'done' ? (
          <p class="small">
            <span class="tag ok">done in {(phase.ms / 1000).toFixed(2)}s</span>{' '}
            {result.totalMatches.toLocaleString('en-US')} match{result.totalMatches === 1 ? '' : 'es'}
            {result.totalMatches > result.targets.length ? `, showing the first ${LIST_LIMIT} (fewest option changes, then earliest)` : result.totalMatches > 0 ? ' (fewest option changes, then earliest)' : ''}.
            {f.tune ? ' Option changes are from the options when you searched.' : ''}
          </p>
        ) : null}
        {phase.kind === 'error' ? <p class="notice" role="alert">The search failed: {phase.message}</p> : null}
        {stale ? <p class="notice">The character changed since this search. Search again for current results.</p> : null}
      </div>

      {result && result.targets.length > 0 ? (
        <div class="two even">
          <div>
            <div class="table-wrap" tabIndex={0} role="region" aria-label="Matches">
              <table>
                <thead><tr><th>Play time</th><th>Option changes</th><th>Seed</th></tr></thead>
                <tbody>
                  {result.targets.map((t, i) => (
                    <tr key={rowKey(t, i)} class={selected === i ? 'sel' : ''} aria-selected={selected === i} {...pickable(() => { setSelected(i); setNote(''); })}>
                      <td class="m">{formatPlayTime(t.frames)}</td><td>{changeText(t)}</td><td class="m">{hex4(t.seed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div class="row"><button type="button" class="btn" onClick={copyList}>Copy list</button></div>
          </div>
          <div>
            {target ? (
              <section class="card" aria-label="Selected target">
                <h3 class="card-title">Selected: {formatPlayTime(target.frames)}</h3>
                <p class="mute small">Seed {hex4(target.seed)} ({spreadOf(target.seed).nature}). {target.changes.length === 0 ? 'No option changes.' : `Change: ${target.changes.join(', ')}.`}</p>
                <button type="button" class="btn primary" onClick={() => props.onUse(target)}>Use this target (set character)</button>
              </section>
            ) : <p class="mute small">Select a row to use it.</p>}
          </div>
        </div>
      ) : null}
      {note ? <p class="mute small" role="status">{note}</p> : null}
    </Card>
  );
}
