import type {
  AgentId,
  AgentMessageEvent,
  AgentTokenUsage,
  TaskEvent,
  TaskPlan,
  TaskStatus,
} from '@vision-house/shared';
import type { AdapterErrorKind, AdapterResult } from '../adapters/index.js';
import type { RouteDecision } from '../router/index.js';

export interface TaskJobPayload {
  taskId: string;
  prompt: string;
}

export type TaskJobHandler = (job: TaskJobPayload) => Promise<void>;

/** Queue abstraction allowing an in-memory queue now and BullMQ + Redis later. */
export interface TaskQueue {
  enqueue(job: TaskJobPayload): Promise<void>;
  process(handler: TaskJobHandler): void;
  close(): Promise<void>;
}

export interface TaskErrorInfo {
  kind: AdapterErrorKind;
  message: string;
}

export interface TaskStepResult {
  stepIndex: number;
  agentId: AgentId;
  instruction: string;
  attempts: number;
  result: AdapterResult;
  summaryToNext?: string;
}

export interface SummarizerUsageEntry {
  agentId: AgentId;
  usage: AgentTokenUsage;
}

export interface TaskRecord {
  taskId: string;
  prompt: string;
  status: TaskStatus;
  agentId?: AgentId;
  routeDecision?: RouteDecision;
  plan?: TaskPlan;
  stepResults?: TaskStepResult[];
  messages?: AgentMessageEvent[];
  summarizerUsage?: SummarizerUsageEntry[];
  result?: AdapterResult;
  error?: TaskErrorInfo;
  events: TaskEvent[];
  createdAt: number;
  updatedAt: number;
}
