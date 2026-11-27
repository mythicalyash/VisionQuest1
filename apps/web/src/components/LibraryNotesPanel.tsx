'use client';

import type { AgentId } from '@vision-house/shared';
import { readLibraryNote } from '@/lib/agentsApi';
import { useAgentStore } from '@/store/agentStore';

const READ_AS_OPTIONS: readonly AgentId[] = [
  'claude',
  'gemini',
  'gpt',
  'grok',
  'deepseek',
];

/** Expandable Shared Library shelf drawer listing deposited notes (<= 500 chars) and read logs. */
export function LibraryNotesPanel() {
  const notes = useAgentStore((s) => s.libraryNotes);
  const open = useAgentStore((s) => s.libraryPanelOpen);
  const selectedId = useAgentStore((s) => s.selectedLibraryNoteId);
  const lastReadNote = useAgentStore((s) => s.lastReadNote);
  const setOpen = useAgentStore((s) => s.setLibraryPanelOpen);
  const selectNote = useAgentStore((s) => s.selectLibraryNote);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '6px',
        pointerEvents: 'auto',
      }}
    >
      <button
        type="button"
        data-testid="library-toggle"
        onClick={() => setOpen(!open)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          borderRadius: '999px',
          background: 'rgba(24, 19, 16, 0.92)',
          color: '#fde68a',
          border:
            notes.length > 0
              ? '1px solid rgba(251, 191, 36, 0.6)'
              : '1px solid rgba(255, 232, 204, 0.24)',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.4)',
        }}
      >
        <span>
          Shared Library · {notes.length} {notes.length === 1 ? 'book' : 'books'}
        </span>
        <span style={{ opacity: 0.75, fontSize: '11px' }}>
          {open ? 'Hide' : 'Open'}
        </span>
      </button>

      {open && (
        <div
          data-testid="library-notes-panel"
          style={{
            width: 'min(420px, calc(100vw - 32px))',
            maxHeight: '230px',
            overflowY: 'auto',
            padding: '10px 12px',
            borderRadius: '10px',
            background: 'rgba(20, 16, 14, 0.94)',
            color: '#f7efe5',
            border: '1px solid rgba(251, 191, 36, 0.38)',
            fontSize: '12px',
            boxShadow: '0 8px 28px rgba(0, 0, 0, 0.5)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          {notes.length === 0 ? (
            <div style={{ opacity: 0.72 }}>
              No books deposited yet. Ask an agent to leave a short note in the
              shared library or POST /library/notes.
            </div>
          ) : (
            notes.map((note) => {
              const isSelected = selectedId === note.id;
              const wasJustRead = lastReadNote?.noteId === note.id;
              const readerOptions = READ_AS_OPTIONS.filter(
                (id) => id !== note.authorAgentId,
              );
              const defaultReader = readerOptions[0] ?? 'claude';

              return (
                <div
                  key={note.id}
                  onClick={() => selectNote(isSelected ? undefined : note.id)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: '8px',
                    background: isSelected
                      ? 'rgba(251, 191, 36, 0.14)'
                      : 'rgba(255, 245, 235, 0.05)',
                    border: isSelected
                      ? '1px solid rgba(251, 191, 36, 0.65)'
                      : '1px solid rgba(255, 232, 204, 0.14)',
                    cursor: 'pointer',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '4px',
                      fontSize: '11px',
                    }}
                  >
                    <span style={{ fontWeight: 600, color: '#fcd34d' }}>
                      by {note.authorAgentId}
                      {note.title ? ` · ${note.title}` : ''}
                    </span>
                    <span style={{ opacity: 0.7 }}>
                      {note.content.length}/500 chars
                    </span>
                  </div>

                  <div
                    style={{
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      lineHeight: 1.4,
                      color: '#fdf7f0',
                    }}
                  >
                    {note.content}
                  </div>

                  <div
                    style={{
                      marginTop: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      fontSize: '11px',
                    }}
                  >
                    <span style={{ color: '#93c5fd' }}>
                      {wasJustRead
                        ? `Last read by ${lastReadNote.readerAgentId}`
                        : new Date(note.createdAt).toLocaleTimeString()}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void readLibraryNote(note.id, defaultReader);
                      }}
                      style={{
                        padding: '2px 8px',
                        borderRadius: '5px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: 'rgba(56, 189, 248, 0.14)',
                        color: '#bae6fd',
                        cursor: 'pointer',
                        fontSize: '11px',
                      }}
                    >
                      Read as {defaultReader}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
