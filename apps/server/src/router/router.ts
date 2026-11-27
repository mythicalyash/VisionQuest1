import type { AgentId } from '@vision-house/shared';
import { buildTaskPlan } from './planner.js';
import {
  DEFAULT_ROUTER_AGENT,
  computeConfidence,
  rankCandidates,
  resolveFallbackAgent,
  selectEligibleAgents,
} from './scoring.js';
import type {
  RouteDecision,
  Router,
  RulesRouterOptions,
} from './types.js';

export { DEFAULT_ROUTER_AGENT };
const FALLBACK_CONFIDENCE = 0.3;

/** Rules-based Router implementation scoring prompts and multi-step plans against specialties. */
export class RulesRouter implements Router {
  private readonly options: RulesRouterOptions;

  constructor(options: RulesRouterOptions = {}) {
    this.options = options;
  }

  route(prompt: string): RouteDecision {
    const normalizedPrompt = prompt.trim();
    const eligible = selectEligibleAgents(this.options);
    const defaultAgentId = this.options.defaultAgentId ?? DEFAULT_ROUTER_AGENT;

    const multiStep = buildTaskPlan(normalizedPrompt, eligible);
    if (multiStep) {
      const leadAgentId = multiStep.plan[0]!.agentId;
      const alternatives = eligible
        .filter((profile) => profile.id !== leadAgentId)
        .map((profile) => profile.id);

      return {
        agentId: leadAgentId,
        reason: multiStep.reason,
        confidence: multiStep.confidence,
        alternatives,
        plan: multiStep.plan,
      };
    }

    const scored = rankCandidates(eligible, normalizedPrompt);

    const top = scored[0]!;
    if (top.score === 0) {
      const fallback = resolveFallbackAgent(eligible, defaultAgentId);
      const alternatives = eligible
        .filter((profile) => profile.id !== fallback.id)
        .map((profile) => profile.id);

      return {
        agentId: fallback.id,
        reason: `No specialty cues matched; routed to default agent (${fallback.id})`,
        confidence: FALLBACK_CONFIDENCE,
        alternatives,
      };
    }

    const secondScore = scored[1]?.score ?? 0;
    const confidence = computeConfidence(top.score, secondScore);
    const cues = top.matchedLabels.slice(0, 3).map((cue) => `"${cue}"`).join(', ');
    const reason = `Matched [${top.matchedSpecialties.join(', ')}] via ${cues}`;
    const alternatives = scored
      .slice(1)
      .map((candidate) => candidate.profile.id);

    return {
      agentId: top.profile.id,
      reason,
      confidence,
      alternatives,
    };
  }
}

export function createRulesRouter(options?: RulesRouterOptions): Router {
  return new RulesRouter(options);
}

/** Route a prompt using the rules-based router (optionally filtered by registry). */
export function route(
  prompt: string,
  options?: RulesRouterOptions,
): RouteDecision {
  return new RulesRouter(options).route(prompt);
}
