import type {
  AgentId,
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  LibraryNote,
  LibraryNoteReadEvent,
  TaskEvent,
} from '@vision-house/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import {
  createAdapterRegistry,
  createMockAdapter,
  type AdapterRegistry,
  type AgentAdapter,
} from './adapters/index.js';
import { AgentStatusService } from './agents/index.js';
import type { ServerEnv } from './env.js';
import { LibraryNotesStore } from './library/index.js';
import { createRulesRouter, type Router } from './router/index.js';
import { registerAgentRoutes } from './routes/agents.js';
import { registerDebugRoutes } from './routes/debug.js';
import { registerLibraryRoutes } from './routes/library.js';
import { registerTaskRoutes } from './routes/tasks.js';
import { attachSocketServer, type AppSocketServer } from './socket.js';
import { TaskManager, type TaskQueue } from './tasks/index.js';

const ALL_AGENT_IDS: readonly AgentId[] = [
  'claude',
  'gpt',
  'gemini',
  'grok',
  'deepseek',
];

export interface CreateServerDeps {
  adapters?: Pick<AdapterRegistry, 'get' | 'has' | 'list'>;
  router?: Router;
  queue?: TaskQueue;
  taskManager?: TaskManager;
  library?: LibraryNotesStore;
}

export interface ServerContext {
  app: FastifyInstance;
  io: AppSocketServer;
  taskManager: TaskManager;
  agentService: AgentStatusService;
  library: LibraryNotesStore;
  usingMockAdapters: boolean;
}

function createMockFallbackRegistry(): Pick<
  AdapterRegistry,
  'get' | 'has' | 'list'
> {
  const map = new Map<AgentId, AgentAdapter>();
  for (const id of ALL_AGENT_IDS) {
    map.set(id, createMockAdapter({ id }));
  }
  return {
    get: (id) => map.get(id),
    has: (id) => map.has(id),
    list: () => Array.from(map.values()),
  };
}

/** Create the Fastify application, wire TaskManager + AgentStatusService, and attach Socket.io. */
export function createServer(
  env: ServerEnv,
  deps: CreateServerDeps = {},
): ServerContext {
  const app = Fastify({ logger: false });
  const io = attachSocketServer(app.server, env.corsOrigin);

  const envRegistry = deps.adapters ?? createAdapterRegistry(env);
  const usingMockAdapters =
    deps.adapters === undefined && envRegistry.list().length === 0;
  const adapters = usingMockAdapters
    ? createMockFallbackRegistry()
    : envRegistry;

  const router = deps.router ?? createRulesRouter({ registry: adapters });
  const library = deps.library ?? new LibraryNotesStore();
  const taskManager =
    deps.taskManager ??
    new TaskManager({
      adapters,
      router,
      queue: deps.queue,
      library,
      confidenceThreshold: env.confidenceThreshold,
    });
  const agentService = new AgentStatusService({
    adapters,
    taskManager,
    env,
    usingMockAdapters,
  });

  const broadcastTaskEvent = (event: TaskEvent): void => {
    io.emit('task:event', event);
  };
  const broadcastAgentStatus = (event: AgentStatusEvent): void => {
    io.emit('agent:status', event);
  };
  const broadcastAgentMessage = (event: AgentMessageEvent): void => {
    io.emit('agent:message', event);
  };
  const broadcastTaskHandoff = (event: HandoffEvent): void => {
    io.emit('task:handoff', event);
  };
  const broadcastLibraryNoteAdded = (note: LibraryNote): void => {
    io.emit('library:note_added', note);
  };
  const broadcastLibraryNoteRead = (event: LibraryNoteReadEvent): void => {
    io.emit('library:note_read', event);
  };

  taskManager.events.onTaskEvent(broadcastTaskEvent);
  taskManager.events.onAgentMessage(broadcastAgentMessage);
  taskManager.events.onTaskHandoff(broadcastTaskHandoff);
  agentService.onAgentStatus(broadcastAgentStatus);
  library.onNoteAdded(broadcastLibraryNoteAdded);
  library.onNoteRead(broadcastLibraryNoteRead);

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Access-Control-Allow-Origin', env.corsOrigin);
    reply.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    reply.header('Access-Control-Allow-Headers', 'Content-Type');
    if (request.method === 'OPTIONS') {
      return reply.status(204).send();
    }
  });

  app.get('/health', async () => ({
    ok: true,
    service: 'vision-house-server',
  }));
  registerTaskRoutes(app, taskManager);
  registerAgentRoutes(app, agentService);
  registerLibraryRoutes(app, library);
  if (env.nodeEnv !== 'production') {
    registerDebugRoutes(app, io);
  }

  app.addHook('onClose', async () => {
    taskManager.events.offTaskEvent(broadcastTaskEvent);
    taskManager.events.offAgentMessage(broadcastAgentMessage);
    taskManager.events.offTaskHandoff(broadcastTaskHandoff);
    agentService.offAgentStatus(broadcastAgentStatus);
    library.offNoteAdded(broadcastLibraryNoteAdded);
    library.offNoteRead(broadcastLibraryNoteRead);
    agentService.close();
    await taskManager.close();
    await io.close();
  });

  return { app, io, taskManager, agentService, library, usingMockAdapters };
}
