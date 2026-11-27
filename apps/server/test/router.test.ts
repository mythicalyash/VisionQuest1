import type { AgentId } from '@vision-house/shared';
import { describe, expect, it } from 'vitest';
import { MockAdapter, type AgentAdapter } from '../src/adapters/index.js';
import {
  AGENTS_CONFIG,
  SAMPLE_PROMPTS,
  createRulesRouter,
  formatRouteTable,
  route,
  type Router,
} from '../src/router/index.js';

function createMockRegistry(ids: readonly AgentId[]) {
  const map = new Map<AgentId, AgentAdapter>();
  for (const id of ids) {
    map.set(id, new MockAdapter({ id }));
  }
  return {
    has: (id: AgentId) => map.has(id),
    list: () => Array.from(map.values()),
  };
}

describe('task router', () => {
  it('defines pure agent metadata for all five AgentIds without functions or secrets', () => {
    expect(AGENTS_CONFIG.map((agent) => agent.id).sort()).toEqual([
      'claude',
      'deepseek',
      'gemini',
      'gpt',
      'grok',
    ]);

    for (const agent of AGENTS_CONFIG) {
      expect(agent.displayName.length).toBeGreaterThan(0);
      expect(agent.provider.length).toBeGreaterThan(0);
      expect(agent.room.length).toBeGreaterThan(0);
      expect(agent.specialties.length).toBeGreaterThan(0);
    }
  });

  it('routes all 20 varied sample prompts to their expected agents', () => {
    expect(SAMPLE_PROMPTS).toHaveLength(20);
    const fullRegistry = createMockRegistry([
      'claude',
      'gpt',
      'gemini',
      'grok',
      'deepseek',
    ]);
    const router: Router = createRulesRouter({ registry: fullRegistry });

    for (const sample of SAMPLE_PROMPTS) {
      const decision = router.route(sample.prompt);
      expect(decision).not.toBeInstanceOf(Promise);
      if (decision instanceof Promise) {
        throw new Error('Expected synchronous RouteDecision from RulesRouter');
      }

      expect(decision.agentId).toBe(sample.expectedAgent);
      expect(decision.reason.length).toBeGreaterThan(0);
      expect(decision.confidence).toBeGreaterThanOrEqual(0.3);
      expect(decision.confidence).toBeLessThanOrEqual(1);
      expect(decision.alternatives).not.toContain(decision.agentId);
      expect(decision.alternatives).toHaveLength(4);
    }
  });

  it('exports standalone route(prompt) with sensible default fallback when nothing matches', () => {
    const decision = route('Tell me a fun fact about ocean currents');

    expect(decision.agentId).toBe('gpt');
    expect(decision.confidence).toBe(0.3);
    expect(decision.reason).toContain('default');
    expect(decision.alternatives).not.toContain('gpt');
  });

  it('skips agents that are not registered in the adapter registry', () => {
    const partialRegistry = createMockRegistry(['gpt', 'deepseek']);
    const router = createRulesRouter({ registry: partialRegistry });

    const codeDecision = router.route(
      'Refactor this TypeScript function and add unit tests',
    ) as ReturnType<typeof route>;
    expect(['gpt', 'deepseek']).toContain(codeDecision.agentId);
    expect(codeDecision.alternatives).not.toContain('claude');
    expect(codeDecision.alternatives.every((id) => partialRegistry.has(id))).toBe(
      true,
    );

    const noGptRegistry = createMockRegistry(['claude', 'gemini']);
    const noGptRouter = createRulesRouter({ registry: noGptRegistry });
    const fallbackDecision = noGptRouter.route(
      'Explain how photosynthesis works',
    ) as ReturnType<typeof route>;
    expect(['claude', 'gemini']).toContain(fallbackDecision.agentId);
    expect(fallbackDecision.alternatives).not.toContain('gpt');
  });

  it('throws an explicit error when the adapter registry has no registered agents', () => {
    const emptyRegistry = createMockRegistry([]);
    const router = createRulesRouter({ registry: emptyRegistry });

    expect(() => router.route('Hello')).toThrow(
      'No registered agents available for routing.',
    );
  });

  it('formats a readable table for all 20 prompts', () => {
    const table = formatRouteTable();
    const lines = table.split('\n');

    expect(lines[0]).toContain('prompt');
    expect(lines[0]).toContain('chosen agent');
    expect(lines[0]).toContain('reason');
    expect(lines[0]).toContain('confidence');
    // Header + separator + 20 prompt rows
    expect(lines).toHaveLength(22);
  });

  it('builds a multi-step TaskPlan for cross-agent workflows without altering single-step prompts', () => {
    const fullRegistry = createMockRegistry([
      'claude',
      'gpt',
      'gemini',
      'grok',
      'deepseek',
    ]);
    const router = createRulesRouter({ registry: fullRegistry });

    for (const sample of SAMPLE_PROMPTS) {
      const decision = router.route(sample.prompt) as ReturnType<typeof route>;
      expect(decision.plan).toBeUndefined();
    }

    const explicitTwoStep = router.route(
      'gemini analyses a document, then claude writes the answer',
    ) as ReturnType<typeof route>;
    expect(explicitTwoStep.agentId).toBe('gemini');
    expect(explicitTwoStep.plan?.map((step) => step.agentId)).toEqual([
      'gemini',
      'claude',
    ]);

    const naturalTwoStep = router.route(
      'Analyze this 50-page PDF vendor contract, then write a concise blog post explaining key risks',
    ) as ReturnType<typeof route>;
    expect(naturalTwoStep.plan).toHaveLength(2);
    expect(naturalTwoStep.plan?.[0]?.agentId).toBe('gemini');
    expect(naturalTwoStep.plan?.[1]?.agentId).toBe('claude');

    const cappedThreeStep = router.route(
      "Check today's breaking news headlines, analyze the attached PDF contract, solve the 3x3 matrix eigenvalues integral, then draft a technical blog post",
    ) as ReturnType<typeof route>;
    expect(cappedThreeStep.plan).toHaveLength(3);
    expect(cappedThreeStep.plan?.map((step) => step.agentId)).toEqual([
      'grok',
      'gemini',
      'deepseek',
    ]);

    const sameAgentSequence = router.route(
      'Analyze this screenshot, then parse the PDF contract',
    ) as ReturnType<typeof route>;
    expect(sameAgentSequence.agentId).toBe('gemini');
    expect(sameAgentSequence.plan).toBeUndefined();
  });
});
