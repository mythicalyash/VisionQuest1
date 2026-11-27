import type { AgentId, TaskEvent } from '@vision-house/shared';
import { describe, expect, it } from 'vitest';
import {
  MockAdapter,
  type AgentAdapter,
  type MockAdapterOptions,
} from '../src/adapters/index.js';
import { createServer } from '../src/app.js';
import { parseEnv } from '../src/env.js';
import { createRulesRouter } from '../src/router/index.js';
import {
  InvalidTaskTransitionError,
  TaskManager,
  assertValidTransition,
  validateTaskTransition,
  type TaskJobHandler,
  type TaskJobPayload,
  type TaskQueue,
} from '../src/tasks/index.js';
import { formatTaskEvent, startWatchClient } from '../src/watch.js';

function createMockAdapters(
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

function waitForTerminalTaskEvent(
  manager: TaskManager,
  taskId: string,
): Promise<TaskEvent[]> {
  return new Promise((resolve) => {
    const collected: TaskEvent[] = [];
    const existing = manager.getTask(taskId);
    if (existing) {
      collected.push(...existing.events);
      const last = collected[collected.length - 1];
      if (
        last &&
        (last.status === 'done' ||
          last.status === 'needs_review' ||
          last.status === 'failed')
      ) {
        resolve(collected);
        return;
      }
    }

    const listener = (event: TaskEvent): void => {
      if (event.taskId !== taskId) {
        return;
      }
      collected.push(event);
      if (
        event.status === 'done' ||
        event.status === 'needs_review' ||
        event.status === 'failed'
      ) {
        manager.events.offTaskEvent(listener);
        resolve(collected);
      }
    };

    manager.events.onTaskEvent(listener);
  });
}

describe('task lifecycle transitions', () => {
  it('allows all documented valid transitions including waiting_on_tool', () => {
    expect(validateTaskTransition('queued', 'assigned')).toBe(true);
    expect(validateTaskTransition('assigned', 'working')).toBe(true);
    expect(validateTaskTransition('working', 'waiting_on_tool')).toBe(true);
    expect(validateTaskTransition('waiting_on_tool', 'working')).toBe(true);
    expect(validateTaskTransition('waiting_on_tool', 'done')).toBe(true);
    expect(validateTaskTransition('working', 'done')).toBe(true);
    expect(validateTaskTransition('working', 'needs_review')).toBe(true);
    expect(validateTaskTransition('working', 'failed')).toBe(true);
    expect(() => assertValidTransition('working', 'done')).not.toThrow();
  });

  it('rejects illegal transitions with InvalidTaskTransitionError', () => {
    const illegalPairs: Array<
      [Parameters<typeof assertValidTransition>[0], Parameters<typeof assertValidTransition>[1]]
    > = [
      ['queued', 'working'],
      ['queued', 'waiting_on_tool'],
      ['queued', 'done'],
      ['queued', 'needs_review'],
      ['assigned', 'done'],
      ['assigned', 'queued'],
      ['assigned', 'needs_review'],
      ['working', 'queued'],
      ['working', 'assigned'],
      ['done', 'working'],
      ['done', 'failed'],
      ['needs_review', 'done'],
      ['failed', 'assigned'],
    ];

    for (const [from, to] of illegalPairs) {
      expect(validateTaskTransition(from, to)).toBe(false);
      expect(() => assertValidTransition(from, to)).toThrow(
        InvalidTaskTransitionError,
      );
    }
  });
});

describe('TaskManager execution and TaskQueue abstraction (mock only)', () => {
  it('executes queued -> assigned -> working -> done and emits ordered TaskEvents', async () => {
    const adapters = createMockAdapters();
    const router = createRulesRouter({ registry: adapters });
    const manager = new TaskManager({ adapters, router });

    try {
      const seen: TaskEvent[] = [];
      manager.events.onTaskEvent((event) => {
        seen.push(event);
      });

      const taskId = await manager.submitTask(
        'Refactor this TypeScript function and add unit tests',
      );
      await waitForTerminalTaskEvent(manager, taskId);

      expect(seen.map((event) => event.status)).toEqual([
        'queued',
        'assigned',
        'working',
        'done',
      ]);
      expect(seen[0]?.agentId).toBeUndefined();
      expect(seen[1]?.agentId).toBe('claude');
      expect(seen[2]?.agentId).toBe('claude');
      expect(seen[3]?.agentId).toBe('claude');

      const record = manager.getTask(taskId);
      expect(record?.status).toBe('done');
      expect(record?.result?.text).toBe(
        '[mock:claude] Refactor this TypeScript function and add unit tests',
      );
      expect(record?.events).toHaveLength(4);
    } finally {
      await manager.close();
    }
  });

  it('transitions to needs_review when adapter result is empty or flagged', async () => {
    const emptyAdapters = createMockAdapters({
      claude: { responseText: '   ' },
    });
    const emptyManager = new TaskManager({
      adapters: emptyAdapters,
      router: createRulesRouter({ registry: emptyAdapters }),
    });

    try {
      const emptyEvents: TaskEvent[] = [];
      emptyManager.events.onTaskEvent((event) => emptyEvents.push(event));

      const emptyTaskId = await emptyManager.submitTask(
        'Debug this TypeScript function',
      );
      await waitForTerminalTaskEvent(emptyManager, emptyTaskId);
      expect(emptyEvents.map((e) => e.status)).toEqual([
        'queued',
        'assigned',
        'working',
        'needs_review',
      ]);
      expect(emptyManager.getTask(emptyTaskId)?.status).toBe('needs_review');
    } finally {
      await emptyManager.close();
    }

    const flaggedAdapters = createMockAdapters({
      deepseek: {
        flagged: true,
        flagReason: 'Low confidence derivation',
      },
    });
    const flaggedManager = new TaskManager({
      adapters: flaggedAdapters,
      router: createRulesRouter({ registry: flaggedAdapters }),
    });

    try {
      const flaggedTaskId = await flaggedManager.submitTask(
        'Solve the integral of x^2 dx',
      );
      const events = await waitForTerminalTaskEvent(
        flaggedManager,
        flaggedTaskId,
      );
      expect(events.map((e) => e.status)).toEqual([
        'queued',
        'assigned',
        'working',
        'needs_review',
      ]);
      expect(events[3]?.detail).toBe('Low confidence derivation');
    } finally {
      await flaggedManager.close();
    }
  });

  it('transitions to failed when adapter throws AdapterError', async () => {
    const adapters = createMockAdapters({
      claude: { failureMode: 'auth' },
    });
    const manager = new TaskManager({
      adapters,
      router: createRulesRouter({ registry: adapters }),
    });

    try {
      const events: TaskEvent[] = [];
      manager.events.onTaskEvent((event) => events.push(event));

      const taskId = await manager.submitTask(
        'Refactor this TypeScript function',
      );
      await waitForTerminalTaskEvent(manager, taskId);

      expect(events.map((e) => e.status)).toEqual([
        'queued',
        'assigned',
        'working',
        'failed',
      ]);
      const record = manager.getTask(taskId);
      expect(record?.status).toBe('failed');
      expect(record?.error?.kind).toBe('auth');
    } finally {
      await manager.close();
    }
  });

  it('validates direct transition calls and supports swappable TaskQueue', async () => {
    const enqueued: TaskJobPayload[] = [];
    let registeredHandler: TaskJobHandler | undefined;

    const customQueue: TaskQueue = {
      async enqueue(job) {
        enqueued.push(job);
      },
      process(handler) {
        registeredHandler = handler;
      },
      async close() {},
    };

    const adapters = createMockAdapters();
    const manager = new TaskManager({
      adapters,
      router: createRulesRouter({ registry: adapters }),
      queue: customQueue,
    });

    const taskId = await manager.submitTask('Hello custom queue');
    expect(enqueued).toHaveLength(1);
    expect(manager.getTask(taskId)?.status).toBe('queued');

    // Illegal jump directly from queued -> done must throw
    expect(() => manager.transition(taskId, 'done')).toThrow(
      InvalidTaskTransitionError,
    );

    // Manually exercise waiting_on_tool cycle and verify illegal post-done fails
    await registeredHandler!(enqueued[0]!);
    expect(manager.getTask(taskId)?.status).toBe('done');
    expect(() => manager.transition(taskId, 'working')).toThrow(
      InvalidTaskTransitionError,
    );
  });
});

describe('Fastify /tasks routes and Socket.io watch broadcast', () => {
  it('validates POST /tasks and returns 404 on unknown GET /tasks/:id', async () => {
    const adapters = createMockAdapters();
    const { app } = createServer(parseEnv({}), { adapters });

    try {
      const invalid = await app.inject({
        method: 'POST',
        url: '/tasks',
        payload: { prompt: '   ' },
      });
      expect(invalid.statusCode).toBe(400);

      const missing = await app.inject({
        method: 'GET',
        url: '/tasks/does-not-exist',
      });
      expect(missing.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('broadcasts full TaskEvent sequence over Socket.io when POST /tasks is called', async () => {
    const adapters = createMockAdapters();
    const { app, taskManager } = createServer(parseEnv({}), { adapters });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });

    const printedLines: string[] = [];
    const socket = startWatchClient(address, (line) => {
      printedLines.push(line);
    });

    try {
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', () => resolve());
        socket.once('connect_error', (err) => reject(err));
      });

      const received: TaskEvent[] = [];
      const donePromise = new Promise<void>((resolve) => {
        socket.on('task:event', (event) => {
          received.push(event);
          if (event.status === 'done') {
            resolve();
          }
        });
      });

      const postResponse = await fetch(`${address}/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Refactor this TypeScript function and add unit tests',
        }),
      });
      expect(postResponse.status).toBe(202);
      const created = (await postResponse.json()) as {
        taskId: string;
        status: string;
      };
      expect(created.taskId).toBeTruthy();
      expect(created.status).toBe('queued');

      await donePromise;
      await waitForTerminalTaskEvent(taskManager, created.taskId);

      const taskEvents = received.filter((e) => e.taskId === created.taskId);
      expect(taskEvents.map((e) => e.status)).toEqual([
        'queued',
        'assigned',
        'working',
        'done',
      ]);

      const formatted = formatTaskEvent(taskEvents[3]!);
      expect(formatted).toContain(created.taskId);
      expect(formatted).toContain('done');
      expect(formatted).toContain('agent=claude');
      expect(printedLines.some((line) => line.includes(created.taskId))).toBe(
        true,
      );

      const getResponse = await fetch(`${address}/tasks/${created.taskId}`);
      expect(getResponse.status).toBe(200);
      const taskRecord = (await getResponse.json()) as {
        taskId: string;
        status: string;
        agentId: string;
        events: TaskEvent[];
      };
      expect(taskRecord.status).toBe('done');
      expect(taskRecord.agentId).toBe('claude');
      expect(taskRecord.events.map((e) => e.status)).toEqual([
        'queued',
        'assigned',
        'working',
        'done',
      ]);
    } finally {
      socket.disconnect();
      await app.close();
    }
  });
});
