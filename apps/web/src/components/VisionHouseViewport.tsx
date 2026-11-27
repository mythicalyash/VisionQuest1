'use client';

import dynamic from 'next/dynamic';
import { useMemo } from 'react';
import { useAgentEvents } from '@/hooks/useAgentEvents';
import { getServerUrl } from '@/lib/agentsApi';
import { useAgentStore } from '@/store/agentStore';
import type { AgentRuntimeState } from '@/store/avatarStateMachine';
import { AgentCardPanel } from './AgentCardPanel';
import { AgentMessagesPanel } from './AgentMessagesPanel';
import { EventDebugPanel } from './EventDebugPanel';
import { FinalAnswerPanel } from './FinalAnswerPanel';
import { LibraryNotesPanel } from './LibraryNotesPanel';
import { PromptBar } from './PromptBar';

const HouseScene = dynamic(
  () => import('./HouseScene').then((mod) => mod.HouseScene),
  { ssr: false },
);

/** Client viewport syncing backend Socket.io events into the 3D House, prompt flow, and panels. */
export function VisionHouseViewport() {
  const { loading, error, refresh, reconnect, submitPrompt } = useAgentEvents();
  const agentsMap = useAgentStore((s) => s.agents);
  const socketStatus = useAgentStore((s) => s.socketStatus);
  const socketError = useAgentStore((s) => s.socketError);
  const acknowledgeAvatar = useAgentStore((s) => s.acknowledgeAvatar);

  const agents = useMemo(
    () =>
      Object.values(agentsMap).filter((item): item is AgentRuntimeState =>
        Boolean(item),
      ),
    [agentsMap],
  );

  const activeCount = agents.filter(
    (item) => item.card.status !== 'offline',
  ).length;
  const terminalAvatars = agents.filter(
    (item) =>
      item.avatarState === 'celebrating' ||
      item.avatarState === 'needs_review' ||
      item.avatarState === 'error',
  );
  const isEmptyHouse =
    !loading && !error && socketStatus === 'connected' && activeCount === 0;

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <HouseScene agents={agents} />

      {/* Top-left house & socket status HUD */}
      <div
        style={{
          position: 'absolute',
          top: '16px',
          left: '16px',
          padding: '12px 14px',
          borderRadius: '10px',
          background: 'rgba(24, 19, 16, 0.9)',
          color: '#f7efe5',
          border:
            socketStatus === 'disconnected'
              ? '1px solid rgba(239, 68, 68, 0.55)'
              : '1px solid rgba(255, 232, 204, 0.2)',
          maxWidth: '340px',
          fontSize: '13px',
          lineHeight: 1.45,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <strong style={{ fontSize: '15px' }}>Vision House</strong>
          <div style={{ display: 'flex', gap: '6px' }}>
            {terminalAvatars.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  for (const item of terminalAvatars) {
                    acknowledgeAvatar(item.card.id);
                  }
                }}
                style={{
                  padding: '4px 9px',
                  borderRadius: '6px',
                  border: '1px solid rgba(34, 197, 94, 0.45)',
                  background: 'rgba(34, 197, 94, 0.14)',
                  color: '#f7efe5',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                Reset Idle
              </button>
            )}
            {socketStatus === 'disconnected' && (
              <button
                type="button"
                onClick={reconnect}
                data-testid="socket-reconnect"
                style={{
                  padding: '4px 9px',
                  borderRadius: '6px',
                  border: '1px solid rgba(239, 68, 68, 0.5)',
                  background: 'rgba(239, 68, 68, 0.2)',
                  color: '#fee2e2',
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                Reconnect
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void refresh();
              }}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid rgba(255, 232, 204, 0.3)',
                background: 'rgba(255, 232, 204, 0.12)',
                color: '#f7efe5',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Refresh
            </button>
          </div>
        </div>

        <div
          data-testid="house-status-summary"
          style={{ marginTop: '6px', opacity: 0.9 }}
        >
          {loading || socketStatus === 'connecting'
            ? `Connecting to ${getServerUrl()}...`
            : socketStatus === 'disconnected'
              ? `Socket disconnected${socketError ? ` (${socketError})` : ''}`
              : error
                ? `Backend offline (${error})`
                : `${activeCount} registered agent${activeCount === 1 ? '' : 's'} at station`}
        </div>

        <div style={{ marginTop: '6px', opacity: 0.65, fontSize: '11px' }}>
          Drag to orbit · Scroll to zoom · Right-drag to pan
        </div>
      </div>

      {/* Top-center stack: Shared Library shelf drawer + empty/disconnected banner */}
      <div
        style={{
          position: 'absolute',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
          pointerEvents: 'none',
          zIndex: 10,
        }}
      >
        {(isEmptyHouse || socketStatus === 'disconnected') && (
          <div
            data-testid="viewport-state-banner"
            style={{
              padding: '8px 14px',
              borderRadius: '999px',
              background:
                socketStatus === 'disconnected'
                  ? 'rgba(127, 29, 29, 0.92)'
                  : 'rgba(30, 24, 20, 0.9)',
              color: '#fdf7f0',
              border:
                socketStatus === 'disconnected'
                  ? '1px solid rgba(248, 113, 113, 0.55)'
                  : '1px solid rgba(255, 232, 204, 0.24)',
              fontSize: '12px',
              pointerEvents: 'auto',
            }}
          >
            {socketStatus === 'disconnected'
              ? 'Disconnected from server socket — waiting to reconnect'
              : 'No agents currently registered — configure providers or start backend'}
          </div>
        )}

        <LibraryNotesPanel />
      </div>

      <AgentCardPanel />
      <EventDebugPanel />

      {/* Bottom dock row: Messages (left), PromptBar (center), Final Answer (right) */}
      <div
        style={{
          position: 'absolute',
          bottom: '16px',
          left: '16px',
          right: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '12px',
          pointerEvents: 'none',
        }}
      >
        <AgentMessagesPanel />
        <PromptBar onSubmitPrompt={submitPrompt} />
        <FinalAnswerPanel />
      </div>
    </div>
  );
}
