import type { AgentId, AgentTokenUsage } from '@vision-house/shared';
import type { AdapterRegistry, AgentAdapter } from '../adapters/index.js';
import { CHEAPEST_AGENT_ORDER } from '../router/index.js';

export const MAX_SUMMARY_CHARS = 280;

export interface HandoffSummaryResult {
  summary: string;
  agentId?: AgentId;
  usage?: AgentTokenUsage;
  usedFallbackTruncation: boolean;
}

/** Normalize whitespace and cap plain text cleanly at `maxChars`. */
export function truncatePlainSummary(
  text: string,
  maxChars = MAX_SUMMARY_CHARS,
): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length === 0) {
    return '(empty response)';
  }
  if (normalized.length <= maxChars) {
    return normalized;
  }

  const cutoff = Math.max(1, maxChars - 3);
  const slice = normalized.slice(0, cutoff);
  const lastSpace = slice.lastIndexOf(' ');
  const cleanCut =
    lastSpace > cutoff * 0.6 ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd();
  return `${cleanCut}...`;
}

/** Pick the cheapest registered adapter based on provider cost tier metadata. */
export function selectCheapestAdapter(
  adapters: Pick<AdapterRegistry, 'get' | 'has' | 'list'>,
): AgentAdapter | undefined {
  for (const agentId of CHEAPEST_AGENT_ORDER) {
    const candidate = adapters.get(agentId);
    if (candidate) {
      return candidate;
    }
  }
  return adapters.list()[0];
}

/**
 * Summarize a step output into <= 280 characters using the cheapest registered
 * adapter, falling back to plain whitespace-normalized truncation if unavailable or failing.
 */
export async function summarizeForHandoff(
  adapters: Pick<AdapterRegistry, 'get' | 'has' | 'list'>,
  stepOutput: string,
): Promise<HandoffSummaryResult> {
  const plainFallback = truncatePlainSummary(stepOutput, MAX_SUMMARY_CHARS);
  const adapter = selectCheapestAdapter(adapters);
  if (!adapter || stepOutput.trim().length === 0) {
    return {
      summary: plainFallback,
      usedFallbackTruncation: true,
    };
  }

  try {
    const response = await adapter.respond({
      system: `Summarize the previous step output for the next agent in plain text using at most ${MAX_SUMMARY_CHARS} characters. Output only the summary.`,
      prompt: stepOutput.trim(),
      maxRetries: 0,
    });

    if (response.text.trim().length === 0) {
      return {
        summary: plainFallback,
        agentId: adapter.id,
        usage: response.usage,
        usedFallbackTruncation: true,
      };
    }

    return {
      summary: truncatePlainSummary(response.text, MAX_SUMMARY_CHARS),
      agentId: adapter.id,
      usage: response.usage,
      usedFallbackTruncation: false,
    };
  } catch {
    return {
      summary: plainFallback,
      agentId: adapter.id,
      usedFallbackTruncation: true,
    };
  }
}
