import type { TaskPlan, TaskPlanStep } from '@vision-house/shared';
import type { AgentProfile } from './agents.config.js';
import { computeConfidence, rankCandidates } from './scoring.js';

export const MAX_PLAN_STEPS = 3;

const EXPLICIT_SEQUENCE_SPLITTER =
  /(?:\s*[,;]?\s*\b(?:and\s+)?then\b\s+|\s*->\s*|\s*[,;]?\s*\bafter that\b\s+|\s*[,;]?\s*\bfollowed by\b\s+|\s*;\s*|\n+)/i;
const NUMBERED_STEP_SPLITTER = /(?:^|\s)\d+[.)]\s+/;
const CONJUNCTION_SPLITTER = /\s*,\s+(?:and\s+)?|\s+\band\b\s+/i;

interface PlannedClause {
  step: TaskPlanStep;
  topScore: number;
  secondScore: number;
  labels: string[];
}

export interface MultiStepPlanResult {
  plan: TaskPlan;
  confidence: number;
  reason: string;
}

function splitExplicitClauses(
  prompt: string,
  eligible: readonly AgentProfile[],
): string[] {
  const numbered = prompt
    .split(NUMBERED_STEP_SPLITTER)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (numbered.length >= 2) {
    return numbered;
  }

  const rawChunks = prompt
    .split(EXPLICIT_SEQUENCE_SPLITTER)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (rawChunks.length < 2) {
    return rawChunks;
  }

  // Expand comma-separated actions within an explicit sequence (e.g. "A, B, then C")
  // only when every sub-clause independently matches an eligible agent strongly.
  const expanded: string[] = [];
  for (const chunk of rawChunks) {
    const subClauses = chunk
      .split(/\s*,\s+(?:and\s+)?/i)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);
    if (
      subClauses.length >= 2 &&
      subClauses.every((sub) => (rankCandidates(eligible, sub, true)[0]?.score ?? 0) >= 2)
    ) {
      expanded.push(...subClauses);
    } else {
      expanded.push(chunk);
    }
  }
  return expanded;
}

function splitConjunctionClauses(prompt: string): string[] {
  return prompt
    .split(CONJUNCTION_SPLITTER)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function scoreClauses(
  clauses: readonly string[],
  eligible: readonly AgentProfile[],
  minScore: number,
): PlannedClause[] | undefined {
  const scoredClauses: PlannedClause[] = [];

  for (const clause of clauses) {
    const ranked = rankCandidates(eligible, clause, true);
    const top = ranked[0];
    if (!top || top.score < minScore) {
      return undefined;
    }

    scoredClauses.push({
      step: {
        agentId: top.profile.id,
        instruction: clause,
      },
      topScore: top.score,
      secondScore: ranked[1]?.score ?? 0,
      labels: top.matchedLabels.slice(0, 2),
    });
  }

  const collapsed: PlannedClause[] = [];
  for (const item of scoredClauses) {
    const prev = collapsed[collapsed.length - 1];
    if (prev && prev.step.agentId === item.step.agentId) {
      prev.step = {
        agentId: prev.step.agentId,
        instruction: `${prev.step.instruction}; ${item.step.instruction}`,
      };
      prev.topScore = Math.max(prev.topScore, item.topScore);
      continue;
    }
    collapsed.push({ ...item });
  }

  if (collapsed.length < 2) {
    return undefined;
  }

  return collapsed.slice(0, MAX_PLAN_STEPS);
}

/**
 * Derive an ordered multi-step TaskPlan (2-3 steps) when a prompt naturally
 * spans distinct agent specialties in sequence. Returns undefined for single-step prompts.
 */
export function buildTaskPlan(
  prompt: string,
  eligible: readonly AgentProfile[],
): MultiStepPlanResult | undefined {
  if (eligible.length < 2) {
    return undefined;
  }

  const explicitClauses = splitExplicitClauses(prompt, eligible);
  let selected =
    explicitClauses.length >= 2
      ? scoreClauses(explicitClauses, eligible, 1)
      : undefined;

  if (!selected) {
    const conjunctiveClauses = splitConjunctionClauses(prompt);
    if (conjunctiveClauses.length >= 2 && conjunctiveClauses.length <= 4) {
      selected = scoreClauses(conjunctiveClauses, eligible, 2);
    }
  }

  if (!selected || selected.length < 2) {
    return undefined;
  }

  const plan: TaskPlan = selected.map((item) => item.step);
  const confidences = selected.map((item) =>
    computeConfidence(item.topScore, item.secondScore),
  );
  const avgConfidence = Number(
    (
      confidences.reduce((sum, value) => sum + value, 0) / confidences.length
    ).toFixed(2),
  );
  const routeChain = plan.map((step) => step.agentId).join(' -> ');

  return {
    plan,
    confidence: avgConfidence,
    reason: `Planned ${plan.length}-step workflow (${routeChain})`,
  };
}
