// Settings and log live in localStorage under one versioned key. On file:// every local page shares
// one storage origin (tasks/spike.md), so the key is namespaced. Reads never throw: unreadable data
// falls back to defaults and reports a problem the UI can show.
export const STORAGE_KEY = 'shiny-jirachi-assistant:v1';
/** The key used before the rename. It is read once when the new key is empty and never deleted, so it stays as a backup. */
export const LEGACY_STORAGE_KEY = 'jirachi-toolkit:v1';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Loaded {
  data: Record<string, unknown>;
  /** Set when stored data existed but could not be used. */
  problem?: string;
  /** Why: `unreadable` means the data exists but is not valid JSON (it must never be overwritten). */
  kind?: 'unreadable' | 'unavailable';
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readAll(store: KeyValueStore | undefined): Loaded {
  if (!store) return { data: {} };
  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY) ?? store.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return { data: {}, problem: 'Saved data could not be read (storage is unavailable).', kind: 'unavailable' };
  }
  if (raw === null) return { data: {} };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed)) return { data: parsed };
  } catch {
    // fall through
  }
  return { data: {}, problem: 'Saved data was unreadable and was ignored.', kind: 'unreadable' };
}

/** Replace one section, keeping the others. Returns false when it could not be saved. */
export function writeSection(store: KeyValueStore | undefined, section: string, value: unknown): boolean {
  if (!store) return false;
  try {
    const { data, kind } = readAll(store);
    // Never overwrite data we could not read or parse: it may be a newer or hand-edited file.
    if (kind !== undefined) return false;
    store.setItem(STORAGE_KEY, JSON.stringify({ ...data, [section]: value }));
    return true;
  } catch {
    return false;
  }
}

/** The browser's localStorage, or undefined when it is blocked. */
export function browserStore(): KeyValueStore | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}
