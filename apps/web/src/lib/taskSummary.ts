import type { AgentId, TaskStatus } from '@vision-house/shared';
import type { TaskRecordPayload } from './agentsApi';

const REVIEW_CONFIDENCE_THRESHOLD = 0.6;

export interface TaskStepSummary {
  agentId: AgentId;
  needsReview: boolean;
  confidence?: number;
}

export interface FinalAnswerView {
  taskId: string;
  prompt: string;
  status: TaskStatus;
  answer: string;
  deliveredBy?: AgentId;
  steps: TaskStepSummary[];
  totalTokens: number;
  needsReview: boolean;
  confidence?: number;
  confidenceSignals?: string[];
  failedAgent?: AgentId;
  failureReason?: string;
}

function isStepLowConfidence(result: {
  text: string;
  flagged?: boolean;
  confidence?: number;
}): boolean {
  return (
    Boolean(result.flagged) ||
    result.text.trim().length === 0 ||
    (result.confidence !== undefined &&
      result.confidence < REVIEW_CONFIDENCE_THRESHOLD)
  );
}

/** Derive the ordered agent chain taken for a TaskRecord, flagging any needs_review steps. */
export function extractTaskSteps(record: TaskRecordPayload): TaskStepSummary[] {
  if (record.stepResults && record.stepResults.length > 0) {
    return record.stepResults.map((step) => ({
      agentId: step.agentId,
      needsReview: isStepLowConfidence(step.result),
      ...(step.result.confidence !== undefined
        ? { confidence: step.result.confidence }
        : {}),
    }));
  }

  if (record.plan && record.plan.length > 0) {
    const failedOrReviewAt = record.events.find(
      (e) => e.status === 'needs_review',
    )?.agentId;
    return record.plan.map((step) => ({
      agentId: step.agentId,
      needsReview:
        record.status === 'needs_review' && step.agentId === failedOrReviewAt,
    }));
  }

  if (record.agentId) {
    return [
      {
        agentId: record.agentId,
        needsReview:
          record.status === 'needs_review' ||
          (record.result !== undefined && isStepLowConfidence(record.result)),
        ...(record.result?.confidence !== undefined
          ? { confidence: record.result.confidence }
          : {}),
      },
    ];
  }

  return [];
}

/** Compute exact total tokens (input + output) across all steps and summarizer usage. */
export function computeTotalTokens(record: TaskRecordPayload): number {
  let total = 0;

  if (record.stepResults && record.stepResults.length > 0) {
    for (const step of record.stepResults) {
      total +=
        step.result.usage.inputTokens + step.result.usage.outputTokens;
    }
    for (const summary of record.summarizerUsage ?? []) {
      total += summary.usage.inputTokens + summary.usage.outputTokens;
    }
    return total;
  }

  if (record.result) {
    total += record.result.usage.inputTokens + record.result.usage.outputTokens;
  }

  return total;
}

/** Return true if the task or any step ended in `needs_review`. */
export function hasNeedsReviewStep(record: TaskRecordPayload): boolean {
  if (record.status === 'needs_review') {
    return true;
  }
  if (record.events.some((event) => event.status === 'needs_review')) {
    return true;
  }
  if (record.result && isStepLowConfidence(record.result)) {
    return true;
  }
  return Boolean(
    record.stepResults?.some((step) => isStepLowConfidence(step.result)),
  );
}

/** Resolve the agent and explanation for a failed task. */
export function resolveFailureInfo(record: TaskRecordPayload): {
  failedAgent?: AgentId;
  failureReason?: string;
} {
  if (record.status !== 'failed') {
    return {};
  }
  const failedEvent = [...record.events]
    .reverse()
    .find((event) => event.status === 'failed');

  return {
    failedAgent: record.agentId ?? failedEvent?.agentId,
    failureReason:
      record.error?.message ?? failedEvent?.detail ?? 'Task execution failed',
  };
}

/** Build the structured UI view model for FinalAnswerPanel from a TaskRecordPayload. */
export function deriveFinalAnswerView(
  record: TaskRecordPayload,
): FinalAnswerView {
  const steps = extractTaskSteps(record);
  const totalTokens = computeTotalTokens(record);
  const needsReview = hasNeedsReviewStep(record);
  const { failedAgent, failureReason } = resolveFailureInfo(record);

  const reviewEventDetail = [...record.events]
    .reverse()
    .find((event) => event.status === 'needs_review')?.detail;

  const rawText = record.result?.text.trim() ?? '';
  let answer = rawText;
  if (!answer) {
    if (record.status === 'failed') {
      answer = failureReason ?? 'Task failed.';
    } else if (needsReview) {
      answer = reviewEventDetail ?? 'Flagged for human review.';
    }
  }

  const deliveredBy =
    record.status === 'done' || record.status === 'needs_review'
      ? (record.agentId ?? steps[steps.length - 1]?.agentId)
      : undefined;

  return {
    taskId: record.taskId,
    prompt: record.prompt,
    status: record.status,
    answer,
    deliveredBy,
    steps,
    totalTokens,
    needsReview,
    ...(record.result?.confidence !== undefined
      ? { confidence: record.result.confidence }
      : {}),
    ...(record.result?.confidenceSignals !== undefined
      ? { confidenceSignals: record.result.confidenceSignals }
      : {}),
    failedAgent,
    failureReason,
  };
}
