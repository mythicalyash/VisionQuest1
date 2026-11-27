'use client';

import { useState } from 'react';
import { deriveFinalAnswerView } from '@/lib/taskSummary';
import { useAgentStore } from '@/store/agentStore';

const AGENT_LABELS: Record<string, string> = {
  claude: 'Claude',
  gpt: 'GPT',
  gemini: 'Gemini',
  grok: 'Grok',
  deepseek: 'DeepSeek',
};

function labelAgent(id: string | undefined): string {
  if (!id) {
    return 'Unknown agent';
  }
  return AGENT_LABELS[id] ?? id;
}

/** Bottom-right panel displaying final answer, delivery agent, step chain, token usage, needs_review, and failures. */
export function FinalAnswerPanel() {
  const [open, setOpen] = useState(true);
  const activeTask = useAgentStore((s) => s.activeTask);
  const clearActiveTask = useAgentStore((s) => s.clearActiveTask);

  const view = activeTask?.record
    ? deriveFinalAnswerView(activeTask.record)
    : undefined;

  const isFailed =
    activeTask?.status === 'failed' || view?.status === 'failed';
  const failedAgent = view?.failedAgent ?? activeTask?.failedAgent;
  const failureReason = view?.failureReason ?? activeTask?.failureReason;

  const isDoneOrReview =
    view !== undefined &&
    (view.status === 'done' || view.status === 'needs_review');

  return (
    <div
      data-testid="final-answer-panel"
      style={{
        flex: '0 1 360px',
        maxWidth: 'calc(100vw - 32px)',
        borderRadius: '10px',
        background: 'rgba(20, 16, 14, 0.92)',
        color: '#f7efe5',
        border: isFailed
          ? '1px solid rgba(239, 68, 68, 0.55)'
          : view?.needsReview
            ? '1px solid rgba(245, 158, 11, 0.55)'
            : '1px solid rgba(255, 232, 204, 0.24)',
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
          gap: '8px',
          padding: '10px 12px',
          borderBottom: open
            ? '1px solid rgba(255, 232, 204, 0.14)'
            : 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <strong>Final Answer</strong>
          {view?.needsReview && (
            <span
              data-testid="needs-review-badge"
              style={{
                padding: '2px 7px',
                borderRadius: '999px',
                background: 'rgba(245, 158, 11, 0.22)',
                color: '#fbbf24',
                border: '1px solid rgba(245, 158, 11, 0.6)',
                fontSize: '10px',
                fontWeight: 700,
                textTransform: 'lowercase',
              }}
            >
              needs review
            </span>
          )}
          {isFailed && (
            <span
              data-testid="failed-badge"
              style={{
                padding: '2px 7px',
                borderRadius: '999px',
                background: 'rgba(239, 68, 68, 0.22)',
                color: '#fca5a5',
                border: '1px solid rgba(239, 68, 68, 0.6)',
                fontSize: '10px',
                fontWeight: 700,
              }}
            >
              failed
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {open && activeTask && (
            <button
              type="button"
              onClick={clearActiveTask}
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
            {open ? 'Collapse' : 'Answer'}
          </button>
        </div>
      </div>

      {open && (
        <div
          style={{
            maxHeight: '240px',
            overflowY: 'auto',
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          {!activeTask ? (
            <div style={{ opacity: 0.68 }}>
              Submit a prompt below to view the delivered answer, step chain,
              and token usage.
            </div>
          ) : isFailed ? (
            <div
              data-testid="task-failure-banner"
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                background: 'rgba(127, 29, 29, 0.35)',
                border: '1px solid rgba(248, 113, 113, 0.45)',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
              }}
            >
              <div style={{ fontWeight: 600, color: '#fecaca' }}>
                Failed on {labelAgent(failedAgent)}
              </div>
              <div style={{ color: '#fee2e2', wordBreak: 'break-word' }}>
                {failureReason ?? 'Execution failed.'}
              </div>
              <div style={{ fontSize: '11px', opacity: 0.78, color: '#fca5a5' }}>
                House returned to idle.
              </div>
            </div>
          ) : !isDoneOrReview ? (
            <div style={{ opacity: 0.8 }}>
              Working on task ({activeTask.status})... Answer will appear once
              completed.
            </div>
          ) : (
            <>
              <div
                data-testid="final-answer-text"
                style={{
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  lineHeight: 1.45,
                  color: '#fdf7f0',
                  background: 'rgba(255, 245, 235, 0.05)',
                  borderRadius: '8px',
                  padding: '8px 10px',
                  border: '1px solid rgba(255, 232, 204, 0.12)',
                }}
              >
                {view.answer}
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '6px',
                  fontSize: '11px',
                  color: '#e7ddd1',
                }}
              >
                <span data-testid="delivered-by" style={{ fontWeight: 600 }}>
                  Delivered by {labelAgent(view.deliveredBy)}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {view.confidence !== undefined && (
                    <span
                      data-testid="answer-confidence"
                      title={view.confidenceSignals?.join(', ')}
                      style={{
                        color: view.needsReview ? '#fbbf24' : '#93c5fd',
                      }}
                    >
                      {Math.round(view.confidence * 100)}% conf
                    </span>
                  )}
                  <span data-testid="total-tokens" style={{ color: '#86efac' }}>
                    {view.totalTokens} tokens
                  </span>
                </div>
              </div>

              {view.needsReview &&
                view.confidenceSignals &&
                view.confidenceSignals.length > 0 && (
                  <div
                    data-testid="confidence-signals"
                    style={{ fontSize: '11px', color: '#fcd34d', opacity: 0.9 }}
                  >
                    Uncertainty tell: {view.confidenceSignals.join(', ')}
                  </div>
                )}

              {view.steps.length > 0 && (
                <div
                  data-testid="steps-taken"
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '11px',
                  }}
                >
                  <span style={{ opacity: 0.7 }}>Steps:</span>
                  {view.steps.map((step, index) => (
                    <span
                      key={`${step.agentId}-${index}`}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                    >
                      {index > 0 && <span style={{ opacity: 0.6 }}>→</span>}
                      <span
                        style={{
                          padding: '1px 6px',
                          borderRadius: '999px',
                          background: step.needsReview
                            ? 'rgba(245, 158, 11, 0.2)'
                            : 'rgba(255, 232, 204, 0.1)',
                          border: step.needsReview
                            ? '1px solid rgba(245, 158, 11, 0.5)'
                            : '1px solid rgba(255, 232, 204, 0.18)',
                          color: step.needsReview ? '#fbbf24' : '#f7efe5',
                        }}
                      >
                        {labelAgent(step.agentId)}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
