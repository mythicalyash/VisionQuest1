import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type {
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  LibraryNote,
  LibraryNoteReadEvent,
  TaskEvent,
} from '@vision-house/shared';
import { io, type Socket } from 'socket.io-client';
import { loadRootEnv, parseEnv } from './env.js';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from './socket.js';

/** Pretty-print a TaskEvent line for terminal output. */
export function formatTaskEvent(event: TaskEvent): string {
  const timestamp = new Date(event.ts).toISOString();
  const agent = event.agentId ?? '-';
  const detail = event.detail ? ` | ${event.detail}` : '';
  return `[${timestamp}] ${event.taskId} | ${event.status.padEnd(15)} | agent=${agent}${detail}`;
}

/** Pretty-print an AgentStatusEvent line for terminal output. */
export function formatAgentStatusEvent(event: AgentStatusEvent): string {
  const timestamp = new Date(event.ts).toISOString();
  const taskPart = event.currentTaskId ? ` | task=${event.currentTaskId}` : '';
  const tokensPart = ` | tokens=${event.tokenUsage.inputTokens}+${event.tokenUsage.outputTokens}`;
  return `[${timestamp}] agent:status | ${event.agentId.padEnd(8)} | ${event.status}${taskPart}${tokensPart}`;
}

/** Pretty-print a HandoffEvent line for terminal output. */
export function formatHandoffEvent(event: HandoffEvent): string {
  return `[${new Date().toISOString()}] task:handoff | ${event.taskId} | ${event.from} -> ${event.to} | ${event.reason}`;
}

/** Pretty-print an AgentMessageEvent line for terminal output. */
export function formatAgentMessageEvent(event: AgentMessageEvent): string {
  return `[${new Date().toISOString()}] agent:message | ${event.id} | ${event.taskId} | ${event.from} -> ${event.to} | ${event.summary}`;
}

/** Pretty-print a LibraryNote deposit line for terminal output. */
export function formatLibraryNoteAddedEvent(note: LibraryNote): string {
  return `[${new Date(note.createdAt).toISOString()}] library:note_added | ${note.id} | by=${note.authorAgentId} | ${note.content}`;
}

/** Pretty-print a LibraryNote read line for terminal output. */
export function formatLibraryNoteReadEvent(event: LibraryNoteReadEvent): string {
  return `[${new Date(event.ts).toISOString()}] library:note_read | ${event.noteId} | reader=${event.readerAgentId}`;
}

function resolveWatchUrl(argv: string[]): string {
  const normalized = argv[0] === '--' ? argv.slice(1) : argv;
  const parsed = parseArgs({
    args: normalized,
    allowPositionals: true,
    options: {
      url: { type: 'string', short: 'u' },
    },
  });

  if (typeof parsed.values.url === 'string' && parsed.values.url.trim()) {
    return parsed.values.url.trim();
  }

  const envUrl = process.env.VISION_HOUSE_URL?.trim();
  if (envUrl) {
    return envUrl;
  }

  const env = parseEnv(process.env);
  return `http://${env.host}:${env.port}`;
}

/** Connect to the Vision House Socket.io server and print live task events. */
export function startWatchClient(
  serverUrl: string,
  out: (line: string) => void = console.log,
  err: (line: string) => void = console.error,
): Socket<ServerToClientEvents, ClientToServerEvents> {
  const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(
    serverUrl,
    {
      transports: ['websocket', 'polling'],
    },
  );

  socket.on('connect', () => {
    out(
      `Connected to ${serverUrl} (socket=${socket.id}). Watching task:event, agent:status, agent:message & task:handoff...`,
    );
  });

  socket.on('task:event', (event) => {
    out(formatTaskEvent(event));
  });

  socket.on('agent:status', (event) => {
    out(formatAgentStatusEvent(event));
  });

  socket.on('agent:message', (event) => {
    out(formatAgentMessageEvent(event));
  });

  socket.on('task:handoff', (event) => {
    out(formatHandoffEvent(event));
  });

  socket.on('library:note_added', (note) => {
    out(formatLibraryNoteAddedEvent(note));
  });

  socket.on('library:note_read', (event) => {
    out(formatLibraryNoteReadEvent(event));
  });

  socket.on('connect_error', (error) => {
    err(`Socket connection error (${serverUrl}): ${error.message}`);
  });

  socket.on('disconnect', (reason) => {
    out(`Disconnected (${reason}).`);
  });

  return socket;
}

const isEntrypoint =
  !process.env.VITEST &&
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  loadRootEnv();
  const targetUrl = resolveWatchUrl(process.argv.slice(2));
  const socket = startWatchClient(targetUrl);

  const shutdown = (): void => {
    socket.disconnect();
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
