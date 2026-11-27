import { createServer } from './app.js';
import { loadRootEnv, parseEnv } from './env.js';
import {
  formatAgentMessageEvent,
  formatHandoffEvent,
  formatLibraryNoteAddedEvent,
  formatLibraryNoteReadEvent,
} from './watch.js';

async function main(): Promise<void> {
  loadRootEnv();
  const env = parseEnv(process.env);
  const { app, taskManager, library, usingMockAdapters } = createServer(env);

  taskManager.events.onAgentMessage((event) => {
    console.log(formatAgentMessageEvent(event));
  });
  taskManager.events.onTaskHandoff((event) => {
    console.log(formatHandoffEvent(event));
  });
  library.onNoteAdded((note) => {
    console.log(formatLibraryNoteAddedEvent(note));
  });
  library.onNoteRead((event) => {
    console.log(formatLibraryNoteReadEvent(event));
  });

  if (usingMockAdapters) {
    console.warn(
      '[vision-house] No provider API keys configured in env; using MockAdapter fallback for local tasks.',
    );
  }

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`Received ${signal}, shutting down...`);
    await app.close();
    process.exit(0);
  };

  process.once('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  await app.listen({ port: env.port, host: env.host });
  console.log(`vision-house server listening on http://${env.host}:${env.port}`);
}

main().catch((err: unknown) => {
  console.error('Failed to start vision-house server:', err);
  process.exit(1);
});
