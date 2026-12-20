import { useMemo, useState } from 'preact/hooks';
import { MAX_ID_FRAME, searchGen3, type IdRow } from '../core/gen3';
import { formatPlayTime } from '../core/checksum';
import { FieldGroup, TextField, pickable } from './controls';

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

/** Gen III lookup (SPEC 5.5): the frames a TID (and SID) came from. Every match is listed. */
export function LookupPanel(props: { onPick: (row: IdRow) => void }) {
  const [tidText, setTid] = useState('');
  const [sidText, setSid] = useState('');
  const [nearText, setNear] = useState('');
  const [chosen, setChosen] = useState<number | null>(null);
  const tid = parse16(tidText), sid = parse16(sidText), near = parseFrame(nearText);

  const result = useMemo(() => {
    if (tid === null || tid === 'bad' || sid === 'bad' || near === 'bad') return null;
    return searchGen3({ tid, sid: sid ?? undefined, nearFrame: near ?? undefined, minFrame: 0, maxFrame: MAX_ID_FRAME });
  }, [tid, sid, near]);

  const rows = result?.rows ?? [];
  const sel = rows.find((r) => r.frame === chosen) ?? rows[0] ?? null;
  const msg = (v: number | null | 'bad', max: number) => (v === 'bad' ? `Enter a whole number from 0 to ${max}.` : null);

  return (
    <div class="stack">
      <FieldGroup id="lk">
        <TextField id="lk-tid" label="TID (read from the game)" errorLabel="TID" inputMode="numeric" value={tidText} error={msg(tid, 65535)} onInput={(v) => { setTid(v); setChosen(null); }} />
        <TextField id="lk-sid" label="SID (optional)" errorLabel="SID" inputMode="numeric" value={sidText} error={msg(sid, 65535)} onInput={(v) => { setSid(v); setChosen(null); }} />
        <TextField id="lk-near" label="Approx. frame (optional, sorts by closeness)" errorLabel="Frame" inputMode="numeric" value={nearText} error={msg(near, MAX_ID_FRAME)} onInput={(v) => { setNear(v); setChosen(null); }} />
      </FieldGroup>
      {result === null ? (
        <p class="mute small">Enter the TID to list the frames it can come from.</p>
      ) : rows.length === 0 ? (
        <p class="notice" role="status">No frame produces this TID{sid === null ? '' : ' and SID'}. Check the numbers read from the game.</p>
      ) : (
        <>
          <p class="mute small" role="status">{rows.length} {rows.length === 1 ? 'match' : 'matches'}{result.truncated ? ' (list cut short)' : ''}. A TID can come from more than one frame: click the one that fits when you saw it.</p>
          <div class="table-wrap compact" tabIndex={0} role="region" aria-label="Matching frames">
            <table class="tid-table">
              <thead><tr><th class="m">Play time</th><th class="m">Frame</th><th class="m">TID</th><th class="m">SID</th>{near !== null ? <th class="m">Note</th> : null}</tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.frame} class={sel?.frame === r.frame ? 'sel' : undefined} aria-selected={sel?.frame === r.frame} {...pickable(() => setChosen(r.frame))}>
                    <td class="m">{formatPlayTime(r.frame)}</td><td class="m">{r.frame}</td><td class="m">{r.tid}</td><td class="m">{r.sid}</td>
                    {near !== null ? <td>{i === 0 ? `closest to ${near}` : ''}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" class="btn primary" disabled={sel === null} onClick={() => sel && props.onPick(sel)}>
            {sel ? `Use frame ${sel.frame}` : 'Use frame'}
          </button>
        </>
      )}
    </div>
  );
}
