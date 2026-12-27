import { Fragment } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_NOTES, type Attempt, type Identification } from '../core/attemptlog';
import { formatPlayTime, hex4 } from '../core/checksum';
import { frameFor, offsetMs } from '../core/flowplan';
import { seedDistance } from '../core/identify';
import { copyText } from './clipboard';
import { Card, InfoTip, Segmented } from './controls';
import { SHIFT_TIP } from './help-text';
import { downloadText } from './download';
import { plural } from './plural';
import { BIAS_NAME, type CueMode } from '../cues/gating';
import { biasHintOfEntry } from '../state/identify-log';
import type { AttemptLog } from './use-log';

type Result = 'pending' | 'shiny' | 'not';
const toResult = (s: boolean | null): Result => (s === null ? 'pending' : s ? 'shiny' : 'not');
const fromResult = (r: Result): boolean | null => (r === 'pending' ? null : r === 'shiny');
const RESULT_TEXT: Record<Result, string> = { pending: 'pending', shiny: 'Shiny', not: 'Not shiny' };

/** `File.text()` where it exists, otherwise a FileReader (older browsers and test environments). */
const readFileText = (f: File): Promise<string> =>
  typeof f.text === 'function' ? f.text() : new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(f); });

const whenDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
const whenTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { timeStyle: 'short' });
const fileName = () => `jirachi-attempts-${new Date().toISOString().slice(0, 10)}.json`;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
/** The Bias the entry was run with, in frames. */
const biasText = (a: Attempt) => `Bias ${signed(a.constants.biasFrames)}`;
/** False for an entry made with no TID known, which stores 0 and 0 and no TID frame. */
const hasIds = (a: Attempt) => a.idFrame !== null || a.character.tid !== 0 || a.character.sid !== 0;
/** The Bias of each cue type and a way to set one, for the suggestion on the newest entry. */
type BiasControl = { byMode: Record<CueMode, number>; apply: (mode: CueMode, frames: number) => void };
/** "(+9 frames, late)": a positive shift is a play time after the aimed time. */
const shiftText = (n: number) => (n === 0 ? '(exact frame)' : `(${signed(n)} ${plural(n, 'frame')}, ${n > 0 ? 'late' : 'early'})`);

/**
 * The Identified cell: the candidate the player picked, or the one nearest the aim, with its play time and how many
 * frames off the aimed time it was. Entries with no candidate details (older ones, or no TID) show the counts instead.
 */
function Identified(props: { found: Identification; aim: Attempt['aim']; bias?: BiasControl | undefined; attempt?: Attempt }) {
  const f = props.found;
  const shown = f.picked ?? f.nearest;
  const unit = (n: number) => (f.nearestUnit === 'frames' ? plural(n, 'frame') : plural(n, 'seed step')); // older entries measured seed steps
  if (!shown) return <>{`${f.candidates} ${plural(f.candidates, 'candidate')}, ${f.nearestDistance === null ? 'no nearest' : `${f.nearestDistance} ${unit(f.nearestDistance)} away`}`}</>;
  // With a play time the offset in frames is already shown, so a seed distance is only for a candidate without one.
  const away = shown.shift !== null || !props.aim ? null : seedDistance(shown.seed, props.aim.seed);
  const more = [shown.berry, `${f.candidates} ${plural(f.candidates, 'candidate')}`, ...shown.changes].filter((x) => x !== null && x !== undefined);
  return (
    <>
      <div>{`${f.picked ? 'picked' : 'nearest'} ${hex4(shown.seed)}`}{shown.frames === null ? null : <>{' · '}<span class="nw">{formatPlayTime(shown.frames)}</span></>}</div>
      {shown.frames === null || shown.shift === null ? null : <div><span class="nw">{shiftText(shown.shift)}</span></div>}
      {away === null ? null : <div><span class="nw">{`${away} ${plural(away, 'seed step')} away`}</span></div>}
      <div class="mute">{more.map((x, i) => <Fragment key={i}>{i > 0 ? ' · ' : null}<span class="nw">{x}</span></Fragment>)}</div>
      {props.bias && props.attempt ? <BiasLine attempt={props.attempt} bias={props.bias} /> : null}
    </>
  );
}

