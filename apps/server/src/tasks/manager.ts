import { randomUUID } from 'node:crypto';
import type {
  AgentId,
  AgentMessageEvent,
  HandoffEvent,
  TaskEvent,
  TaskPlan,
  TaskStatus,
} from '@vision-house/shared';
import {
  AdapterError,
  applyRetryConfidencePenalty,
  DEFAULT_CONFIDENCE_THRESHOLD,
  DEFAULT_RETRY_DELAY_MS,
  extractErrorStatus,
  normalizeAdapterError,
  type AdapterErrorKind,
  type AdapterRegistry,
  type AdapterResult,
  type AgentAdapter,
  type ConversationMessage,
} from '../adapters/index.js';
import type { LibraryNotesStore } from '../library/index.js';
import { MAX_PLAN_STEPS, type RouteDecision, type Router } from '../router/index.js';
import { TaskEventEmitter } from './events.js';
import { InMemoryTaskQueue } from './queue.js';
import { summarizeForHandoff } from './summarizer.js';
import { assertValidTransition } from './transitions.js';
import type {
  TaskJobPayload,
  TaskQueue,
  TaskRecord,
  TaskStepResult,
} from './types.js';

export const MAX_STEP_RETRIES = 1;

export interface TaskManagerDeps {
  adapters: Pick<AdapterRegistry, 'get' | 'has' | 'list'>;
  router: Router;
  queue?: TaskQueue;
  events?: TaskEventEmitter;
  library?: LibraryNotesStore;
  stepRetryDelayMs?: number;
  confidenceThreshold?: number;
}

export interface TaskTransitionPatch {
  agentId?: AgentId;
  detail?: string;
  routeDecision?: RouteDecision;
  result?: AdapterResult;
  error?: {
    kind: AdapterErrorKind;
    message: string;
  };
}

function isRetryableStepError(error: unknown): boolean {
  if (error instanceof AdapterError && error.kind === 'rate_limit') {
    return true;
  }
  const status = extractErrorStatus(error);
  return status === 429 || (status !== undefined && status >= 500 && status < 600);
}

const LIBRARY_DEPOSIT_CUE =
  /\b(?:leave|save|deposit|store|add|write)\b.*\b(?:note|memo)\b|\bshared library\b.*\b(?:save|deposit|store|leave|note)\b/i;
const LIBRARY_READ_CUE =
  /\b(?:read|check|consult|look up|use|from)\b.*\b(?:library|notes?)\b|\bshared library\b/i;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** In-memory task store and multi-step execution coordinator backed by a TaskQueue. */
export class TaskManager {
  readonly events: TaskEventEmitter;
  private readonly adapters: Pick<AdapterRegistry, 'get' | 'has' | 'list'>;
  private readonly router: Router;
  private readonly queue: TaskQueue;
  private readonly library?: LibraryNotesStore;
  private readonly stepRetryDelayMs: number;
  private readonly confidenceThreshold: number;
  private readonly tasks = new Map<string, TaskRecord>();

  constructor(deps: TaskManagerDeps) {
    this.adapters = deps.adapters;
    this.router = deps.router;
    this.queue = deps.queue ?? new InMemoryTaskQueue();
    this.events = deps.events ?? new TaskEventEmitter();
    this.library = deps.library;
    this.stepRetryDelayMs =
      deps.stepRetryDelayMs ?? (process.env.VITEST ? 0 : DEFAULT_RETRY_DELAY_MS);
    this.confidenceThreshold =
      deps.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD;

    this.queue.process((job) => this.executeTask(job));
  }

  /** Create a queued task, emit the initial event, enqueue it, and return taskId. */
  async submitTask(prompt: string): Promise<string> {
    const taskId = randomUUID();
    const now = Date.now();
    const record: TaskRecord = {
      taskId,
      prompt,
      status: 'queued',
      events: [],
      createdAt: now,
      updatedAt: now,
    };

    this.tasks.set(taskId, record);
    this.recordAndEmit(record, {
      taskId,
      status: 'queued',
      ts: now,
    });

    await this.queue.enqueue({ taskId, prompt });
    return taskId;
  }

