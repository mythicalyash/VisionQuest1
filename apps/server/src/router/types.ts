import type { AgentId, TaskPlan } from '@vision-house/shared';
import type { AdapterRegistry } from '../adapters/index.js';

export interface RouteDecision {
  agentId: AgentId;
  reason: string;
  confidence: number;
  alternatives: AgentId[];
  plan?: TaskPlan;
}

export interface Router {
  route(prompt: string): Promise<RouteDecision> | RouteDecision;
}

export interface RulesRouterOptions {
  registry?: Pick<AdapterRegistry, 'has' | 'list'>;
  defaultAgentId?: AgentId;
}
