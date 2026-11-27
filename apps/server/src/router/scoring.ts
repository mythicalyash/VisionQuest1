import type { AgentId } from '@vision-house/shared';
import { AGENTS_CONFIG, type AgentProfile } from './agents.config.js';
import { SPECIALTY_RULES } from './rules.js';
import type { RulesRouterOptions } from './types.js';

export const DEFAULT_ROUTER_AGENT: AgentId = 'gpt';

export interface ScoredCandidate {
  profile: AgentProfile;
  score: number;
  matchedSpecialties: string[];
  matchedLabels: string[];
}

/** Score a single agent profile against a prompt using specialty rules. */
export function scoreAgent(
  profile: AgentProfile,
  prompt: string,
  includeMentionBonus = false,
): ScoredCandidate {
  let score = 0;
  const matchedSpecialties: string[] = [];
  const matchedLabels = new Set<string>();

  for (const specialty of profile.specialties) {
    const rules = SPECIALTY_RULES[specialty] ?? [];
    let specialtyMatched = false;

    for (const rule of rules) {
      const match = prompt.match(rule.pattern);
      if (match) {
        score += rule.weight;
        specialtyMatched = true;
        matchedLabels.add(match[0].toLowerCase());
      }
    }

    if (specialtyMatched) {
      matchedSpecialties.push(specialty);
    }
  }

  if (includeMentionBonus) {
    const mentionPattern = new RegExp(`\\b${profile.id}\\b`, 'i');
    const mentionMatch = prompt.match(mentionPattern);
    if (mentionMatch) {
      score += 3;
      matchedLabels.add(mentionMatch[0].toLowerCase());
    }
  }

  return {
    profile,
    score,
    matchedSpecialties,
    matchedLabels: Array.from(matchedLabels),
  };
}

/** Rank eligible agents for a prompt or clause in descending relevance order. */
export function rankCandidates(
  eligible: readonly AgentProfile[],
  prompt: string,
  includeMentionBonus = false,
): ScoredCandidate[] {
  const scored = eligible.map((profile) =>
    scoreAgent(profile, prompt, includeMentionBonus),
  );
  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return b.matchedSpecialties.length - a.matchedSpecialties.length;
  });
  return scored;
}

/** Compute normalized router confidence between top and runner-up scores. */
export function computeConfidence(topScore: number, secondScore: number): number {
  const strength = Math.min(1, topScore / 6);
  const margin = topScore / (topScore + secondScore);
  const raw = 0.35 + 0.4 * strength + 0.24 * margin;
  return Number(Math.min(0.99, Math.max(0.5, raw)).toFixed(2));
}

/** Filter AGENTS_CONFIG by registered adapters, failing if none are available. */
export function selectEligibleAgents(
  options?: RulesRouterOptions,
): readonly AgentProfile[] {
  if (!options?.registry) {
    return AGENTS_CONFIG;
  }

  const eligible = AGENTS_CONFIG.filter((profile) =>
    options.registry!.has(profile.id),
  );
  if (eligible.length === 0) {
    throw new Error('No registered agents available for routing.');
  }
  return eligible;
}

/** Resolve fallback profile when no specialty rule matches. */
export function resolveFallbackAgent(
  eligible: readonly AgentProfile[],
  preferredDefault: AgentId,
): AgentProfile {
  return (
    eligible.find((profile) => profile.id === preferredDefault) ?? eligible[0]!
  );
}
