import { describe, expect, it } from 'vitest';
import { OUTCOMES } from '../src/core/planner';
import { RISK_HIGH, RISK_LOW, faintByOutcome, faintChance, pathRisk, riskLevel } from '../src/core/risk';
import { OUTCOME_WEIGHTS } from '../src/core/score';
import type { Gender, Starter } from '../src/core/checksum';

const STARTERS: Starter[] = ['Treecko', 'Torchic', 'Mudkip'];
const GENDERS: Gender[] = ['Boy', 'Girl'];

describe('risk levels', () => {
  it('cut at 15% and 35% of the run going wrong', () => {
    expect(riskLevel(0)).toBe('low');
    expect(riskLevel(RISK_LOW - 0.001)).toBe('low');
    expect(riskLevel(RISK_LOW)).toBe('medium');
    expect(riskLevel(RISK_HIGH - 0.001)).toBe('medium');
    expect(riskLevel(RISK_HIGH)).toBe('high');
    expect(riskLevel(1)).toBe('high');
  });
  it('the path alone follows the score bands: 95 is Low, 80 is Medium, below that High', () => {
    expect(pathRisk(100)).toBe('low');
    expect(pathRisk(95)).toBe('low');
    expect(pathRisk(94.9)).toBe('medium');
    expect(pathRisk(80)).toBe('medium');
    expect(pathRisk(79.9)).toBe('high');
  });
});

describe('the faint table', () => {
  it('has a chance between 0 and 1 for every gender, starter and outcome', () => {
    for (const g of GENDERS) for (const s of STARTERS) {
      const f = faintByOutcome(g, s);
      expect(f).toHaveLength(OUTCOMES.length);
      for (const x of f) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(1); }
    }
  });
  it('weights the outcomes by how likely they are', () => {
    const f = faintByOutcome('Boy', 'Mudkip');
    const by = OUTCOME_WEIGHTS.reduce((sum, w, o) => sum + w * f[o]!, 0);
    expect(faintChance('Boy', 'Mudkip')).toBeCloseTo(by, 12);
  });
  it('makes Mudkip the safest starter for either gender, and Low risk', () => {
    for (const g of GENDERS) {
      const mud = faintChance(g, 'Mudkip');
      expect(mud).toBeLessThan(faintChance(g, 'Torchic'));
      expect(mud).toBeLessThan(faintChance(g, 'Treecko'));
      expect(riskLevel(mud)).toBe('low');
    }
  });
  it('depends on the rival: Treecko is High against Brendan and Medium against May', () => {
    expect(riskLevel(faintChance('Girl', 'Treecko'))).toBe('high');
    expect(riskLevel(faintChance('Boy', 'Treecko'))).toBe('medium');
  });
  it('makes a Wingull cost Torchic and leaves Treecko alone (it cannot outrun a Wingull, Treecko mostly can)', () => {
    const wingull = OUTCOMES.map((o, i) => (o.wingull ? i : -1)).filter((i) => i >= 0);
    const none = OUTCOMES.findIndex((o) => !o.wingull && !o.zigzagoon && !o.wurmple);
    const torchic = faintByOutcome('Boy', 'Torchic'), treecko = faintByOutcome('Boy', 'Treecko');
    for (const i of wingull) { expect(torchic[i]! - torchic[none]!).toBeGreaterThan(0.05); expect(Math.abs(treecko[i]! - treecko[none]!)).toBeLessThan(0.02); }
  });
});

describe('the risk setting', () => {
  it('keeps targets whose overall risk is no higher than the chosen level, and High hides nothing', async () => {
    const { withinRisk } = await import('../src/core/risk');
    expect(withinRisk(0.9, 'low')).toBe(true); // 10% risk
    expect(withinRisk(0.8, 'low')).toBe(false); // 20% risk
    expect(withinRisk(0.8, 'medium')).toBe(true);
    expect(withinRisk(0.6, 'medium')).toBe(false); // 40% risk
    expect(withinRisk(0.6, 'high')).toBe(true);
    expect(withinRisk(0, 'high')).toBe(true);
  });
});
