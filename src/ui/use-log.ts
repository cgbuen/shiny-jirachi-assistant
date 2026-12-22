import { useEffect, useRef, useState } from 'preact/hooks';
import { mergeLog, parseLog, readStoredLog, serializeLog, type Attempt } from '../core/attemptlog';
import { STORAGE_KEY, readAll, writeSection, type KeyValueStore } from '../state/persist';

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

/** The stored log as it is right now, or null when storage cannot be read (then nothing must be replaced). */
function readLog(store: KeyValueStore | undefined) {
  const loaded = readAll(store);
  return loaded.kind === undefined ? readStoredLog(loaded.data[SECTION]) : null;
}

/**
 * The attempt log, loaded from and saved to storage. Entries that cannot be read are kept, never dropped.
 *
 * The log is one stored list and every open tab holds its own copy, so a tab that wrote last used to erase what
 * another tab had added. Two things prevent that: a write first re-reads storage and keeps any entry this tab
 * never saw (this tab's own deletes stay deleted), and a change made in another tab replaces this tab's copy.
 */
export function useAttemptLog(store: KeyValueStore | undefined): AttemptLog {
  const [initial] = useState(() => {
    const loaded = readAll(store);
    return { stored: readStoredLog(loaded.data[SECTION]), problem: loaded.problem ?? null };
  });
  const [attempts, setAttempts] = useState<Attempt[]>(initial.stored.attempts);
  const [unusable, setUnusable] = useState<unknown[]>(initial.stored.unusable);
  const [saveProblem, setSaveProblem] = useState<string | null>(initial.problem);
  const first = useRef(true);
  /** Ids this tab has loaded or made: a stored id outside this set was added by another tab. */
  const known = useRef(new Set(initial.stored.attempts.map((a) => a.id)));
  /** The same for entries that could not be read (by their text), so discarding one does not bring it back. */
  const knownBad = useRef(new Set(initial.stored.unusable.map((u) => JSON.stringify(u))));
  /** The state was just taken from storage, so it needs no write. */
  const skipWrite = useRef<{ attempts: Attempt[]; unusable: unknown[] } | null>(null);
  /** The stored log section as this tab last saw it. A storage event that leaves it alone is for another section. */
  const seenRaw = useRef(JSON.stringify(readAll(store).data[SECTION] ?? null));
  const problemRef = useRef<string | null>(initial.problem);
  problemRef.current = saveProblem;

  useEffect(() => {
    // Do not write on load: an unchanged log needs no write, and a broken store must stay as it is.
    if (first.current) { first.current = false; return; }
    const skip = skipWrite.current;
    skipWrite.current = null;
    // Taken from storage and not changed since: nothing to write. An edit made in the same moment has new lists, so it is written.
    if (skip && skip.attempts === attempts && skip.unusable === unusable) return;
    const now = readLog(store);
    const mine = new Set(attempts.map((a) => a.id));
    const added = now === null ? [] : now.attempts.filter((a) => !mine.has(a.id) && !known.current.has(a.id));
    const strangers = now === null ? [] : now.unusable.filter((u) => !knownBad.current.has(JSON.stringify(u)));
    for (const a of [...attempts, ...added]) known.current.add(a.id);
    for (const u of [...unusable, ...strangers]) knownBad.current.add(JSON.stringify(u));
    const list = [...attempts, ...added, ...unusable, ...strangers];
    const ok = writeSection(store, SECTION, list);
    if (ok) seenRaw.current = JSON.stringify(list);
    setSaveProblem(ok ? null : 'The log could not be saved in this browser. Export it now so nothing is lost.');
    // Show what was kept. The write that follows finds nothing new and stores the same list.
    if (ok && added.length > 0) setAttempts((x) => [...x, ...added]);
    if (ok && strangers.length > 0) setUnusable((x) => [...x, ...strangers]);
  }, [attempts, unusable, store]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== STORAGE_KEY) return;
      const loaded = readAll(store);
      if (loaded.kind !== undefined) return; // unreadable right now: keep this tab's list rather than replace it with nothing
      // Any section of the one stored blob fires this (Identify writes on every keystroke). Only a change to the log matters.
      const raw = JSON.stringify(loaded.data[SECTION] ?? null);
      if (raw === seenRaw.current) return;
      seenRaw.current = raw;
      const now = readStoredLog(loaded.data[SECTION]);
      for (const a of now.attempts) known.current.add(a.id);
      for (const u of now.unusable) knownBad.current.add(JSON.stringify(u));
      if (problemRef.current !== null) {
        // This tab holds entries that could not be saved. Replacing its list would lose them, so add what the other tab has.
        setAttempts((x) => { const have = new Set(x.map((a) => a.id)); return [...x, ...now.attempts.filter((a) => !have.has(a.id))]; });
        setUnusable((x) => { const have = new Set(x.map((u) => JSON.stringify(u))); return [...x, ...now.unusable.filter((u) => !have.has(JSON.stringify(u)))]; });
        return;
      }
      skipWrite.current = { attempts: now.attempts, unusable: now.unusable };
      setAttempts(now.attempts);
      setUnusable(now.unusable);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [store]);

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
