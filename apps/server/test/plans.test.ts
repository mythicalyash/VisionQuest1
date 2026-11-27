import type {
  AgentCard,
  AgentId,
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  TaskEvent,
  TaskPlan,
} from '@vision-house/shared';
import { io as ioClient } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import {
  MockAdapter,
  type AdapterInput,
  type AgentAdapter,
  type MockAdapterOptions,
} from '../src/adapters/index.js';
import { createServer } from '../src/app.js';
import { parseEnv } from '../src/env.js';
import { createRulesRouter, type Router } from '../src/router/index.js';
import {
  MAX_SUMMARY_CHARS,
  TaskManager,
  selectCheapestAdapter,
  truncatePlainSummary,
} from '../src/tasks/index.js';
import { formatAgentMessageEvent, startWatchClient } from '../src/watch.js';

function createMockRegistry(
  overrides: Partial<Record<AgentId, MockAdapterOptions | AgentAdapter>> = {},
  includeIds: readonly AgentId[] = ['claude', 'gpt', 'gemini', 'grok', 'deepseek'],
) {
  const map = new Map<AgentId, AgentAdapter>();
  for (const id of includeIds) {
    const custom = overrides[id];
    if (custom && 'respond' in custom) {
      map.set(id, custom);
    } else {
      map.set(id, new MockAdapter({ id, ...(custom ?? {}) }));
    }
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

describe('multi-step TaskPlan execution, summarizer & agent:message (mock only)', () => {
  it('selects the cheapest registered adapter without hardcoded model IDs', () => {
    const full = createMockRegistry();
    expect(selectCheapestAdapter(full)?.id).toBe('deepseek');

    const noDeepSeek = createMockRegistry({}, ['claude', 'gemini', 'gpt']);
    expect(selectCheapestAdapter(noDeepSeek)?.id).toBe('gemini');
  });

  it('executes 2-step plan, summarizes via cheapest adapter (<=280 chars), passes only summary, and emits agent:message + task:handoff', async () => {
    const longStep1Transcript = `LONG_RAW_TRANSCRIPT_HEADER ${'very detailed analysis clause '.repeat(22)}END_RAW_TRANSCRIPT`;
    expect(longStep1Transcript.length).toBeGreaterThan(500);

    const claudeInputs: AdapterInput[] = [];
    const deepseekInputs: AdapterInput[] = [];
    const deepseekAdapter = new MockAdapter({
      id: 'deepseek',
      responseText: (input) => {
        deepseekInputs.push(input);
        return `Concise summary from deepseek: PDF reveals auto-renewal in Q4 and uncapped liability indemnity requiring legal redline before signing. ${'extra '.repeat(50)}`;
      },
    });
    const claudeMock = new MockAdapter({ id: 'claude' });
    const spyClaude: AgentAdapter = {
      id: 'claude',
      respond(input) {
        claudeInputs.push(input);
        return claudeMock.respond(input);
      },
    };

    const adapters = createMockRegistry({
      gemini: { responseText: longStep1Transcript },
      deepseek: deepseekAdapter,
      claude: spyClaude,
    });

    const { app, taskManager, agentService } = createServer(parseEnv({}), {
      adapters,
    });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const client = ioClient(address, { transports: ['websocket', 'polling'] });
    const watchLines: string[] = [];
    const watcher = startWatchClient(address, (line) => watchLines.push(line));

    const messages: AgentMessageEvent[] = [];
    const handoffs: HandoffEvent[] = [];
    const statuses: AgentStatusEvent[] = [];
    client.on('agent:message', (event) => messages.push(event));
    client.on('task:handoff', (event) => handoffs.push(event));
    client.on('agent:status', (event) => statuses.push(event));

    try {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          client.once('connect', () => resolve());
          client.once('connect_error', (err) => reject(err));
        }),
        new Promise<void>((resolve) => {
          watcher.once('connect', () => resolve());
        }),
      ]);

      const doneSocket = new Promise<void>((resolve) => {
        client.on('task:event', (event) => {
          if (event.status === 'done') {
            resolve();
          }
        });
      });

      const res = await fetch(`${address}/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt:
            'gemini analyses this vendor PDF contract, then claude writes the answer',
        }),
      });
      expect(res.status).toBe(202);
      const { taskId } = (await res.json()) as { taskId: string };

      await doneSocket;
      await waitForTerminalTask(taskManager, taskId);

      const record = taskManager.getTask(taskId);
      expect(record?.status).toBe('done');
      expect(record?.plan).toHaveLength(2);
      expect(record?.plan?.map((s) => s.agentId)).toEqual(['gemini', 'claude']);

      // Cheapest registered adapter (deepseek) produced <= 280-char summary
      expect(deepseekInputs).toHaveLength(1);
      expect(messages).toHaveLength(1);
      const msg = messages[0]!;
      expect(msg.taskId).toBe(taskId);
      expect(msg.from).toBe('gemini');
      expect(msg.to).toBe('claude');
      expect(msg.id.length).toBeGreaterThan(0);
      expect(msg.summary.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
      expect(msg.summary).toContain('Concise summary from deepseek:');

      // Matching task:handoff event emitted with same transition
      expect(handoffs).toHaveLength(1);
      expect(handoffs[0]).toEqual({
        taskId,
        from: 'gemini',
        to: 'claude',
        reason: msg.summary,
      });

      // Only the summary, never the raw transcript, passed into step 2
      expect(claudeInputs).toHaveLength(1);
      const step2ContextText = (claudeInputs[0]?.context ?? [])
        .map((m) => m.content)
        .join('\n');
      expect(step2ContextText).toContain(msg.summary);
      expect(step2ContextText).not.toContain('LONG_RAW_TRANSCRIPT_HEADER');
      expect(step2ContextText).not.toContain('END_RAW_TRANSCRIPT');

      // Watch formatter & server logs contain the exact summary text
      expect(formatAgentMessageEvent(msg)).toContain(msg.summary);
      expect(watchLines.some((line) => line.includes(msg.summary))).toBe(true);

      // AgentStatusService emits gemini working -> idle and claude working -> idle
      expect(
        statuses.some((s) => s.agentId === 'gemini' && s.status === 'idle'),
      ).toBe(true);
      expect(
        statuses.some((s) => s.agentId === 'claude' && s.status === 'working'),
      ).toBe(true);

      // Agent token accounting includes gemini, deepseek (summarizer), and claude
      const agentsRes = await fetch(`${address}/agents`);
      const cards = (await agentsRes.json()) as AgentCard[];
      const cardById = new Map(cards.map((c) => [c.id, c]));
      expect(cardById.get('gemini')?.tokenUsage.outputTokens).toBeGreaterThan(0);
      expect(cardById.get('deepseek')?.tokenUsage.outputTokens).toBeGreaterThan(0);
      expect(cardById.get('claude')?.tokenUsage.outputTokens).toBeGreaterThan(0);
      expect(agentService.getAgent('gemini').status).toBe('idle');
    } finally {
      watcher.disconnect();
      client.disconnect();
      await app.close();
    }
  });

  it('falls back to plain truncation <= 280 chars when cheapest summarizer fails', async () => {
    const verboseStep1 = `FallbackPrefix ${'word12345 '.repeat(50)}TailMarker`;
    const adapters = createMockRegistry({
      gemini: { responseText: verboseStep1 },
      deepseek: { failureMode: 'unknown' },
    });

    const manager = new TaskManager({
      adapters,
      router: createRulesRouter({ registry: adapters }),
    });

    const emittedMessages: AgentMessageEvent[] = [];
    manager.events.onAgentMessage((m) => emittedMessages.push(m));

    try {
      const taskId = await manager.submitTask(
        'Analyze this PDF contract, then write a concise blog post',
      );
      await waitForTerminalTask(manager, taskId);

      const record = manager.getTask(taskId);
      expect(record?.status).toBe('done');
      expect(emittedMessages).toHaveLength(1);
      const summary = emittedMessages[0]!.summary;
      expect(summary.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
      expect(summary).toBe(truncatePlainSummary(verboseStep1, MAX_SUMMARY_CHARS));
      expect(summary).toMatch(/\.\.\.$/);
    } finally {
      await manager.close();
    }
  });

  it('enforces hard cap of max 3 steps and max 1 retry per step', async () => {
    const fourStepPlan: TaskPlan = [
      { agentId: 'grok', instruction: 'Step 1' },
      { agentId: 'gemini', instruction: 'Step 2' },
      { agentId: 'deepseek', instruction: 'Step 3' },
      { agentId: 'claude', instruction: 'Step 4' },
    ];
    let grokCalls = 0;
    const grokSpy: AgentAdapter = {
      id: 'grok',
      async respond(input) {
        grokCalls += 1;
        return new MockAdapter({ id: 'grok' }).respond(input);
      },
    };
    const overCapAdapters = createMockRegistry({ grok: grokSpy });
    const overCapRouter: Router = {
      route: () => ({
        agentId: 'grok',
        reason: 'Over-cap synthetic plan',
        confidence: 0.9,
        alternatives: ['claude'],
        plan: fourStepPlan,
      }),
    };
    const overCapManager = new TaskManager({
      adapters: overCapAdapters,
      router: overCapRouter,
    });

    try {
      const taskId = await overCapManager.submitTask('Trigger 4-step plan');
      await waitForTerminalTask(overCapManager, taskId);
      expect(overCapManager.getTask(taskId)?.status).toBe('failed');
      expect(overCapManager.getTask(taskId)?.error?.message).toContain('3');
      expect(grokCalls).toBe(0);
    } finally {
      await overCapManager.close();
    }

    // Transient failure recovers after 1 retry (exactly 2 total calls, never 4)
    const recoveringGemini = new MockAdapter({
      id: 'gemini',
      failureMode: 'rate_limit_once',
      responseText: 'Recovered on retry 1',
    });
    const retryAdapters = createMockRegistry({ gemini: recoveringGemini });
    const retryManager = new TaskManager({
      adapters: retryAdapters,
      router: createRulesRouter({ registry: retryAdapters }),
    });

    try {
      const taskId = await retryManager.submitTask(
        'Analyze this PDF contract, then write a concise blog post',
      );
      await waitForTerminalTask(retryManager, taskId);
      expect(retryManager.getTask(taskId)?.status).toBe('done');
      expect(recoveringGemini.callCount).toBe(2);
      expect(retryManager.getTask(taskId)?.stepResults?.[0]?.attempts).toBe(2);
    } finally {
      await retryManager.close();
    }

    // Persistent failure stops after 1 retry (exactly 2 total calls) and fails cleanly
    const persistentGemini = new MockAdapter({
      id: 'gemini',
      failureMode: 'rate_limit',
    });
    const failAdapters = createMockRegistry({ gemini: persistentGemini });
    const failManager = new TaskManager({
      adapters: failAdapters,
      router: createRulesRouter({ registry: failAdapters }),
    });

    try {
      const taskId = await failManager.submitTask(
        'Analyze this PDF contract, then write a concise blog post',
      );
      await waitForTerminalTask(failManager, taskId);
      expect(failManager.getTask(taskId)?.status).toBe('failed');
      expect(persistentGemini.callCount).toBe(2);
    } finally {
      await failManager.close();
    }
  });
});
