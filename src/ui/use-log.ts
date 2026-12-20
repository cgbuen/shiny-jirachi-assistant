import { useEffect, useRef, useState } from 'preact/hooks';
import { mergeLog, parseLog, readStoredLog, serializeLog, type Attempt } from '../core/attemptlog';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';

const SECTION = 'log';

export interface AttemptLog {
  attempts: Attempt[];
  /** Entries found in storage that could not be read. They are kept and written back with the log. */
  unusable: unknown[];
  /** Saving failed or storage was unreadable, so the log may be lost on reload: export it now. */
  saveProblem: string | null;
  replaceAll: (attempts: Attempt[]) => void;
  add: (a: Attempt) => void;
  update: (id: string, patch: (a: Attempt) => Attempt) => void;
  remove: (id: string) => void;
  /** Merge a file's text. Returns a message and whether it worked. Never changes the log when it fails. */
  importText: (text: string) => { ok: boolean; message: string };
  exportText: () => string;
  /** Throw away the entries that could not be read (after the user exported them). */
  discardUnusable: () => void;
}

/** The attempt log, loaded from and saved to storage. Entries that cannot be read are kept, never dropped. */
export function useAttemptLog(store: KeyValueStore | undefined): AttemptLog {
  const [initial] = useState(() => {
    const loaded = readAll(store);
    return { stored: readStoredLog(loaded.data[SECTION]), problem: loaded.problem ?? null };
  });
  const [attempts, setAttempts] = useState<Attempt[]>(initial.stored.attempts);
  const [unusable, setUnusable] = useState<unknown[]>(initial.stored.unusable);
  const [saveProblem, setSaveProblem] = useState<string | null>(initial.problem);
  const first = useRef(true);

  useEffect(() => {
    // Do not write on load: an unchanged log needs no write, and a broken store must stay as it is.
    if (first.current) { first.current = false; return; }
    const ok = writeSection(store, SECTION, [...attempts, ...unusable]);
    setSaveProblem(ok ? null : 'The log could not be saved in this browser. Export it now so nothing is lost.');
  }, [attempts, unusable, store]);

  return {
    attempts, unusable, saveProblem,
    replaceAll: setAttempts,
    add: (a) => setAttempts((x) => [...x, a]),
    update: (id, patch) => setAttempts((x) => x.map((a) => (a.id === id ? patch(a) : a))),
    remove: (id) => setAttempts((x) => x.filter((a) => a.id !== id)),
    importText: (text) => {
      const r = parseLog(text);
      if (!r.ok) return { ok: false, message: `${r.error} Nothing was changed.` };
      const m = mergeLog(attempts, r.attempts);
      setAttempts(m.attempts);
      return { ok: true, message: `Imported ${m.added} new ${m.added === 1 ? 'entry' : 'entries'}${m.skipped ? `, ${m.skipped} already in the log` : ''}.` };
    },
    exportText: () => serializeLog(attempts),
    discardUnusable: () => setUnusable([]),
  };
}
