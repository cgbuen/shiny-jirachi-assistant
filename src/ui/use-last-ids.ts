import { useEffect, useState } from 'preact/hooks';
import type { IdRow } from '../core/gen3';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { parseLastIds } from '../state/identify';
import type { RunState } from '../state/run';

const SECTION = 'lastIds';

/**
 * The TID, SID and frame of the newest Run that read them. Start over and a finished Run clear the live Run, but the
 * Identify and Calculator tabs still need the ids, so they are kept (and saved) here. Starting over does not clear them.
 */
export function useLastIds(store: KeyValueStore | undefined, run: RunState): IdRow | null {
  const [ids, setIds] = useState<IdRow | null>(() => parseLastIds(readAll(store).data[SECTION]));
  const live = run.id;
  useEffect(() => {
    if (live === null) return;
    setIds((cur) => (cur && cur.frame === live.frame && cur.tid === live.tid && cur.sid === live.sid ? cur : { frame: live.frame, tid: live.tid, sid: live.sid }));
  }, [live?.frame, live?.tid, live?.sid]);
  useEffect(() => { if (ids) writeSection(store, SECTION, ids); }, [ids, store]);
  return ids;
}
