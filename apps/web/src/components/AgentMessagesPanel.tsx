'use client';

import { useEffect, useRef, useState } from 'react';
import { useAgentStore } from '@/store/agentStore';

/** Collapsible scrolling panel displaying verbatim agent-to-agent messages. */
export function AgentMessagesPanel() {
  const [open, setOpen] = useState(true);
  const messageLog = useAgentStore((s) => s.messageLog);
  const clearMessages = useAgentStore((s) => s.clearMessages);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ block: 'end' });
    }
  }, [messageLog.length, open]);

  return (
    <div
      style={{
        flex: '0 1 320px',
        maxWidth: 'calc(100vw - 32px)',
        borderRadius: '10px',
        background: 'rgba(20, 16, 14, 0.9)',
        color: '#f7efe5',
        border: '1px solid rgba(192, 132, 252, 0.28)',
        fontSize: '12px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
        overflow: 'hidden',
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          padding: '10px 12px',
          borderBottom: open
            ? '1px solid rgba(255, 232, 204, 0.14)'
            : 'none',
        }}
      >
        <strong>Agent Messages ({messageLog.length})</strong>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {open && messageLog.length > 0 && (
            <button
              type="button"
              onClick={clearMessages}
              style={{
                padding: '3px 8px',
                borderRadius: '5px',
                border: '1px solid rgba(255, 232, 204, 0.22)',
                background: 'transparent',
                color: '#f7efe5',
                cursor: 'pointer',
                fontSize: '11px',
              }}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((prev) => !prev)}
            style={{
              padding: '3px 8px',
              borderRadius: '5px',
              border: '1px solid rgba(192, 132, 252, 0.35)',
              background: 'rgba(192, 132, 252, 0.14)',
              color: '#f7efe5',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            {open ? 'Collapse' : 'Messages'}
          </button>
        </div>
      </div>

      {open && (
        <div
          data-testid="agent-message-log"
          style={{
            maxHeight: '190px',
            overflowY: 'auto',
            padding: '8px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          {messageLog.length === 0 ? (
            <div style={{ opacity: 0.65, padding: '8px 4px' }}>
              Waiting for multi-step agent messages...
            </div>
          ) : (
            messageLog.map((entry) => (
              <div
                key={entry.id}
                style={{
                  padding: '6px 8px',
                  borderRadius: '6px',
                  background: 'rgba(192, 132, 252, 0.08)',
                  border: '1px solid rgba(192, 132, 252, 0.2)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '3px',
                    fontSize: '11px',
                    color: '#d8b4fe',
                  }}
                >
                  <span>
                    {entry.from} → {entry.to}
                  </span>
                  <span style={{ opacity: 0.7 }}>
                    {new Date(entry.receivedAt).toLocaleTimeString()}
                  </span>
                </div>
                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    fontSize: '12px',
                    lineHeight: 1.35,
                    color: '#f7efe5',
                  }}
                >
                  {entry.summary}
                </div>
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  );
}
