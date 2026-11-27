import type {
  AgentCard,
  AgentId,
  AgentStatusEvent,
} from '@vision-house/shared';
import { describe, expect, it } from 'vitest';
import { MockAdapter, type AgentAdapter } from '../src/adapters/index.js';
import {
  AgentStatusService,
  agentCardSchema,
  agentCardsResponseSchema,
  agentStatusEventSchema,
} from '../src/agents/index.js';
import { createServer } from '../src/app.js';
import { parseEnv } from '../src/env.js';
import { createRulesRouter } from '../src/router/index.js';
import { TaskManager } from '../src/tasks/index.js';
import { formatAgentStatusEvent, startWatchClient } from '../src/watch.js';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createPartialAdapters(adapters: AgentAdapter[]) {
  const map = new Map<AgentId, AgentAdapter>();
  for (const adapter of adapters) {
    map.set(adapter.id, adapter);
  }
  return {
    get: (id: AgentId) => map.get(id),
    has: (id: AgentId) => map.has(id),
    list: () => Array.from(map.values()),
  };
}

describe('Agent Card status derivation and API (mock only)', () => {
  it('derives offline for unregistered adapters and idle for registered ones', () => {
    const adapters = createPartialAdapters([
      new MockAdapter({ id: 'claude' }),
      new MockAdapter({ id: 'gpt' }),
    ]);
    const router = createRulesRouter({ registry: adapters });
    const taskManager = new TaskManager({ adapters, router });
    const service = new AgentStatusService({
      adapters,
      taskManager,
      env: parseEnv({ ANTHROPIC_MODEL: 'mock-claude-model' }),
      usingMockAdapters: true,
    });

    const cards = service.getAgents();
    expect(() => agentCardsResponseSchema.parse(cards)).not.toThrow();

    const byId = new Map(cards.map((card) => [card.id, card]));
    expect(byId.get('claude')?.status).toBe('idle');
    expect(byId.get('claude')?.modelLabel).toBe('mock-claude-model');
    expect(byId.get('gpt')?.status).toBe('idle');
    expect(byId.get('gemini')?.status).toBe('offline');
    expect(byId.get('gemini')?.modelLabel).toBe('unconfigured');
    expect(byId.get('grok')?.status).toBe('offline');
    expect(byId.get('deepseek')?.status).toBe('offline');

    service.close();
  });

  it('derives working during active tasks, idle after completion, and accumulates tokenUsage', async () => {
    const gate = createDeferred<void>();
    const claudeMock = new MockAdapter({ id: 'claude' });
    const gatedClaude: AgentAdapter = {
      id: 'claude',
      async respond(input) {
        await gate.promise;
        return claudeMock.respond(input);
      },
    };

    const adapters = createPartialAdapters([
      gatedClaude,
      new MockAdapter({ id: 'gpt' }),
    ]);
    const taskManager = new TaskManager({
      adapters,
      router: createRulesRouter({ registry: adapters }),
    });
    const service = new AgentStatusService({
      adapters,
      taskManager,
      env: parseEnv({}),
      usingMockAdapters: true,
    });

    const emitted: AgentStatusEvent[] = [];
    service.onAgentStatus((event) => emitted.push(event));

    try {
      const workingSeen = new Promise<void>((resolve) => {
        const listener = (event: AgentStatusEvent): void => {
          if (event.agentId === 'claude' && event.status === 'working') {
            service.offAgentStatus(listener);
            resolve();
          }
        };
        service.onAgentStatus(listener);
      });

      const taskId = await taskManager.submitTask(
        'Refactor this TypeScript function and add unit tests',
      );
      await workingSeen;

      const midCard = service.getAgent('claude');
      expect(midCard.status).toBe('working');
      expect(midCard.currentTaskId).toBe(taskId);
      expect(service.getAgent('gpt').status).toBe('idle');

      // Exercise waiting_on_tool -> still derived as working
      taskManager.transition(taskId, 'waiting_on_tool', { agentId: 'claude' });
      expect(service.getAgent('claude').status).toBe('working');
      taskManager.transition(taskId, 'working', { agentId: 'claude' });

      const idleSeen = new Promise<void>((resolve) => {
        const listener = (event: AgentStatusEvent): void => {
          if (event.agentId === 'claude' && event.status === 'idle') {
            service.offAgentStatus(listener);
            resolve();
          }
        };
        service.onAgentStatus(listener);
      });

      gate.resolve();
      await idleSeen;

      const afterFirst = service.getAgent('claude');
      expect(afterFirst.status).toBe('idle');
      expect(afterFirst.currentTaskId).toBeUndefined();
      expect(afterFirst.tokenUsage.inputTokens).toBeGreaterThan(0);
      expect(afterFirst.tokenUsage.outputTokens).toBeGreaterThan(0);

      // Should emit only status transitions: working, then idle (no duplicate working)
      expect(emitted.map((e) => `${e.agentId}:${e.status}`)).toEqual([
        'claude:working',
        'claude:idle',
      ]);
      for (const event of emitted) {
        expect(() => agentStatusEventSchema.parse(event)).not.toThrow();
      }

      // Second task accumulates token totals rather than overwriting them
      const firstTotalIn = afterFirst.tokenUsage.inputTokens;
      const firstTotalOut = afterFirst.tokenUsage.outputTokens;
      const secondIdleSeen = new Promise<void>((resolve) => {
        const listener = (event: AgentStatusEvent): void => {
          if (event.agentId === 'claude' && event.status === 'idle') {
            service.offAgentStatus(listener);
            resolve();
          }
        };
        service.onAgentStatus(listener);
      });

      await taskManager.submitTask('Debug this TypeScript regex');
      await secondIdleSeen;

      const afterSecond = service.getAgent('claude');
      expect(afterSecond.tokenUsage.inputTokens).toBeGreaterThan(firstTotalIn);
      expect(afterSecond.tokenUsage.outputTokens).toBeGreaterThan(firstTotalOut);
    } finally {
      service.close();
      await taskManager.close();
    }
  });

  it('serves GET /agents, GET /agents/:id, and broadcasts agent:status to watch client', async () => {
    const gate = createDeferred<void>();
    const claudeMock = new MockAdapter({ id: 'claude' });
    const gatedClaude: AgentAdapter = {
      id: 'claude',
      async respond(input) {
        await gate.promise;
        return claudeMock.respond(input);
      },
    };
    const adapters = createPartialAdapters([
      gatedClaude,
      new MockAdapter({ id: 'gpt' }),
    ]);

    const { app } = createServer(parseEnv({}), { adapters });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });

    const watchLines: string[] = [];
    const socket = startWatchClient(address, (line) => watchLines.push(line));

    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', (err) => reject(err));
      });

      const unknownRes = await fetch(`${address}/agents/unknown`);
      expect(unknownRes.status).toBe(404);

      const statusEvents: AgentStatusEvent[] = [];
      const gotWorking = new Promise<void>((resolve) => {
        socket.on('agent:status', (event) => {
          statusEvents.push(event);
          if (event.agentId === 'claude' && event.status === 'working') {
            resolve();
          }
        });
      });
      const gotIdle = new Promise<void>((resolve) => {
        socket.on('agent:status', (event) => {
          if (event.agentId === 'claude' && event.status === 'idle') {
            resolve();
          }
        });
      });

      const postRes = await fetch(`${address}/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Refactor this TypeScript function and add unit tests',
        }),
      });
      expect(postRes.status).toBe(202);
      const { taskId } = (await postRes.json()) as { taskId: string };

      await gotWorking;

      const listWorkingRes = await fetch(`${address}/agents`);
      expect(listWorkingRes.status).toBe(200);
      const listWorking = agentCardsResponseSchema.parse(
        await listWorkingRes.json(),
      );
      const workingClaude = listWorking.find((c) => c.id === 'claude');
      expect(workingClaude?.status).toBe('working');
      expect(workingClaude?.currentTaskId).toBe(taskId);
      expect(listWorking.find((c) => c.id === 'gemini')?.status).toBe(
        'offline',
      );

      gate.resolve();
      await gotIdle;

      const claudeRes = await fetch(`${address}/agents/claude`);
      expect(claudeRes.status).toBe(200);
      const idleClaude: AgentCard = agentCardSchema.parse(
        await claudeRes.json(),
      );
      expect(idleClaude.status).toBe('idle');
      expect(idleClaude.currentTaskId).toBeUndefined();
      expect(idleClaude.tokenUsage.inputTokens).toBeGreaterThan(0);

      expect(statusEvents.map((e) => `${e.agentId}:${e.status}`)).toEqual([
        'claude:working',
        'claude:idle',
      ]);
      expect(
        formatAgentStatusEvent(statusEvents[0]!),
      ).toContain('agent:status');
      expect(watchLines.some((line) => line.includes('agent:status'))).toBe(
        true,
      );
    } finally {
      socket.disconnect();
      await app.close();
    }
  });
});
