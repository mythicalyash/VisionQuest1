import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AGENT_TOKEN_BUDGET,
  computeEnergyMeter,
  formatTokenLabel,
  resolveTokenBudget,
} from '@/lib/energyMeter';

describe('energyMeter cost meter helper', () => {
  it('computes 0% green state when no tokens have been spent', () => {
    const meter = computeEnergyMeter({ inputTokens: 0, outputTokens: 0 });
    expect(meter.totalTokens).toBe(0);
    expect(meter.budget).toBe(DEFAULT_AGENT_TOKEN_BUDGET);
    expect(meter.ratio).toBe(0);
    expect(meter.percent).toBe(0);
    expect(meter.color).toBe('#22c55e');
    expect(meter.label).toBe('0 tok');
  });

  it('transitions to amber at 50-84% budget and red at >=85%, clamping ratio at 1', () => {
    const mid = computeEnergyMeter(
      { inputTokens: 700, outputTokens: 500 },
      2000,
    );
    expect(mid.totalTokens).toBe(1200);
    expect(mid.ratio).toBe(0.6);
    expect(mid.percent).toBe(60);
    expect(mid.color).toBe('#f59e0b');
    expect(mid.label).toBe('1.2k tok');

    const overBudget = computeEnergyMeter(
      { inputTokens: 1600, outputTokens: 900 },
      2000,
    );
    expect(overBudget.totalTokens).toBe(2500);
    expect(overBudget.ratio).toBe(1);
    expect(overBudget.percent).toBe(100);
    expect(overBudget.color).toBe('#ef4444');
    expect(overBudget.label).toBe('2.5k tok');
  });

  it('validates custom budget overrides and formats token labels', () => {
    expect(resolveTokenBudget(500)).toBe(500);
    expect(resolveTokenBudget(-10)).toBe(DEFAULT_AGENT_TOKEN_BUDGET);
    expect(resolveTokenBudget(Number.NaN)).toBe(DEFAULT_AGENT_TOKEN_BUDGET);
    expect(formatTokenLabel(420)).toBe('420 tok');
    expect(formatTokenLabel(1500)).toBe('1.5k tok');
  });
});