  /** Validate and apply a status transition, emitting a typed TaskEvent. */
  transition(
    taskId: string,
    nextStatus: TaskStatus,
    patch: TaskTransitionPatch = {},
  ): TaskEvent {
    const record = this.tasks.get(taskId);
    if (!record) {
      throw new Error(`Task not found: ${taskId}`);
    }

    assertValidTransition(record.status, nextStatus);

    const now = Date.now();
    record.status = nextStatus;
    record.updatedAt = now;
    if (patch.agentId !== undefined) {
      record.agentId = patch.agentId;
    }
    if (patch.routeDecision !== undefined) {
      record.routeDecision = patch.routeDecision;
    }
    if (patch.result !== undefined) {
      record.result = patch.result;
    }
    if (patch.error !== undefined) {
      record.error = patch.error;
    }

    const event: TaskEvent = {
      taskId,
      status: nextStatus,
      ts: now,
      ...(record.agentId !== undefined ? { agentId: record.agentId } : {}),
      ...(patch.detail !== undefined ? { detail: patch.detail } : {}),
    };

    this.recordAndEmit(record, event);
    return event;
  }

  getTask(taskId: string): TaskRecord | undefined {
    return this.tasks.get(taskId);
  }

  listTasks(): TaskRecord[] {
    return Array.from(this.tasks.values());
  }

  async close(): Promise<void> {
    await this.queue.close();
  }

  private recordAndEmit(record: TaskRecord, event: TaskEvent): void {
    record.events.push(event);
    this.events.emitTaskEvent(event);
  }

  private async executeStepWithRetry(
    adapter: AgentAdapter,
    prompt: string,
    context: ConversationMessage[],
  ): Promise<{ result: AdapterResult; attempts: number }> {
    let lastError: unknown;

    for (let retry = 0; retry <= MAX_STEP_RETRIES; retry++) {
      try {
        const result = await adapter.respond({
          prompt,
          ...(context.length > 0 ? { context } : {}),
          maxRetries: 0,
        });
        return { result, attempts: retry + 1 };
      } catch (error) {
        lastError = error;
        if (retry < MAX_STEP_RETRIES && isRetryableStepError(error)) {
          if (this.stepRetryDelayMs > 0) {
            await sleep(this.stepRetryDelayMs);
          }
          continue;
        }
        throw normalizeAdapterError(error, adapter.id);
      }
    }

    throw normalizeAdapterError(lastError, adapter.id);
  }

