'use client';

import type { FormEvent } from 'react';
import { useState } from 'react';
import { useAgentStore } from '@/store/agentStore';

interface PromptBarProps {
  onSubmitPrompt: (prompt: string) => Promise<boolean>;
}

const AGENT_LABELS: Record<string, string> = {
  claude: 'Claude',
  gpt: 'GPT',
  gemini: 'Gemini',
  grok: 'Grok',
  deepseek: 'DeepSeek',
};

/** Docked bottom prompt input and live routing decision indicator. */
export function PromptBar({ onSubmitPrompt }: PromptBarProps) {
  const [text, setText] = useState('');
  const socketStatus = useAgentStore((s) => s.socketStatus);
  const activeTask = useAgentStore((s) => s.activeTask);
  const submittingPrompt = useAgentStore((s) => s.submittingPrompt);
  const submitError = useAgentStore((s) => s.submitError);

  const isDisconnected = socketStatus === 'disconnected';
  const canSubmit = text.trim().length > 0 && !submittingPrompt && !isDisconnected;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    const ok = await onSubmitPrompt(text);
    if (ok) {
      setText('');
    }
  };

  const planSteps =
    activeTask?.plan ?? activeTask?.record?.plan ?? activeTask?.routeDecision?.plan;
  const routeDecision =
    activeTask?.routeDecision ?? activeTask?.record?.routeDecision;
  const chosenAgent = routeDecision?.agentId;

  return (
    <div
      style={{
        flex: '1 1 400px',
        maxWidth: '520px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        pointerEvents: 'auto',
      }}
    >
      {activeTask && (
        <div
          data-testid="routing-decision"
          style={{
            padding: '8px 12px',
            borderRadius: '10px',
            background: 'rgba(20, 16, 14, 0.92)',
            color: '#f7efe5',
            border: '1px solid rgba(255, 232, 204, 0.24)',
            fontSize: '12px',
            lineHeight: 1.4,
            boxShadow: '0 6px 20px rgba(0, 0, 0, 0.4)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              marginBottom: '2px',
            }}
          >
            <strong style={{ color: '#fcd34d' }}>
              {chosenAgent
                ? `Routed to ${AGENT_LABELS[chosenAgent] ?? chosenAgent}`
                : 'Routing task...'}
            </strong>
            <span
              style={{
                fontSize: '11px',
                padding: '1px 7px',
                borderRadius: '999px',
                background: 'rgba(255, 232, 204, 0.12)',
                color: '#e7ddd1',
              }}
            >
              {activeTask.status}
            </span>
          </div>

          <div style={{ color: '#e7ddd1', opacity: 0.9 }}>
            {routeDecision?.reason ?? 'Waiting for router assignment event...'}
          </div>

          {planSteps && planSteps.length > 1 && (
            <div style={{ marginTop: '4px', fontSize: '11px', color: '#93c5fd' }}>
              Plan: {planSteps.map((s) => AGENT_LABELS[s.agentId] ?? s.agentId).join(' → ')}
            </div>
          )}
        </div>
      )}

      {submitError && (
        <div
          style={{
            padding: '6px 10px',
            borderRadius: '8px',
            background: 'rgba(127, 29, 29, 0.92)',
            color: '#fee2e2',
            border: '1px solid rgba(248, 113, 113, 0.5)',
            fontSize: '12px',
          }}
        >
          {submitError}
        </div>
      )}

      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 10px',
          borderRadius: '12px',
          background: 'rgba(20, 16, 14, 0.94)',
          border: '1px solid rgba(255, 232, 204, 0.28)',
          boxShadow: '0 8px 28px rgba(0, 0, 0, 0.5)',
        }}
      >
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={
            isDisconnected
              ? 'Socket disconnected — reconnect to submit prompts...'
              : 'Ask Vision House to research, analyze, or build...'
          }
          aria-label="Task prompt"
          data-testid="prompt-input"
          disabled={isDisconnected || submittingPrompt}
          style={{
            flex: 1,
            background: 'rgba(255, 245, 235, 0.06)',
            border: '1px solid rgba(255, 232, 204, 0.16)',
            borderRadius: '8px',
            padding: '9px 12px',
            color: '#fdf7f0',
            fontSize: '13px',
            outline: 'none',
          }}
        />
        <button
          type="submit"
          data-testid="prompt-submit"
          disabled={!canSubmit}
          style={{
            padding: '9px 16px',
            borderRadius: '8px',
            border: '1px solid rgba(245, 158, 11, 0.55)',
            background: canSubmit
              ? 'rgba(217, 119, 87, 0.92)'
              : 'rgba(255, 232, 204, 0.1)',
            color: canSubmit ? '#fffaf2' : 'rgba(247, 239, 229, 0.45)',
            fontWeight: 600,
            fontSize: '13px',
            cursor: canSubmit ? 'pointer' : 'not-allowed',
            whiteSpace: 'nowrap',
          }}
        >
          {submittingPrompt
            ? 'Sending...'
            : socketStatus === 'connecting'
              ? 'Connecting...'
              : 'Run Task'}
        </button>
      </form>
    </div>
  );
}
