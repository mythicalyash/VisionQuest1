import type { AgentId, TaskEvent } from '@vision-house/shared';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIDENCE_THRESHOLD,
  MockAdapter,
  evaluateOutputConfidence,
  type AgentAdapter,
  type MockAdapterOptions,
} from '../src/adapters/index.js';
import { parseEnv } from '../src/env.js';
import { createRulesRouter } from '../src/router/index.js';
import { TaskManager } from '../src/tasks/index.js';

function createMockRegistry(
  overrides: Partial<Record<AgentId, MockAdapterOptions>> = {},
) {
  const ids: readonly AgentId[] = [
    'claude',
    'gpt',
    'gemini',
    'grok',
    'deepseek',
  ];
  const map = new Map<AgentId, AgentAdapter>();
  for (const id of ids) {
    map.set(id, new MockAdapter({ id, ...(overrides[id] ?? {}) }));
  }
  return {
    get: (id: AgentId) => map.get(id),
    has: (id: AgentId) => map.has(id),
    list: () => Array.from(map.values()),
  };
}

function waitForTerminalTask(
  manager: TaskManager,
  taskId: string,
): Promise<TaskEvent[]> {
  return new Promise((resolve) => {
    const events: TaskEvent[] = [];
    const existing = manager.getTask(taskId);
    if (existing) {
      events.push(...existing.events);
      const tail = events[events.length - 1];
      if (
        tail &&
        (tail.status === 'done' ||
          tail.status === 'needs_review' ||
          tail.status === 'failed')
      ) {
        resolve(events);
        return;
      }
    }

    const listener = (event: TaskEvent): void => {
      if (event.taskId !== taskId) {
        return;
      }
      events.push(event);
      if (
        event.status === 'done' ||
        event.status === 'needs_review' ||
        event.status === 'failed'
      ) {
        manager.events.offTaskEvent(listener);
        resolve(events);
      }
    };

    manager.events.onTaskEvent(listener);
  });
}

describe('AdapterResult confidence heuristic & needs_review escalation (mock only)', () => {
  it('assigns high confidence to clear detailed outputs and low confidence to uncertainty signals', () => {
    const strong = evaluateOutputConfidence({
      text: 'Refactored the transaction handler with explicit rollback safeguards.',
    });
    expect(strong.confidence).toBeGreaterThanOrEqual(0.9);
    expect(strong.signals).toEqual([]);

    const empty = evaluateOutputConfidence({ text: '   ' });
    expect(empty.confidence).toBe(0);
    expect(empty.signals).toContain('empty_output');

    const veryShort = evaluateOutputConfidence({ text: '[mock:gpt] ok' });
    expect(veryShort.confidence).toBeLessThan(DEFAULT_CONFIDENCE_THRESHOLD);
    expect(veryShort.signals).toContain('very_short_output');

    const strongHedge = evaluateOutputConfidence({
      text: "I'm not sure about this configuration without checking production.",
    });
    expect(strongHedge.confidence).toBeLessThan(DEFAULT_CONFIDENCE_THRESHOLD);
    expect(strongHedge.signals).toContain('hedging_strong');

    const multiHedge = evaluateOutputConfidence({
      text: 'Maybe the cache key is stale and it probably could be evicted.',
    });
    expect(multiHedge.confidence).toBeLessThan(DEFAULT_CONFIDENCE_THRESHOLD);
    expect(multiHedge.signals).toContain('hedging_language');

    const partial = evaluateOutputConfidence({
      text: 'Processed the main query.',
      partialFailure: true,
    });
    expect(partial.confidence).toBeLessThan(DEFAULT_CONFIDENCE_THRESHOLD);
    expect(partial.signals).toContain('partial_failure');
  });

  it('computes confidence directly on MockAdapter results', async () => {
    const adapter = new MockAdapter({
      id: 'claude',
      responseText:
        'Maybe this fixes the race condition, though perhaps another lock is needed.',
    });

    const result = await adapter.respond({ prompt: 'Fix race condition' });
    expect(result.confidence).toBeLessThan(DEFAULT_CONFIDENCE_THRESHOLD);
    expect(result.confidenceSignals).toContain('hedging_language');

    const retryRecovered = new MockAdapter({
      id: 'claude',
      failureMode: 'rate_limit_once',
      responseText: 'Maybe this retry output works.',
    });
    const retriedResult = await retryRecovered.respond({
      prompt: 'Retry with mild hedge',
    });
    expect(retriedResult.confidence).toBeLessThan(DEFAULT_CONFIDENCE_THRESHOLD);
    expect(retriedResult.confidenceSignals).toContain('retried_after_failure');
    expect(retriedResult.confidenceSignals).toContain('hedging_language');
  });

  it('parses CONFIDENCE_THRESHOLD from env defaulting to 0.6', () => {
    expect(parseEnv({}).confidenceThreshold).toBe(0.6);
    expect(parseEnv({ CONFIDENCE_THRESHOLD: '0.75' }).confidenceThreshold).toBe(
      0.75,
    );
  });

  it('routes low-confidence hedging, very short, and partial-failure tasks to needs_review', async () => {
    const hedgedAdapters = createMockRegistry({
      claude: {
        responseText:
          "I'm not sure why the lock happens; maybe check transaction isolation.",
      },
    });
    const hedgedManager = new TaskManager({
      adapters: hedgedAdapters,
      router: createRulesRouter({ registry: hedgedAdapters }),
    });

    try {
      const taskId = await hedgedManager.submitTask(
        'Debug this SQL query deadlock',
      );
      const events = await waitForTerminalTask(hedgedManager, taskId);
      expect(events[events.length - 1]?.status).toBe('needs_review');
      expect(events[events.length - 1]?.detail).toContain('Low confidence');
      const record = hedgedManager.getTask(taskId);
      expect(record?.status).toBe('needs_review');
      expect(record?.result?.confidence).toBeLessThan(
        DEFAULT_CONFIDENCE_THRESHOLD,
      );
    } finally {
      await hedgedManager.close();
    }

    const shortAdapters = createMockRegistry({
      gpt: { responseText: 'No.' },
    });
    const shortManager = new TaskManager({
      adapters: shortAdapters,
      router: createRulesRouter({ registry: shortAdapters }),
    });

    try {
      const taskId = await shortManager.submitTask('Explain photosynthesis');
      await waitForTerminalTask(shortManager, taskId);
      expect(shortManager.getTask(taskId)?.status).toBe('needs_review');
      expect(shortManager.getTask(taskId)?.result?.confidenceSignals).toContain(
        'very_short_output',
      );
    } finally {
      await shortManager.close();
    }

    const partialRetryAdapters = createMockRegistry({
      gemini: {
        failureMode: 'rate_limit_once',
        responseText: 'Maybe the vendor PDF renews in November.',
      },
    });
    const multiManager = new TaskManager({
      adapters: partialRetryAdapters,
      router: createRulesRouter({ registry: partialRetryAdapters }),
    });

    try {
      const taskId = await multiManager.submitTask(
        'Analyze this PDF vendor contract, then write a concise blog post',
      );
      await waitForTerminalTask(multiManager, taskId);
      const record = multiManager.getTask(taskId);
      expect(record?.status).toBe('needs_review');
      expect(record?.agentId).toBe('gemini');
      expect(record?.result?.confidence).toBeLessThan(
        DEFAULT_CONFIDENCE_THRESHOLD,
      );
      expect(record?.result?.confidenceSignals).toContain(
        'retried_after_failure',
      );
    } finally {
      await multiManager.close();
    }
  });
});