  private async executeTask(job: TaskJobPayload): Promise<void> {
    const record = this.tasks.get(job.taskId);
    if (!record) {
      return;
    }

    let decision: RouteDecision;
    let steps: TaskPlan;

    try {
      decision = await this.router.route(job.prompt);
      steps =
        decision.plan && decision.plan.length > 0
          ? decision.plan
          : [{ agentId: decision.agentId, instruction: job.prompt }];

      if (steps.length > MAX_PLAN_STEPS) {
        throw new AdapterError(
          'unknown',
          `Task plan has ${steps.length} steps, exceeding hard cap of ${MAX_PLAN_STEPS}`,
        );
      }

      for (const step of steps) {
        if (!this.adapters.has(step.agentId)) {
          throw new AdapterError(
            'unknown',
            `No adapter registered for routed agent "${step.agentId}"`,
            { provider: step.agentId },
          );
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.transition(job.taskId, 'failed', {
        detail: message,
        error: {
          kind: error instanceof AdapterError ? error.kind : 'unknown',
          message,
        },
      });
      return;
    }

    const isMultiStep = steps.length > 1;
    if (isMultiStep) {
      record.plan = steps;
      record.stepResults = [];
      record.messages = [];
      record.summarizerUsage = [];
    }

    const firstStep = steps[0]!;
    this.transition(job.taskId, 'assigned', {
      agentId: firstStep.agentId,
      routeDecision: decision,
      detail: decision.reason,
    });

    let handoffContext: string | undefined;
    let finalResult: AdapterResult | undefined;

    for (let index = 0; index < steps.length; index++) {
      const step = steps[index]!;
      const adapter = this.adapters.get(step.agentId)!;
      const stepLabel = isMultiStep
        ? `Step ${index + 1}/${steps.length} (${step.agentId}): ${step.instruction}`
        : `Running on ${step.agentId}`;

      this.transition(job.taskId, 'working', {
        agentId: step.agentId,
        detail: stepLabel,
      });

      const context: ConversationMessage[] = [];
      if (handoffContext !== undefined) {
        context.push({ role: 'user', content: handoffContext });
      }
      if (this.library && LIBRARY_READ_CUE.test(step.instruction)) {
        const relevant = this.library.findRelevantForAgent(
          step.instruction,
          step.agentId,
          3,
        );
        for (const candidate of relevant) {
          const readNote = this.library.read(
            candidate.id,
            step.agentId,
            job.taskId,
          );
          if (readNote) {
            const titleLabel = readNote.title ? ` (${readNote.title})` : '';
            context.push({
              role: 'user',
              content: `[Shared Library Note from ${readNote.authorAgentId}${titleLabel}]: ${readNote.content}`,
            });
          }
        }
      }

      let stepOutput: { result: AdapterResult; attempts: number };
      try {
        stepOutput = await this.executeStepWithRetry(
          adapter,
          step.instruction,
          context,
        );
      } catch (error) {
        const normalized =
          error instanceof AdapterError
            ? error
            : normalizeAdapterError(error, step.agentId);

        this.transition(job.taskId, 'failed', {
          agentId: step.agentId,
          detail: `[${normalized.kind}] ${normalized.message}`,
          error: {
            kind: normalized.kind,
            message: normalized.message,
          },
        });
        return;
      }

      const rawResult = stepOutput.result;
      const attempts = stepOutput.attempts;
      const result =
        attempts > 1 ? applyRetryConfidencePenalty(rawResult) : rawResult;

      const stepRecord: TaskStepResult = {
        stepIndex: index,
        agentId: step.agentId,
        instruction: step.instruction,
        attempts,
        result,
      };
      record.stepResults?.push(stepRecord);
      finalResult = result;

      if (result.flagged || result.confidence < this.confidenceThreshold) {
        const signals = result.confidenceSignals?.join(', ');
        const lowConfidenceReason = signals
          ? `Low confidence (${result.confidence.toFixed(2)} < ${this.confidenceThreshold.toFixed(2)}): ${signals}`
          : `Low confidence (${result.confidence.toFixed(2)} < ${this.confidenceThreshold.toFixed(2)})`;
        this.transition(job.taskId, 'needs_review', {
          agentId: step.agentId,
          result,
          detail: result.flagged
            ? (result.flagReason ?? 'Adapter response flagged for review')
            : lowConfidenceReason,
        });
        return;
      }

      if (this.library && LIBRARY_DEPOSIT_CUE.test(step.instruction)) {
        this.library.depositCapped({
          authorAgentId: step.agentId,
          title: step.instruction.slice(0, 60),
          content: result.text,
          taskId: job.taskId,
        });
      }

      const nextStep = steps[index + 1];
      if (nextStep) {
        const summarized = await summarizeForHandoff(this.adapters, result.text);
        if (summarized.agentId && summarized.usage) {
          record.summarizerUsage?.push({
            agentId: summarized.agentId,
            usage: summarized.usage,
          });
        }
        stepRecord.summaryToNext = summarized.summary;
        handoffContext = `Handoff summary from ${step.agentId}: ${summarized.summary}`;

        const messageEvent: AgentMessageEvent = {
          id: randomUUID(),
          taskId: job.taskId,
          from: step.agentId,
          to: nextStep.agentId,
          summary: summarized.summary,
        };
        const handoffEvent: HandoffEvent = {
          taskId: job.taskId,
          from: step.agentId,
          to: nextStep.agentId,
          reason: summarized.summary,
        };

        record.messages?.push(messageEvent);
        this.events.emitAgentMessage(messageEvent);
        this.events.emitTaskHandoff(handoffEvent);
      }
    }

    const doneStep = steps[steps.length - 1]!;
    const resolvedResult = finalResult!;
    const totalTokens =
      resolvedResult.usage.inputTokens + resolvedResult.usage.outputTokens;
    this.transition(job.taskId, 'done', {
      agentId: doneStep.agentId,
      result: resolvedResult,
      detail: isMultiStep
        ? `Completed ${steps.length} steps in ${resolvedResult.latencyMs}ms (${totalTokens} final tokens)`
        : `Completed in ${resolvedResult.latencyMs}ms (${totalTokens} tokens)`,
    });
  }
}
