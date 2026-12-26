import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_ID_FRAME, searchGen3, type IdRow } from '../core/gen3';
import { formatPlayTime } from '../core/checksum';
import { FieldGroup, TextField, pickable } from './controls';
import { revealRow } from './scroll';

const parse16 = (t: string): number | null | 'bad' => {
  const s = t.trim();
  if (s === '') return null;
  if (!/^\d{1,5}$/.test(s)) return 'bad';
  const n = Number(s);
  return n <= 65535 ? n : 'bad';
};
const parseFrame = (t: string): number | null | 'bad' => {
  const s = t.trim();
  if (s === '') return null;
  if (!/^\d{1,8}$/.test(s)) return 'bad';
  const n = Number(s);
  return n <= MAX_ID_FRAME ? n : 'bad';
};

/** How far past the timer a frame may be before it is called impossible: a late Start press makes the timer read low. */
export const TIMER_SLACK_S = 10;

const mmss = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * Gen III lookup (SPEC 5.5): the frames a TID (and SID) came from. Every match is listed.
 * With the Run timer (`elapsedMs`, null when it is not running), a frame later than the timer reads is flagged: a TID cannot
 * appear after the moment it is read. Those rows sort last and using one needs a second look, but is not blocked.
 */
export function LookupPanel(props: {
  onPick: (row: IdRow) => void; elapsedMs?: number | null; fps?: number;
  /** The frame already in use when the step is reopened: its TID and SID are filled in and it starts chosen. */
  current?: IdRow | null;
}) {
  const fps = props.fps ?? 59.7275;
  const timerFrame = props.elapsedMs == null ? null : (props.elapsedMs / 1000) * fps;
  const slack = TIMER_SLACK_S * fps;
  // The timer reading when the TID or SID was last typed: the order is worked out from it, so rows do not shuffle as it ticks.
  const current = props.current ?? null;
  const [seenAt, setSeenAt] = useState<number | null>(current ? timerFrame : null);
  const [tidText, setTid] = useState(current ? String(current.tid) : '');
  const [sidText, setSid] = useState(current ? String(current.sid) : '');
  const [nearText, setNear] = useState('');
  const [chosen, setChosen] = useState<number | null>(current?.frame ?? null);
  const tid = parse16(tidText), sid = parse16(sidText), near = parseFrame(nearText);

  const result = useMemo(() => {
    if (tid === null || tid === 'bad' || sid === 'bad' || near === 'bad') return null;
    return searchGen3({ tid, sid: sid ?? undefined, nearFrame: near ?? undefined, minFrame: 0, maxFrame: MAX_ID_FRAME });
  }, [tid, sid, near]);

  const found = result?.rows ?? [];
  // With no frame typed, frames the timer could have reached come first (latest first, nearest the timer), then the later ones.
  const rows = near !== null || seenAt === null ? found : [
    ...found.filter((r) => r.frame <= seenAt + slack).sort((a, b) => Math.abs(a.frame - seenAt) - Math.abs(b.frame - seenAt) || a.frame - b.frame),
    ...found.filter((r) => r.frame > seenAt + slack),
  ];
  const late = (frame: number) => timerFrame !== null && frame > timerFrame + slack;
  const sel = rows.find((r) => r.frame === chosen) ?? rows[0] ?? null;
  const guarded = timerFrame !== null;
  // A new TID or a typed frame re-sorts the list and the default pick with it: keep that pick in view (never after the player clicked one).
  const box = useRef<HTMLDivElement>(null);
  const firstRows = useRef(true);
  useEffect(() => {
    const first = firstRows.current;
    firstRows.current = false;
    if (first ? current !== null : chosen === null) revealRow(box.current, 'tr[aria-selected="true"]');
  }, [sel?.frame, rows.length]);
  const msg = (v: number | null | 'bad', max: number) => (v === 'bad' ? `Enter a whole number from 0 to ${max}.` : null);

  return (
    <div class="stack">
      <FieldGroup id="lk">
        <TextField id="lk-tid" label="TID (read from the game)" errorLabel="TID" inputMode="numeric" value={tidText} error={msg(tid, 65535)} onInput={(v) => { setTid(v); setChosen(null); setSeenAt(timerFrame); }} />
        <TextField id="lk-sid" label="SID (optional)" errorLabel="SID" inputMode="numeric" value={sidText} error={msg(sid, 65535)} onInput={(v) => { setSid(v); setChosen(null); setSeenAt(timerFrame); }} />
        <TextField id="lk-near" label="Approx. frame (optional, sorts by closeness)" errorLabel="Frame" inputMode="numeric" value={nearText} error={msg(near, MAX_ID_FRAME)} onInput={(v) => { setNear(v); setChosen(null); }} />
      </FieldGroup>
      {result === null ? (
        <p class="mute small">Enter the TID to list the frames it can come from.</p>
      ) : rows.length === 0 ? (
        <p class="notice" role="status">No frame produces this TID{sid === null ? '' : ' and SID'}. Check the numbers read from the game.</p>
      ) : (
        <>
          <p class="mute small" role="status">{rows.length} {rows.length === 1 ? 'match' : 'matches'}{result.truncated ? ' (list cut short)' : ''}. A TID can come from more than one frame: click the one that fits when you saw it.</p>
          <div class="table-wrap compact" tabIndex={0} role="region" aria-label="Matching frames" ref={box}>
            <table class="tid-table">
              <thead><tr><th>Time since power-on</th><th>Frame</th><th>TID</th><th>SID</th>{near !== null || guarded ? <th>Note</th> : null}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.frame} class={`${sel?.frame === r.frame ? 'sel' : ''}${late(r.frame) ? ' late' : ''}`.trim() || undefined} aria-selected={sel?.frame === r.frame} {...pickable(() => setChosen(r.frame))}>
                    <td class="m">{formatPlayTime(r.frame)}</td><td class="m">{r.frame}</td><td class="m">{r.tid}</td><td class="m">{r.sid}</td>
                    {near !== null || guarded ? <td>{i === 0 && near !== null ? `closest to ${near}` : late(r.frame) ? 'later than the timer' : i === 0 ? 'closest to the timer' : ''}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sel && late(sel.frame) ? (
            <p class="notice" role="status" data-testid="late-frame">
              Frame {sel.frame} is later than the timer reads (<span class="mono">{mmss(props.elapsedMs!)}</span>). A TID cannot appear after the moment you read it, so check the TID and
              SID you typed. You can still use it, but every cue will be <span class="mono">{mmss(((sel.frame - timerFrame!) / fps) * 1000)}</span> or more further away.
            </p>
          ) : null}
          <button type="button" class="btn primary" disabled={sel === null} onClick={() => sel && props.onPick(sel)}>
            {sel ? `Use frame ${sel.frame}${late(sel.frame) ? ' anyway' : ''}` : 'Use frame'}
          </button>
        </>
      )}
    </div>
  );
}
