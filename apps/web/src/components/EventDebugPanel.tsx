'use client';

import { useState } from 'react';
import { useAgentStore } from '@/store/agentStore';

/** Collapsible debug panel displaying live raw Socket.io events as they arrive. */
export function EventDebugPanel() {
  const [open, setOpen] = useState(true);
  const rawEvents = useAgentStore((s) => s.rawEvents);
  const socketStatus = useAgentStore((s) => s.socketStatus);
  const clearEvents = useAgentStore((s) => s.clearEvents);

  const statusDotColor =
    socketStatus === 'connected'
      ? '#22c55e'
      : socketStatus === 'connecting'
        ? '#fbbf24'
        : '#ef4444';

  return (
    <div
      style={{
        position: 'absolute',
        top: '16px',
        right: '16px',
        width: open ? '420px' : 'auto',
        maxWidth: 'calc(100vw - 32px)',
        borderRadius: '10px',
        background: 'rgba(20, 16, 14, 0.9)',
        color: '#f7efe5',
        border: '1px solid rgba(255, 232, 204, 0.22)',
        fontSize: '12px',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
        overflow: 'hidden',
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            data-testid="socket-status-dot"
            style={{
              width: '8px',
              height: '8px',
              borderRadius: '999px',
              backgroundColor: statusDotColor,
              display: 'inline-block',
            }}
          />
          <strong>Live Events ({rawEvents.length})</strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {open && rawEvents.length > 0 && (
            <button
              type="button"
              onClick={clearEvents}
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
              border: '1px solid rgba(255, 232, 204, 0.28)',
              background: 'rgba(255, 232, 204, 0.12)',
              color: '#f7efe5',
              cursor: 'pointer',
              fontSize: '11px',
            }}
          >
            {open ? 'Collapse' : 'Inspect'}
          </button>
        </div>
      </div>

      {open && (
        <div
          style={{
            maxHeight: '220px',
            overflowY: 'auto',
            padding: '8px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          }}
        >
          {rawEvents.length === 0 ? (
            <div style={{ opacity: 0.65, padding: '8px 4px' }}>
              {socketStatus === 'connecting'
                ? 'Connecting to Socket.io event stream...'
                : socketStatus === 'disconnected'
                  ? 'Socket disconnected — events paused.'
                  : 'Waiting for Socket.io events (submit a prompt below)...'}
            </div>
          ) : (
            rawEvents.map((entry) => (
              <div
                key={entry.id}
                style={{
                  padding: '6px 8px',
                  borderRadius: '6px',
                  background: 'rgba(255, 245, 235, 0.05)',
                  border: '1px solid rgba(255, 232, 204, 0.1)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    marginBottom: '3px',
                    fontSize: '11px',
                    color:
                      entry.channel === 'agent:status'
                        ? '#fbbf24'
                        : entry.channel === 'task:handoff'
                          ? '#34d399'
                          : entry.channel === 'agent:message'
                            ? '#c084fc'
                            : entry.channel === 'library:note_added'
                              ? '#f59e0b'
                              : entry.channel === 'library:note_read'
                                ? '#38bdf8'
                                : '#60a5fa',
                  }}
                >
                  <span>{entry.channel}</span>
                  <span style={{ opacity: 0.7 }}>
                    {new Date(entry.receivedAt).toLocaleTimeString()}
                  </span>
                </div>
                <pre
                  style={{
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    fontSize: '11px',
                    color: '#e7ddd1',
                  }}
                >
                  {JSON.stringify(entry.payload)}
                </pre>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