/** The Bias the picked candidate's shift suggests, with a button that sets it. Only the newest entry gets it. Once clicked it says what was set, until the Bias changes again. It is not drawn when Settings already had that Bias. */
function BiasLine(props: { attempt: Attempt; bias: BiasControl }) {
  const h = biasHintOfEntry(props.attempt);
  const [applied, setApplied] = useState<number | null>(null);
  const isSet = h !== null && props.bias.byMode[h.mode] === h.suggested;
  useEffect(() => { if (!isSet) setApplied(null); }, [isSet]);
  if (!h || (isSet && applied !== h.suggested)) return null;
  return (
    <div role="status" data-testid="log-bias">
      {isSet ? <span class="mute">{`${BIAS_NAME[h.mode]} Bias set to ${signed(h.suggested)}`}</span>
        : <button type="button" class="textlink" onClick={() => { setApplied(h.suggested); props.bias.apply(h.mode, h.suggested); }}>{`Set ${BIAS_NAME[h.mode]} Bias to ${signed(h.suggested)}`}</button>}
    </div>
  );
}

function Editor(props: { attempt: Attempt; onSave: (outcome: Attempt['outcome']) => void; onCancel: () => void }) {
  const [result, setResult] = useState<Result>(toResult(props.attempt.outcome.shiny));
  const [notes, setNotes] = useState(props.attempt.outcome.notes);
  return (
    <div class="editor" data-testid="editor">
      <Segmented<Result> label="Result" name={`result-${props.attempt.id}`} value={result} onChange={setResult}
        options={[{ value: 'pending', label: 'Pending' }, { value: 'shiny', label: 'Shiny' }, { value: 'not', label: 'Not shiny' }]} />
      <div class="field">
        <label for={`notes-${props.attempt.id}`}>Notes</label>
        <textarea id={`notes-${props.attempt.id}`} class="input" rows={3} style={{ width: '100%' }} maxLength={MAX_NOTES} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />
      </div>
      <div class="row">
        <button type="button" class="btn primary" onClick={() => props.onSave({ shiny: fromResult(result), notes })}>Save</button>
        <button type="button" class="btn" onClick={props.onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** The Log tab: the banner, the list with edit and delete, export and import. */
export function Log(props: { log: AttemptLog; bias?: BiasControl }) {
  const { log } = props;
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const exportFile = () => setMessage(downloadText(fileName(), log.exportText())
    ? { ok: true, text: `Exported ${log.attempts.length} ${log.attempts.length === 1 ? 'entry' : 'entries'}.` }
    : { ok: false, text: 'The browser blocked the download. Use Copy JSON and paste it into a file.' });
  const copyJson = async () => setMessage((await copyText(log.exportText())) ? { ok: true, text: 'Copied the log as JSON.' } : { ok: false, text: 'Copy failed.' });
  const exportUnusable = () => downloadText('jirachi-unreadable-entries.json', JSON.stringify(log.unusable, null, 2));
  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    let text: string;
    try { text = await readFileText(f); } catch { setMessage({ ok: false, text: 'That file could not be read. Nothing was changed.' }); return; }
    const r = log.importText(text);
    setMessage({ ok: r.ok, text: r.message });
  };

  const sorted = [...log.attempts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <>
      {log.saveProblem ? (
        <div class="notice" role="alert" data-testid="save-problem">{log.saveProblem} <button type="button" class="btn" onClick={exportFile}>Export JSON</button></div>
      ) : null}
      {log.unusable.length > 0 ? (
        <div class="notice" role="alert" data-testid="unusable">
          {log.unusable.length} saved {log.unusable.length === 1 ? 'entry' : 'entries'} could not be read and {log.unusable.length === 1 ? 'is' : 'are'} being kept as they are. Export {log.unusable.length === 1 ? 'it' : 'them'} before doing anything else.
          <div class="row">
            <button type="button" class="btn" onClick={exportUnusable}>Export unreadable entries</button>
            {confirmDiscard
              ? <><button type="button" class="btn danger" onClick={() => { log.discardUnusable(); setConfirmDiscard(false); }}>Yes, discard them</button><button type="button" class="btn" onClick={() => setConfirmDiscard(false)}>Cancel</button></>
              : <button type="button" class="btn" onClick={() => setConfirmDiscard(true)}>Discard…</button>}
          </div>
        </div>
      ) : null}
      <Card title="Attempt log">
        <div class="row center">
          <button type="button" class="btn" onClick={exportFile} disabled={log.attempts.length === 0}>Export JSON</button>
          <button type="button" class="btn" onClick={copyJson} disabled={log.attempts.length === 0}>Copy JSON</button>
          <button type="button" class="btn" onClick={() => file.current?.click()}>Import JSON</button>
          <input ref={file} type="file" accept="application/json,.json" hidden aria-label="Import file" onChange={onFile} />
          <span class="mute small">Export is the backup: the log lives only in this browser.</span>
        </div>
        {message ? <p class={message.ok ? 'mute' : 'notice'} role="status" data-testid="log-message">{message.text}</p> : null}
        {sorted.length === 0 ? <p class="mute" data-testid="empty">No attempts yet. Finish a Run, or use "Add to log" on the Identify tab.</p> : (
          <>
          <p class="mute small table-count" data-testid="log-count">{`${log.attempts.length} ${plural(log.attempts.length, 'attempt')}`}</p>
          <div class="table-wrap" tabIndex={0} role="region" aria-label="Attempts">
            <table data-testid="log-table">
              <thead><tr><th>When</th><th>Character</th><th>Starter / Clock</th><th>Target</th><th>Timing</th><th>Result</th><th>Identified<InfoTip text={SHIFT_TIP} /></th><th><span class="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {sorted.map((a, row) => {
                  const r = toResult(a.outcome.shiny);
                  return (
                    <Fragment key={a.id}>
                      <tr data-testid="log-row">
                        <td class="mute"><div>{whenDate(a.at)}</div><div>{whenTime(a.at)}</div></td>
                        <td>{a.character.name || '(no name)'}{hasIds(a) ? <><div class="mute small nw">{`TID ${a.character.tid}`}</div><div class="mute small nw">{`SID ${a.character.sid}`}</div></> : null}</td>
                        <td><div class="nw">{a.character.starter}</div><div class="nw">{a.character.clock}</div></td>
                        <td class="m">{a.aim ? <><div class="nw">{formatPlayTime(a.aim.frames)}</div><div class="nw">{`Seed ${hex4(a.aim.seed)}`}</div></> : '-'}</td>
                        <td class="m">{a.aim && a.idFrame !== null ? <><div class="nw">{`Frame ${frameFor(a.idFrame, a.constants)}`}</div><div class="nw">{`Offset ${offsetMs(a.aim.frames, a.constants)}`}</div><div class="nw">{biasText(a)}</div></> : '-'}</td>
                        <td><span class={r === 'shiny' ? 'tag ok' : 'tag'}>{RESULT_TEXT[r]}</span>{a.outcome.notes ? <div class="small notes log-notes">{a.outcome.notes}</div> : null}</td>
                        <td class="small">{a.identification ? <Identified found={a.identification} aim={a.aim} bias={row === 0 ? props.bias : undefined} attempt={a} /> : '-'}</td>
                        <td class="row-actions">
                          {deleting === a.id ? (
                            // The same two slots, the same widths, with the safe choice under the pointer: a double click on delete lands on keep.
                            <>
                              <button type="button" class="btn link danger" aria-label="confirm delete" title="Delete this entry" onClick={() => { log.remove(a.id); setDeleting(null); setEditing(null); }}>confirm</button>
                              {' '}
                              <button type="button" class="btn link" onClick={() => setDeleting(null)}>keep</button>
                            </>
                          ) : (
                            <>
                              <button type="button" class="btn link" onClick={() => setEditing(editing === a.id ? null : a.id)}>edit</button>
                              {' '}
                              <button type="button" class="btn link" onClick={() => setDeleting(a.id)}>delete</button>
                            </>
                          )}
                        </td>

                      </tr>
                      {editing === a.id ? (
                        <tr key={`${a.id}-edit`}><td colSpan={8}>
                          <Editor attempt={a} onCancel={() => setEditing(null)}
                            onSave={(outcome) => { log.update(a.id, (x) => ({ ...x, outcome })); setEditing(null); }} />
                        </td></tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        )}
      </Card>
    </>
  );
}
