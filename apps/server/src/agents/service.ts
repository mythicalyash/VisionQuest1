import { EventEmitter } from 'node:events';
import type {
  AgentCard,
  AgentId,
  AgentStatus,
  AgentStatusEvent,
  TaskEvent,
} from '@vision-house/shared';
import type { AdapterRegistry } from '../adapters/index.js';
import type { ServerEnv } from '../env.js';
import { AGENT_CONFIG_BY_ID, AGENTS_CONFIG } from '../router/index.js';
import type { TaskManager } from '../tasks/index.js';
import {
  deriveAgentCard,
  deriveAllAgentCards,
  type AgentDerivationContext,
} from './derive.js';
import { agentStatusEventSchema } from './schemas.js';

export type AgentStatusListener = (event: AgentStatusEvent) => void;

export interface AgentServiceDeps {
  adapters: Pick<AdapterRegistry, 'has'>;
  taskManager: TaskManager;
  env: ServerEnv;
  usingMockAdapters: boolean;
}

/** Derives live AgentCards from TaskManager state and emits `agent:status` on changes. */
export class AgentStatusService {
  private readonly emitter = new EventEmitter();
  private readonly deps: AgentServiceDeps;
  private readonly lastStatus = new Map<AgentId, AgentStatus>();
  private readonly handleTaskEventBound: (event: TaskEvent) => void;

  constructor(deps: AgentServiceDeps) {
    this.deps = deps;
    for (const card of this.getAgents()) {
      this.lastStatus.set(card.id, card.status);
    }

    this.handleTaskEventBound = (event) => {
      this.onTaskEvent(event);
    };
    this.deps.taskManager.events.onTaskEvent(this.handleTaskEventBound);
  }

  getAgents(): AgentCard[] {
    return deriveAllAgentCards(this.context());
  }

  getAgent(id: AgentId): AgentCard {
    return deriveAgentCard(AGENT_CONFIG_BY_ID[id], this.context());
  }

  onAgentStatus(listener: AgentStatusListener): void {
    this.emitter.on('agent:status', listener);
  }

  offAgentStatus(listener: AgentStatusListener): void {
    this.emitter.off('agent:status', listener);
  }

  close(): void {
    this.deps.taskManager.events.offTaskEvent(this.handleTaskEventBound);
  }

  private context(): AgentDerivationContext {
    return {
      adapters: this.deps.adapters,
      tasks: this.deps.taskManager.listTasks(),
      env: this.deps.env,
      usingMockAdapters: this.deps.usingMockAdapters,
    };
  }

  private onTaskEvent(taskEvent: TaskEvent): void {
    const context = this.context();
    for (const profile of AGENTS_CONFIG) {
      const card = deriveAgentCard(profile, context);
      const previous = this.lastStatus.get(card.id);
      if (previous === card.status) {
        continue;
      }

      this.lastStatus.set(card.id, card.status);
      const statusEvent = agentStatusEventSchema.parse({
        agentId: card.id,
        status: card.status,
        ...(card.currentTaskId !== undefined
          ? { currentTaskId: card.currentTaskId }
          : {}),
        tokenUsage: card.tokenUsage,
        ts: taskEvent.ts,
      });
      this.emitter.emit('agent:status', statusEvent);
    }
  }
}
