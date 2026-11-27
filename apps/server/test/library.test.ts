import type {
  AgentId,
  LibraryNote,
  LibraryNoteReadEvent,
  TaskEvent,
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
import {
  LibraryNotesStore,
  LibraryNoteValidationError,
  MAX_LIBRARY_NOTE_CHARS,
  capLibraryNoteContent,
} from '../src/library/index.js';
import {
  formatLibraryNoteAddedEvent,
  formatLibraryNoteReadEvent,
  startWatchClient,
} from '../src/watch.js';

function createMockRegistry(
  overrides: Partial<Record<AgentId, MockAdapterOptions | AgentAdapter>> = {},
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

describe('Shared Library notes store, routes & cross-agent collaboration (mock only)', () => {
  it('enforces the 500-character cap on direct deposits and caps auto-deposits cleanly', () => {
    const store = new LibraryNotesStore();

    expect(() =>
      store.deposit({ authorAgentId: 'claude', content: '   ' }),
    ).toThrow(LibraryNoteValidationError);

    expect(() =>
      store.deposit({
        authorAgentId: 'claude',
        content: 'a'.repeat(MAX_LIBRARY_NOTE_CHARS + 1),
      }),
    ).toThrow(LibraryNoteValidationError);

    const exact500 = store.deposit({
      authorAgentId: 'gemini',
      title: 'Exact limit',
      content: 'b'.repeat(MAX_LIBRARY_NOTE_CHARS),
    });
    expect(exact500.content).toHaveLength(MAX_LIBRARY_NOTE_CHARS);

    const longText = `Important contract summary ${'clause '.repeat(120)}end.`;
    const capped = store.depositCapped({
      authorAgentId: 'gemini',
      content: longText,
    });
    expect(capped).toBeDefined();
    expect(capped!.content.length).toBeLessThanOrEqual(MAX_LIBRARY_NOTE_CHARS);
    expect(capLibraryNoteContent(longText).length).toBeLessThanOrEqual(
      MAX_LIBRARY_NOTE_CHARS,
    );
  });

  it('serves POST /library/notes, GET /library/notes, GET /library/notes/:id?reader=..., and emits Socket.io events', async () => {
    const adapters = createMockRegistry();
    const { app } = createServer(parseEnv({}), { adapters });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });

    const socket = ioClient(address, { transports: ['websocket', 'polling'] });
    const watchLines: string[] = [];
    const watcher = startWatchClient(address, (line) => watchLines.push(line));

    const addedEvents: LibraryNote[] = [];
    const readEvents: LibraryNoteReadEvent[] = [];
    socket.on('library:note_added', (note) => addedEvents.push(note));
    socket.on('library:note_read', (event) => readEvents.push(event));

    try {
      await Promise.all([
        new Promise<void>((resolve, reject) => {
          socket.once('connect', () => resolve());
          socket.once('connect_error', (err) => reject(err));
        }),
        new Promise<void>((resolve) => {
          watcher.once('connect', () => resolve());
        }),
      ]);

      const tooLongRes = await fetch(`${address}/library/notes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          authorAgentId: 'gemini',
          content: 'x'.repeat(MAX_LIBRARY_NOTE_CHARS + 10),
        }),
      });
      expect(tooLongRes.status).toBe(400);

      const addedPromise = new Promise<void>((resolve) => {
        socket.once('library:note_added', () => resolve());
      });
      const createRes = await fetch(`${address}/library/notes`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          authorAgentId: 'gemini',
          title: 'Renewal Deadline',
          content: 'Contract renews Nov 15 unless terminated 60 days prior.',
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as LibraryNote;
      expect(created.authorAgentId).toBe('gemini');

      await addedPromise;
      expect(addedEvents).toHaveLength(1);
      expect(addedEvents[0]?.id).toBe(created.id);
      expect(formatLibraryNoteAddedEvent(created)).toContain('library:note_added');

      const listRes = await fetch(`${address}/library/notes`);
      expect(listRes.status).toBe(200);
      const listed = (await listRes.json()) as LibraryNote[];
      expect(listed).toHaveLength(1);

      const readPromise = new Promise<void>((resolve) => {
        socket.once('library:note_read', () => resolve());
      });
      const readRes = await fetch(
        `${address}/library/notes/${created.id}?reader=claude`,
      );
      expect(readRes.status).toBe(200);
      const readBody = (await readRes.json()) as LibraryNote;
      expect(readBody.content).toBe(created.content);

      await readPromise;
      expect(readEvents).toHaveLength(1);
      expect(readEvents[0]?.noteId).toBe(created.id);
      expect(readEvents[0]?.readerAgentId).toBe('claude');
      expect(formatLibraryNoteReadEvent(readEvents[0]!)).toContain(
        'library:note_read',
      );
      expect(
        watchLines.some((line) => line.includes('library:note_added')),
      ).toBe(true);
    } finally {
      watcher.disconnect();
      socket.disconnect();
      await app.close();
    }
  });

  it('lets one agent deposit a <=500-char note during a task and another agent read it on a follow-up task', async () => {
    const verboseGeminiOutput = `SHARED_FACT: Enterprise tier includes 99.95% SLA. ${'Background audit detail '.repeat(35)}`;
    const claudeInputs: AdapterInput[] = [];
    const claudeMock = new MockAdapter({ id: 'claude' });
    const spyClaude: AgentAdapter = {
      id: 'claude',
      respond(input) {
        claudeInputs.push(input);
        return claudeMock.respond(input);
      },
    };

    const adapters = createMockRegistry({
      gemini: { responseText: verboseGeminiOutput },
      claude: spyClaude,
    });
    const { app, taskManager, library } = createServer(parseEnv({}), {
      adapters,
    });
    const address = await app.listen({ port: 0, host: '127.0.0.1' });

    try {
      const doneFirst = new Promise<void>((resolve) => {
        const listener = (event: TaskEvent): void => {
          if (event.status === 'done' && event.agentId === 'gemini') {
            taskManager.events.offTaskEvent(listener);
            resolve();
          }
        };
        taskManager.events.onTaskEvent(listener);
      });

      const depositTaskRes = await fetch(`${address}/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt:
            'Analyze this PDF contract and leave a short note in the shared library',
        }),
      });
      expect(depositTaskRes.status).toBe(202);
      await doneFirst;

      const deposited = library.list();
      expect(deposited).toHaveLength(1);
      expect(deposited[0]?.authorAgentId).toBe('gemini');
      expect(deposited[0]?.content.length).toBeLessThanOrEqual(
        MAX_LIBRARY_NOTE_CHARS,
      );
      expect(deposited[0]?.content).toContain(
        'SHARED_FACT: Enterprise tier includes 99.95% SLA.',
      );

      const readEvents: LibraryNoteReadEvent[] = [];
      library.onNoteRead((e) => readEvents.push(e));

      const doneSecond = new Promise<void>((resolve) => {
        const listener = (event: TaskEvent): void => {
          if (event.status === 'done' && event.agentId === 'claude') {
            taskManager.events.offTaskEvent(listener);
            resolve();
          }
        };
        taskManager.events.onTaskEvent(listener);
      });

      const readTaskRes = await fetch(`${address}/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt:
            'Read the shared library notes and write a concise blog post explaining the SLA',
        }),
      });
      expect(readTaskRes.status).toBe(202);
      await doneSecond;

      expect(readEvents).toHaveLength(1);
      expect(readEvents[0]?.readerAgentId).toBe('claude');
      expect(readEvents[0]?.noteId).toBe(deposited[0]?.id);
      expect(claudeInputs).toHaveLength(1);
      const claudeCtx = (claudeInputs[0]?.context ?? [])
        .map((m) => m.content)
        .join('\n');
      expect(claudeCtx).toContain('Shared Library Note from gemini');
      expect(claudeCtx).toContain(deposited[0]!.content);
    } finally {
      await app.close();
    }
  });
});
