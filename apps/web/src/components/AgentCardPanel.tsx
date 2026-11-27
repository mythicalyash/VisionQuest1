'use client';

import { useEffect } from 'react';
import { AGENT_COLORS, HOUSE_ROOM_BY_ID } from '@/config/house.config';
import { fetchAgentById } from '@/lib/agentsApi';
import { computeEnergyMeter } from '@/lib/energyMeter';
import { useAgentStore } from '@/store/agentStore';

/** Left-side panel displaying the clicked avatar's live AgentCard details. */
export function AgentCardPanel() {
  const selectedAgentId = useAgentStore((s) => s.selectedAgentId);
  const runtime = useAgentStore((s) =>
    s.selectedAgentId ? s.agents[s.selectedAgentId] : undefined,
  );
  const selectAgent = useAgentStore((s) => s.selectAgent);
  const hydrateAgentCard = useAgentStore((s) => s.hydrateAgentCard);

  useEffect(() => {
    if (!selectedAgentId) {
      return;
    }

    const controller = new AbortController();
    void fetchAgentById(selectedAgentId, controller.signal)
      .then((card) => {
        if (card) {
          hydrateAgentCard(card);
        }
      })
      .catch(() => {
        // Live Socket.io snapshot/status already drives state if fetch fails.
      });

    return () => {
      controller.abort();
    };
  }, [hydrateAgentCard, selectedAgentId]);

  if (!selectedAgentId || !runtime) {
    return null;
  }

  const { card, avatarState, currentTaskId, taskPrompt, detail } = runtime;
  const accentColor = AGENT_COLORS[card.id] ?? '#d97757';
  const roomName = HOUSE_ROOM_BY_ID[card.room]?.name ?? card.room;
  const activeTaskId = card.currentTaskId ?? currentTaskId;
  const meter = computeEnergyMeter(card.tokenUsage);

  return (
    <div
      data-testid="agent-card-panel"
      style={{
        position: 'absolute',
        top: '156px',
        left: '16px',
        width: 'min(330px, calc(100vw - 32px))',
        maxHeight: 'calc(100vh - 200px)',
        overflowY: 'auto',
        padding: '12px 14px',
        borderRadius: '10px',
        background: 'rgba(20, 16, 14, 0.94)',
        color: '#f7efe5',
        border: `1px solid ${accentColor}`,
        fontSize: '12px',
        lineHeight: 1.45,
        boxShadow: '0 8px 28px rgba(0, 0, 0, 0.5)',
        zIndex: 20,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          paddingBottom: '8px',
          borderBottom: '1px solid rgba(255, 232, 204, 0.14)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '999px',
              backgroundColor: accentColor,
              display: 'inline-block',
            }}
          />
          <div>
            <strong style={{ fontSize: '14px' }}>{card.displayName}</strong>
            <div style={{ fontSize: '11px', opacity: 0.7 }}>{roomName}</div>
          </div>
        </div>

        <button
          type="button"
          data-testid="agent-card-close"
          onClick={() => selectAgent(undefined)}
          style={{
            padding: '3px 8px',
            borderRadius: '6px',
            border: '1px solid rgba(255, 232, 204, 0.25)',
            background: 'rgba(255, 232, 204, 0.08)',
            color: '#f7efe5',
            cursor: 'pointer',
            fontSize: '11px',
          }}
        >
          Close
        </button>
      </div>

      <div
        style={{
          marginTop: '10px',
          display: 'grid',
          gridTemplateColumns: 'auto 1fr',
          gap: '6px 12px',
          alignItems: 'center',
        }}
      >
        <span style={{ opacity: 0.68 }}>Status</span>
        <span data-testid="agent-card-status" style={{ fontWeight: 600 }}>
          {card.status}
          {avatarState !== card.status ? ` (${avatarState})` : ''}
        </span>

        <span style={{ opacity: 0.68 }}>Provider</span>
        <span data-testid="agent-card-provider">{card.provider}</span>

        <span style={{ opacity: 0.68 }}>Model</span>
        <span data-testid="agent-card-model">{card.modelLabel}</span>

        <span style={{ opacity: 0.68 }}>Current task</span>
        <span
          data-testid="agent-card-task"
          style={{ wordBreak: 'break-word', color: '#e7ddd1' }}
        >
          {activeTaskId
            ? `${activeTaskId.slice(0, 8)}${taskPrompt ? ` — ${taskPrompt}` : detail ? ` — ${detail}` : ''}`
            : 'Idle (no active task)'}
        </span>

        <span style={{ opacity: 0.68 }}>Tokens</span>
        <span data-testid="agent-card-tokens" style={{ color: '#86efac' }}>
          {meter.totalTokens} total ({meter.inputTokens} in /{' '}
          {meter.outputTokens} out)
        </span>

        <span style={{ opacity: 0.68 }}>Energy</span>
        <div
          data-testid="agent-card-energy-bar"
          style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
        >
          <div
            style={{
              flex: 1,
              height: '8px',
              borderRadius: '999px',
              background: 'rgba(255, 232, 204, 0.14)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${meter.percent}%`,
                height: '100%',
                backgroundColor: meter.color,
              }}
            />
          </div>
          <span style={{ fontSize: '11px', color: meter.color }}>
            {meter.percent}%
          </span>
        </div>
      </div>

      <div style={{ marginTop: '10px' }}>
        <div style={{ opacity: 0.68, marginBottom: '5px' }}>Specialties</div>
        <div
          data-testid="agent-card-specialties"
          style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}
        >
          {card.specialties.map((specialty) => (
            <span
              key={specialty}
              style={{
                padding: '2px 8px',
                borderRadius: '999px',
                background: 'rgba(255, 232, 204, 0.1)',
                border: '1px solid rgba(255, 232, 204, 0.2)',
                fontSize: '11px',
                color: '#fde68a',
              }}
            >
              {specialty}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
