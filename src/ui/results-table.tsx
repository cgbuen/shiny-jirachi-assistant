import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { results, type Character, type ResultRow } from '../core/checksum';
import { cellText, findRow, type FindColumn } from '../core/find';
import { copyText } from './clipboard';
import { Segmented } from './controls';
import { plural } from './plural';

const FIND_OPTIONS = [
  { value: 'time', label: 'Time' }, { value: 'shift', label: 'Shift' }, { value: 'checksum', label: 'Checksum' },
] as const;

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function ResultsTable(props: { character: Character; center: number; range: number }) {
  const rows = useMemo(() => results(props.character, props.center, props.range), [props.character, props.center, props.range]);
  const [column, setColumn] = useState<FindColumn>('checksum');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null); // frames of the last clicked or found row
  const [note, setNote] = useState('');
  const scrollTo = useRef<number | null>(null);

  const indexOfFrame = (frames: number | null) => (frames === null ? -1 : rows.findIndex((r) => r.frames === frames));
  const visibleSelected = rows.filter((r) => selected.has(r.frames));

  useEffect(() => {
    if (scrollTo.current === null) return;
    document.getElementById(`row-${scrollTo.current}`)?.scrollIntoView?.({ block: 'nearest' });
    scrollTo.current = null;
  });

  const find = (forward: boolean) => {
    const i = findRow(rows, column, query, indexOfFrame(anchor), forward);
    if (i < 0) { setNote(query.trim() === '' ? 'Type a value to find.' : 'No match in this range.'); return; }
    const r = rows[i]!;
    setSelected(new Set([r.frames])); setAnchor(r.frames); scrollTo.current = r.frames;
    setNote(`Found ${cellText(r, column)} at ${r.time}.`);
  };

  const click = (r: ResultRow, e: MouseEvent) => {
    setNote('');
    if (e.shiftKey && anchor !== null) {
      const a = indexOfFrame(anchor), b = indexOfFrame(r.frames);
      const [lo, hi] = a < b ? [a, b] : [b, a];
      setSelected(new Set(rows.slice(lo, hi + 1).map((x) => x.frames)));
    } else if (e.metaKey || e.ctrlKey) {
      const next = new Set(selected);
      if (next.has(r.frames)) next.delete(r.frames); else next.add(r.frames);
      setSelected(next); setAnchor(r.frames);
    } else {
      setSelected(new Set([r.frames])); setAnchor(r.frames);
    }
  };

  const copy = async () => {
    const text = visibleSelected.map((r) => `${r.time}\t${signed(r.shift)}\t${r.checksum}`).join('\n');
    setNote((await copyText(text)) ? `Copied ${visibleSelected.length} row${visibleSelected.length === 1 ? '' : 's'}.` : 'Copy failed: select the rows and copy by hand.');
  };

  return (
    <div class="results">
      <div class="find-row">
        <Segmented label="Find in" name="find-col" value={column} options={FIND_OPTIONS} onChange={setColumn} />
        <div class="field">
          <label for="find-query">Value</label>
          <input id="find-query" class="input" value={query} autocomplete="off" onInput={(e) => setQuery(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') find(!e.shiftKey); }} />
        </div>
        <button type="button" class="btn" onClick={() => find(false)}>◀ Prev</button>
        <button type="button" class="btn" onClick={() => find(true)}>Next ▶</button>
        <button type="button" class="btn" disabled={visibleSelected.length === 0} onClick={copy}>Copy selected</button>
      </div>
      <p class="mute small" role="status">{note || `${rows.length} ${plural(rows.length, 'row')}. Click to select, shift-click for a range, cmd/ctrl-click to add.`}</p>
      <div class="table-wrap" tabIndex={0} role="region" aria-label="Checksum results">
        <table>
          <thead><tr><th>Play time</th><th>Shift</th><th>Checksum</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.frames} id={`row-${r.frames}`} class={`${r.shift === 0 ? 'center ' : ''}${selected.has(r.frames) ? 'sel' : ''}`}
                aria-selected={selected.has(r.frames)} onClick={(e) => click(r, e)}>
                <td class="m">{r.time}</td><td class="m">{signed(r.shift)}</td><td class="m">{r.checksum}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
