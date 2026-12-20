import { useEffect, useReducer } from 'preact/hooks';
import { initialRun, parsePlan, runReducer, type RunAction, type RunState } from '../state/run';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';

const SECTION = 'run';

/** The Run state: the plan is saved to storage, everything else lives for the sitting. */
export function useRun(store: KeyValueStore | undefined): [RunState, (a: RunAction) => void] {
  const [state, dispatch] = useReducer(runReducer, undefined, () => initialRun(parsePlan(readAll(store).data[SECTION])));
  useEffect(() => { writeSection(store, SECTION, state.plan); }, [state.plan, store]);
  return [state, dispatch];
}
