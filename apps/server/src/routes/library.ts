import type { FastifyInstance } from 'fastify';
import {
  depositLibraryNoteSchema,
  LibraryNoteValidationError,
  listLibraryNotesQuerySchema,
  readLibraryNoteQuerySchema,
  type LibraryNotesStore,
} from '../library/index.js';

/** Register Shared Library REST routes (`GET /library/notes`, `POST /library/notes`, `GET /library/notes/:id`). */
export function registerLibraryRoutes(
  app: FastifyInstance,
  library: LibraryNotesStore,
): void {
  app.get('/library/notes', async (request, reply) => {
    const parsed = listLibraryNotesQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid query parameters',
        issues: parsed.error.issues,
      });
    }

    const notes = library.list({
      authorAgentId: parsed.data.author,
      query: parsed.data.q,
      limit: parsed.data.limit,
    });
    return reply.status(200).send(notes);
  });

  app.post('/library/notes', async (request, reply) => {
    const parsed = depositLibraryNoteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid library note payload',
        issues: parsed.error.issues,
      });
    }

    try {
      const note = library.deposit(parsed.data);
      return reply.status(201).send(note);
    } catch (error) {
      if (error instanceof LibraryNoteValidationError) {
        return reply.status(400).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get<{ Params: { id: string } }>(
    '/library/notes/:id',
    async (request, reply) => {
      const parsed = readLibraryNoteQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({
          error: 'Invalid query parameters',
          issues: parsed.error.issues,
        });
      }

      const note = parsed.data.reader
        ? library.read(request.params.id, parsed.data.reader, parsed.data.taskId)
        : library.get(request.params.id);

      if (!note) {
        return reply.status(404).send({
          error: 'Library note not found',
          noteId: request.params.id,
        });
      }

      return reply.status(200).send(note);
    },
  );
}
