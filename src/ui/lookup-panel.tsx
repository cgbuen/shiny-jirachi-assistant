import { useMemo, useState } from 'preact/hooks';
import { MAX_ID_FRAME, searchGen3, type IdRow } from '../core/gen3';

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
  const err = (v: number | null | 'bad', what: string) => (v === 'bad' ? <small class="err">{what}</small> : null);

  return (
    <div class="stack">
      <div class="row">
        <div class="field">
          <label for="lk-tid">TID (read from the game)</label>
          <input id="lk-tid" class="input" inputMode="numeric" autocomplete="off" value={tidText} onInput={(e) => { setTid(e.currentTarget.value); setChosen(null); }} />
          {err(tid, 'TID is a whole number from 0 to 65535.')}
        </div>
        <div class="field">
          <label for="lk-sid">SID (optional)</label>
          <input id="lk-sid" class="input" inputMode="numeric" autocomplete="off" value={sidText} onInput={(e) => { setSid(e.currentTarget.value); setChosen(null); }} />
          {err(sid, 'SID is a whole number from 0 to 65535.')}
        </div>
        <div class="field">
          <label for="lk-near">Approx. frame (optional, sorts by closeness)</label>
          <input id="lk-near" class="input" inputMode="numeric" autocomplete="off" value={nearText} onInput={(e) => { setNear(e.currentTarget.value); setChosen(null); }} />
          {err(near, `Frame is a whole number from 0 to ${MAX_ID_FRAME.toLocaleString('en-US')}.`)}
        </div>
      </div>
      {result === null ? (
        <p class="mute small">Enter the TID to list the frames it can come from.</p>
      ) : rows.length === 0 ? (
        <p class="notice" role="status">No frame produces this TID{sid === null ? '' : ' and SID'}. Check the numbers read from the game.</p>
      ) : (
        <>
          <p class="mute small" role="status">{rows.length} {rows.length === 1 ? 'match' : 'matches'}{result.truncated ? ' (list cut short)' : ''}. A TID can come from more than one frame: pick the one that fits when you saw it.</p>
          <div class="table-wrap" tabIndex={0} aria-label="Matching frames">
            <table>
              <thead><tr><th>Pick</th><th class="m">Frame</th><th class="m">TID</th><th class="m">SID</th><th>Note</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.frame} class={sel?.frame === r.frame ? 'sel' : undefined}>
                    <td><input type="radio" name="lk-pick" aria-label={`Frame ${r.frame}`} checked={sel?.frame === r.frame} onChange={() => setChosen(r.frame)} /></td>
                    <td class="m">{r.frame}</td><td class="m">{r.tid}</td><td class="m">{r.sid}</td>
                    <td>{i === 0 && near !== null ? `closest to ${near}` : ''}</td>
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
