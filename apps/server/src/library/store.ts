import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type {
  AgentId,
  LibraryNote,
  LibraryNoteReadEvent,
} from '@vision-house/shared';
import { MAX_LIBRARY_NOTE_CHARS } from './schemas.js';

export const MAX_STORED_LIBRARY_NOTES = 40;

export interface DepositNoteInput {
  authorAgentId: AgentId;
  content: string;
  title?: string;
  taskId?: string;
  tags?: string[];
}

export interface ListNotesFilter {
  authorAgentId?: AgentId;
  query?: string;
  limit?: number;
}

export type LibraryNoteAddedListener = (note: LibraryNote) => void;
export type LibraryNoteReadListener = (event: LibraryNoteReadEvent) => void;

/** Thrown when a library note violates size or emptiness invariants. */
export class LibraryNoteValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LibraryNoteValidationError';
  }
}

/** Normalize whitespace and cap a library note cleanly at `maxChars` (default 500). */
export function capLibraryNoteContent(
  text: string,
  maxChars = MAX_LIBRARY_NOTE_CHARS,
): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) {
    return normalized;
  }
  const cutoff = Math.max(1, maxChars - 3);
  const slice = normalized.slice(0, cutoff);
  const lastSpace = slice.lastIndexOf(' ');
  const cleanCut =
    lastSpace > cutoff * 0.6 ? slice.slice(0, lastSpace).trimEnd() : slice.trimEnd();
  return `${cleanCut}...`;
}

function tokenizeQuery(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
}

/** Server-side store for short shared library notes capped at 500 characters. */
export class LibraryNotesStore {
  private readonly emitter = new EventEmitter();
  private readonly notes: LibraryNote[] = [];
  private readonly maxNotes: number;

  constructor(maxNotes = MAX_STORED_LIBRARY_NOTES) {
    this.maxNotes = maxNotes;
  }

  /** Deposit a short note (<= 500 chars) and emit `note_added`. */
  deposit(input: DepositNoteInput): LibraryNote {
    const trimmedContent = input.content.trim();
    if (trimmedContent.length === 0) {
      throw new LibraryNoteValidationError('Note content must not be empty');
    }
    if (trimmedContent.length > MAX_LIBRARY_NOTE_CHARS) {
      throw new LibraryNoteValidationError(
        `Note content exceeds ${MAX_LIBRARY_NOTE_CHARS} characters (${trimmedContent.length})`,
      );
    }

    const trimmedTitle = input.title?.trim();
    const note: LibraryNote = {
      id: randomUUID(),
      authorAgentId: input.authorAgentId,
      ...(trimmedTitle ? { title: trimmedTitle.slice(0, 80) } : {}),
      content: trimmedContent,
      ...(input.taskId ? { taskId: input.taskId } : {}),
      ...(input.tags && input.tags.length > 0 ? { tags: [...input.tags] } : {}),
      createdAt: Date.now(),
    };

    this.notes.push(note);
    if (this.notes.length > this.maxNotes) {
      this.notes.shift();
    }

    this.emitter.emit('note_added', note);
    return note;
  }

  /** Deposit a model output note, automatically summarizing/truncating to <= 500 chars. */
  depositCapped(input: DepositNoteInput): LibraryNote | undefined {
    const capped = capLibraryNoteContent(input.content, MAX_LIBRARY_NOTE_CHARS);
    if (capped.length === 0) {
      return undefined;
    }
    return this.deposit({
      ...input,
      content: capped,
    });
  }

  /** List stored notes ordered oldest-to-newest with optional filtering. */
  list(filter: ListNotesFilter = {}): LibraryNote[] {
    let items = this.notes.slice();
    if (filter.authorAgentId) {
      items = items.filter((n) => n.authorAgentId === filter.authorAgentId);
    }
    if (filter.query && filter.query.trim().length > 0) {
      const needle = filter.query.trim().toLowerCase();
      items = items.filter(
        (n) =>
          n.content.toLowerCase().includes(needle) ||
          (n.title?.toLowerCase().includes(needle) ?? false) ||
          (n.tags?.some((tag) => tag.toLowerCase().includes(needle)) ?? false),
      );
    }
    if (filter.limit !== undefined && filter.limit > 0) {
      items = items.slice(-filter.limit);
    }
    return items;
  }

  /** Peek a single note without emitting a read event. */
  get(noteId: string): LibraryNote | undefined {
    return this.notes.find((n) => n.id === noteId);
  }

  /** Read a single note as an agent, emitting `note_read`. */
  read(
    noteId: string,
    readerAgentId: AgentId,
    taskId?: string,
  ): LibraryNote | undefined {
    const note = this.get(noteId);
    if (!note) {
      return undefined;
    }

    const event: LibraryNoteReadEvent = {
      noteId: note.id,
      readerAgentId,
      ...(taskId ? { taskId } : {}),
      ts: Date.now(),
    };
    this.emitter.emit('note_read', event);
    return note;
  }

  /** Select top relevant notes authored by other agents, ranked by keyword match + recency. */
  findRelevantForAgent(
    query: string,
    readerAgentId: AgentId,
    limit = 3,
  ): LibraryNote[] {
    const candidates = this.notes.filter(
      (note) => note.authorAgentId !== readerAgentId,
    );
    if (candidates.length === 0) {
      return [];
    }

    const tokens = tokenizeQuery(query);
    const scored = candidates.map((note, idx) => {
      const haystack = [note.title ?? '', note.content, ...(note.tags ?? [])]
        .join(' ')
        .toLowerCase();
      let matchScore = 0;
      for (const token of tokens) {
        if (haystack.includes(token)) {
          matchScore += 1;
        }
      }
      return { note, matchScore, idx };
    });

    scored.sort((a, b) => {
      if (b.matchScore !== a.matchScore) {
        return b.matchScore - a.matchScore;
      }
      return b.idx - a.idx;
    });

    return scored.slice(0, limit).map((item) => item.note);
  }

  onNoteAdded(listener: LibraryNoteAddedListener): void {
    this.emitter.on('note_added', listener);
  }

  offNoteAdded(listener: LibraryNoteAddedListener): void {
    this.emitter.off('note_added', listener);
  }

  onNoteRead(listener: LibraryNoteReadListener): void {
    this.emitter.on('note_read', listener);
  }

  offNoteRead(listener: LibraryNoteReadListener): void {
    this.emitter.off('note_read', listener);
  }
}
