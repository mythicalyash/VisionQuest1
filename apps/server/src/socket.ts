import type { Server as HttpServer } from 'node:http';
import type {
  AgentCard,
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  LibraryNote,
  LibraryNoteReadEvent,
  TaskEvent,
} from '@vision-house/shared';
import { Server } from 'socket.io';

export interface ServerToClientEvents {
  'agents:snapshot': (agents: AgentCard[]) => void;
  'agent:status': (event: AgentStatusEvent) => void;
  'agent:message': (event: AgentMessageEvent) => void;
  'task:event': (event: TaskEvent) => void;
  'task:handoff': (event: HandoffEvent) => void;
  'library:note_added': (note: LibraryNote) => void;
  'library:note_read': (event: LibraryNoteReadEvent) => void;
}

export interface ClientToServerEvents {
  'agents:request': () => void;
}

export type AppSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents
>;

/** Attach a typed Socket.io server to Fastify's underlying HTTP server. */
export function attachSocketServer(
  httpServer: HttpServer,
  corsOrigin: string,
): AppSocketServer {
  return new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: {
      origin: corsOrigin,
    },
  });
}
