import type {
  AgentCard,
  AgentStatus,
  AgentTokenUsage,
  TaskStatus,
} from '@vision-house/shared';
import type { AdapterRegistry } from '../adapters/index.js';
import type { ServerEnv } from '../env.js';
import { AGENTS_CONFIG, type AgentProfile } from '../router/index.js';
import type { TaskRecord } from '../tasks/index.js';
import { agentCardSchema, agentCardsResponseSchema } from './schemas.js';

const ACTIVE_TASK_STATUSES = new Set<TaskStatus>([
  'assigned',
  'working',
  'waiting_on_tool',
]);

export interface AgentDerivationContext {
  adapters: Pick<AdapterRegistry, 'has'>;
  tasks: readonly TaskRecord[];
  env: ServerEnv;
  usingMockAdapters: boolean;
}

function resolveModelLabel(
  profile: AgentProfile,
  isRegistered: boolean,
  context: AgentDerivationContext,
): string {
  const configuredModel = context.env.providers[profile.id].model;
  if (configuredModel) {
    return configuredModel;
  }
  if (!isRegistered) {
    return 'unconfigured';
  }
  return context.usingMockAdapters ? 'mock' : 'configured';
}

/** Derive a single Zod-validated AgentCard from static config and TaskManager state. */
export function deriveAgentCard(
  profile: AgentProfile,
  context: AgentDerivationContext,
): AgentCard {
  const isRegistered = context.adapters.has(profile.id);
  const tokenUsage: AgentTokenUsage = { inputTokens: 0, outputTokens: 0 };
  let activeTask: TaskRecord | undefined;

  for (const task of context.tasks) {
    if (task.stepResults && task.stepResults.length > 0) {
      for (const step of task.stepResults) {
        if (step.agentId === profile.id) {
          tokenUsage.inputTokens += step.result.usage.inputTokens;
          tokenUsage.outputTokens += step.result.usage.outputTokens;
        }
      }
      for (const summaryEntry of task.summarizerUsage ?? []) {
        if (summaryEntry.agentId === profile.id) {
          tokenUsage.inputTokens += summaryEntry.usage.inputTokens;
          tokenUsage.outputTokens += summaryEntry.usage.outputTokens;
        }
      }
    } else if (task.agentId === profile.id && task.result) {
      tokenUsage.inputTokens += task.result.usage.inputTokens;
      tokenUsage.outputTokens += task.result.usage.outputTokens;
    }

    if (
      task.agentId === profile.id &&
      ACTIVE_TASK_STATUSES.has(task.status) &&
      (activeTask === undefined || task.updatedAt >= activeTask.updatedAt)
    ) {
      activeTask = task;
    }
  }

  let status: AgentStatus;
  if (!isRegistered) {
    status = 'offline';
  } else if (activeTask !== undefined) {
    status = 'working';
  } else {
    status = 'idle';
  }

  return agentCardSchema.parse({
    id: profile.id,
    displayName: profile.displayName,
    provider: profile.provider,
    modelLabel: resolveModelLabel(profile, isRegistered, context),
    specialties: [...profile.specialties],
    status,
    ...(isRegistered && activeTask !== undefined
      ? { currentTaskId: activeTask.taskId }
      : {}),
    room: profile.room,
    tokenUsage,
  });
}

/** Derive all Zod-validated AgentCards across configured agents. */
export function deriveAllAgentCards(
  context: AgentDerivationContext,
): AgentCard[] {
  const cards = AGENTS_CONFIG.map((profile) =>
    deriveAgentCard(profile, context),
  );
  return agentCardsResponseSchema.parse(cards);
}
