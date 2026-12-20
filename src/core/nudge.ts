import { OPTION_KEYS, OUTCOMES, type OptionKey, type Outcome } from './planner';
import type { OptionVariant } from './shiny';

// Helpers for the Nudge panel (SPEC 5.4a): the to-do list for a nudge and which outcome the ticks make.

export interface NudgeItem {
  /** Stable id of the change, used to remember that it was set in the game. */
  key: string;
  option: string;
  from: string;
  to: string;
}

const LABEL: Record<OptionKey, string> = {
  textSpeed: 'Text speed', battleScene: 'Battle scene', battleStyle: 'Battle style', sound: 'Sound', buttonMode: 'Button mode', frameType: 'Frame type',
};

/** The option changes from the baseline to `variant`, in the game's option order. */
export function nudgeItems(baseline: OptionVariant, variant: OptionVariant): NudgeItem[] {
  return OPTION_KEYS.filter((k) => baseline[k] !== variant[k]).map((k) => ({
    key: `${k}=${String(variant[k])}`, option: LABEL[k], from: String(baseline[k]), to: String(variant[k]),
  }));
}

export interface NudgeRow { key: string; option: string; value: string; changed: boolean }

/** Every game option with the value to have set, in the game's option order. `changed` marks those that differ from the baseline. */
export function nudgeRows(baseline: OptionVariant, variant: OptionVariant): NudgeRow[] {
  return OPTION_KEYS.map((k) => ({ key: `${k}=${String(variant[k])}`, option: LABEL[k], value: String(variant[k]), changed: baseline[k] !== variant[k] }));
}

export interface Seen { zigzagoon: boolean; wurmple: boolean; wingull: boolean }
export const NOTHING_SEEN: Seen = { zigzagoon: false, wurmple: false, wingull: false };

/** The one of the eight outcomes the ticked species make. */
export const outcomeFor = (s: Seen): Outcome =>
  OUTCOMES.find((o) => o.zigzagoon === s.zigzagoon && o.wurmple === s.wurmple && o.wingull === s.wingull)!;

/** "Frame type 12" for a `NudgeItem.key`. */
export function describeKey(key: string): string {
  const [k, v] = key.split('=') as [OptionKey, string];
  return `${LABEL[k] ?? k} ${v}`;
}
