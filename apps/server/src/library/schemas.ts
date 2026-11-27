import { z } from 'zod';
import { agentIdSchema } from '../agents/index.js';

export const MAX_LIBRARY_NOTE_CHARS = 500;
export const MAX_LIBRARY_TITLE_CHARS = 80;

export const depositLibraryNoteSchema = z.object({
  authorAgentId: agentIdSchema,
  title: z.string().trim().min(1).max(MAX_LIBRARY_TITLE_CHARS).optional(),
  content: z
    .string()
    .trim()
    .min(1, 'Note content must not be empty')
    .max(
      MAX_LIBRARY_NOTE_CHARS,
      `Note content must be at most ${MAX_LIBRARY_NOTE_CHARS} characters`,
    ),
  taskId: z.string().trim().min(1).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).optional(),
});

export const listLibraryNotesQuerySchema = z.object({
  author: agentIdSchema.optional(),
  q: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const readLibraryNoteQuerySchema = z.object({
  reader: agentIdSchema.optional(),
  taskId: z.string().trim().min(1).optional(),
});

export type DepositLibraryNoteBody = z.infer<typeof depositLibraryNoteSchema>;
