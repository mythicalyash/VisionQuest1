import { describe, expect, it } from 'vitest';
import type { TaskRecordPayload } from '@/lib/agentsApi';
import {
  computeTotalTokens,
  deriveFinalAnswerView,
  extractTaskSteps,
  hasNeedsReviewStep,
} from '@/lib/taskSummary';

describe('taskSummary pure helpers', () => {
  it('derives answer, deliveredBy, step chain, and total tokens across multi-step plan + summarizer', () => {
    const record: TaskRecordPayload = {
      taskId: 'task-multi-1',
      prompt: 'Analyze contract then write post',
      status: 'done',
      agentId: 'claude',
      plan: [
        { agentId: 'gemini', instruction: 'Analyze contract' },
        { agentId: 'claude', instruction: 'Write post' },
      ],
      stepResults: [
        {
          stepIndex: 0,
          agentId: 'gemini',
          instruction: 'Analyze contract',
          attempts: 1,
          result: {
            text: 'Key findings from PDF',
            usage: { inputTokens: 120, outputTokens: 80 },
            latencyMs: 25,
          },
          summaryToNext: 'Summary: auto-renewal in Q4.',
        },
        {
          stepIndex: 1,
          agentId: 'claude',
          instruction: 'Write post',
          attempts: 1,
          result: {
            text: 'Final polished blog post answer.',
            usage: { inputTokens: 90, outputTokens: 110 },
            latencyMs: 30,
          },
        },
      ],
      summarizerUsage: [
        {
          agentId: 'deepseek',
          usage: { inputTokens: 40, outputTokens: 15 },
        },
      ],
      result: {
        text: 'Final polished blog post answer.',
        usage: { inputTokens: 90, outputTokens: 110 },
        latencyMs: 30,
      },
      events: [
        { taskId: 'task-multi-1', status: 'queued', ts: 1 },
        { taskId: 'task-multi-1', status: 'assigned', agentId: 'gemini', ts: 2 },
        { taskId: 'task-multi-1', status: 'working', agentId: 'gemini', ts: 3 },
        { taskId: 'task-multi-1', status: 'working', agentId: 'claude', ts: 4 },
        { taskId: 'task-multi-1', status: 'done', agentId: 'claude', ts: 5 },
      ],
    };

    const view = deriveFinalAnswerView(record);
    expect(view.answer).toBe('Final polished blog post answer.');
    expect(view.deliveredBy).toBe('claude');
    expect(view.steps).toEqual([
      { agentId: 'gemini', needsReview: false },
      { agentId: 'claude', needsReview: false },
    ]);
    expect(view.totalTokens).toBe(120 + 80 + 90 + 110 + 40 + 15);
    expect(view.needsReview).toBe(false);
  });

  it('flags needs_review badge when task or any step is flagged or empty', () => {
    const flaggedRecord: TaskRecordPayload = {
      taskId: 'task-review-1',
      prompt: 'Solve integral',
      status: 'needs_review',
      agentId: 'deepseek',
      stepResults: [
        {
          stepIndex: 0,
          agentId: 'deepseek',
          instruction: 'Solve integral',
          attempts: 1,
          result: {
            text: 'Uncertain derivation',
            usage: { inputTokens: 10, outputTokens: 12 },
            latencyMs: 12,
            confidence: 0.35,
            confidenceSignals: ['hedging_language', 'adapter_flagged'],
            flagged: true,
            flagReason: 'Low confidence derivation',
          },
        },
      ],
      result: {
        text: 'Uncertain derivation',
        usage: { inputTokens: 10, outputTokens: 12 },
        latencyMs: 12,
        confidence: 0.35,
        confidenceSignals: ['hedging_language', 'adapter_flagged'],
        flagged: true,
      },
      events: [
        {
          taskId: 'task-review-1',
          status: 'needs_review',
          agentId: 'deepseek',
          detail: 'Low confidence derivation',
          ts: 10,
        },
      ],
    };

    expect(hasNeedsReviewStep(flaggedRecord)).toBe(true);
    expect(extractTaskSteps(flaggedRecord)).toEqual([
      { agentId: 'deepseek', needsReview: true, confidence: 0.35 },
    ]);
    const view = deriveFinalAnswerView(flaggedRecord);
    expect(view.needsReview).toBe(true);
    expect(view.confidence).toBe(0.35);
    expect(view.confidenceSignals).toEqual([
      'hedging_language',
      'adapter_flagged',
    ]);
    expect(view.deliveredBy).toBe('deepseek');
    expect(computeTotalTokens(flaggedRecord)).toBe(22);
  });

  it('extracts failed agent and reason on task failure', () => {
    const failedRecord: TaskRecordPayload = {
      taskId: 'task-fail-1',
      prompt: 'Refactor code',
      status: 'failed',
      agentId: 'claude',
      error: {
        kind: 'auth',
        message: 'Mock authentication failed',
      },
      events: [
        {
          taskId: 'task-fail-1',
          status: 'failed',
          agentId: 'claude',
          detail: '[auth] Mock authentication failed',
          ts: 20,
        },
      ],
    };

    const view = deriveFinalAnswerView(failedRecord);
    expect(view.status).toBe('failed');
    expect(view.deliveredBy).toBeUndefined();
    expect(view.failedAgent).toBe('claude');
    expect(view.failureReason).toBe('Mock authentication failed');
  });
});
