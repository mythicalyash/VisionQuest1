import type { AgentTokenUsage } from '@vision-house/shared';

export const DEFAULT_AGENT_TOKEN_BUDGET = 2000;

export interface EnergyMeterView {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  budget: number;
  ratio: number;
  percent: number;
  color: string;
  label: string;
}

/** Resolve positive token budget from NEXT_PUBLIC_AGENT_TOKEN_BUDGET or default 2000. */
export function resolveTokenBudget(overrideBudget?: number): number {
  if (
    overrideBudget !== undefined &&
    Number.isFinite(overrideBudget) &&
    overrideBudget > 0
  ) {
    return overrideBudget;
  }

  const raw = process.env.NEXT_PUBLIC_AGENT_TOKEN_BUDGET?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return DEFAULT_AGENT_TOKEN_BUDGET;
}

/** Format compact readable token label (e.g., "245 tok" or "1.4k tok"). */
export function formatTokenLabel(totalTokens: number): string {
  if (totalTokens >= 1000) {
    return `${(totalTokens / 1000).toFixed(1)}k tok`;
  }
  return `${totalTokens} tok`;
}

/** Compute normalized usage energy bar state [0..1] and threshold color from AgentTokenUsage. */
export function computeEnergyMeter(
  usage: AgentTokenUsage,
  overrideBudget?: number,
): EnergyMeterView {
  const inputTokens = Math.max(0, usage.inputTokens);
  const outputTokens = Math.max(0, usage.outputTokens);
  const totalTokens = inputTokens + outputTokens;
  const budget = resolveTokenBudget(overrideBudget);
  const ratio = Math.min(1, totalTokens / budget);
  const percent = Math.round(ratio * 100);

  let color = '#22c55e';
  if (ratio >= 0.85) {
    color = '#ef4444';
  } else if (ratio >= 0.5) {
    color = '#f59e0b';
  }

  return {
    inputTokens,
    outputTokens,
    totalTokens,
    budget,
    ratio,
    percent,
    color,
    label: formatTokenLabel(totalTokens),
  };
}
