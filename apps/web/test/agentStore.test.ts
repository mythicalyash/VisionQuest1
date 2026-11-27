import type { AgentCard, AgentId } from '@vision-house/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAgentStore } from '@/store/agentStore';

function makeAgentCards(): AgentCard[] {
  const specs: Array<{ id: AgentId; room: string }> = [
    { id: 'claude', room: 'writing-study' },
    { id: 'gemini', room: 'shared-library' },
    { id: 'gpt', room: 'ops-desk' },
    { id: 'grok', room: 'newsroom' },
    { id: 'deepseek', room: 'workshop' },
  ];

  return specs.map(({ id, room }) => ({
    id,
    displayName: id.toUpperCase(),
    provider: id,
    modelLabel: 'mock',
    specialties: ['general'],
    status: 'idle',
    room,
    tokenUsage: { inputTokens: 0, outputTokens: 0 },
  }));
}

describe('useAgentStore message bubbles, lookout delivery, failure idle & socket state', () => {
  beforeEach(() => {
    useAgentStore.setState({
      agents: {},
      taskPrompts: {},
      rawEvents: [],
      messageLog: [],
      socketStatus: 'connecting',
      socketConnected: false,
      socketError: undefined,
      activeTask: undefined,
      submittingPrompt: false,
      submitError: undefined,
      libraryNotes: [],
      selectedLibraryNoteId: undefined,
      libraryPanelOpen: false,
      lastReadNote: undefined,
      selectedAgentId: undefined,
    });
    useAgentStore.getState().hydrateAgents(makeAgentCards());
  });

  it('stores verbatim backend summary in sender activeBubble, messageLog, and rawEvents', () => {
    const exactPayload =
      'Summary verbatim check: Q4 renewal clause requires 60 days notice.';

    useAgentStore.getState().applyAgentMessage({
      id: 'msg-1',
      taskId: 'task-42',
      from: 'gemini',
      to: 'claude',
      summary: exactPayload,
    });

    const state = useAgentStore.getState();
    const sender = state.agents.gemini;
    expect(sender?.activeBubble?.summary).toBe(exactPayload);
    expect(sender?.activeBubble?.id).toBe('msg-1');
    expect(sender?.activeBubble?.to).toBe('claude');
    expect(state.agents.claude?.activeBubble).toBeUndefined();

    expect(state.messageLog).toHaveLength(1);
    expect(state.messageLog[0]?.summary).toBe(exactPayload);
    expect(state.rawEvents[0]?.channel).toBe('agent:message');
  });

  it('dismisses only the matching speech bubble id and supports clearMessages', () => {
    useAgentStore.getState().applyAgentMessage({
      id: 'msg-1',
      taskId: 'task-1',
      from: 'gemini',
      to: 'claude',
      summary: 'First summary',
    });

    useAgentStore.getState().dismissSpeechBubble('gemini', 'wrong-id');
    expect(useAgentStore.getState().agents.gemini?.activeBubble?.summary).toBe(
      'First summary',
    );

    useAgentStore.getState().dismissSpeechBubble('gemini', 'msg-1');
    expect(useAgentStore.getState().agents.gemini?.activeBubble).toBeUndefined();
    expect(useAgentStore.getState().messageLog).toHaveLength(1);

    useAgentStore.getState().clearMessages();
    expect(useAgentStore.getState().messageLog).toHaveLength(0);
  });

  it('queues sequential handoffs for the same sender and drains them on completeHandoff', () => {
    useAgentStore.getState().applyHandoffEvent({
      taskId: 'task-seq',
      from: 'claude',
      to: 'gemini',
      reason: 'First walk',
    });
    useAgentStore.getState().applyHandoffEvent({
      taskId: 'task-seq',
      from: 'claude',
      to: 'gpt',
      reason: 'Second walk',
    });

    let claude = useAgentStore.getState().agents.claude;
    expect(claude?.activeHandoff?.toAgentId).toBe('gemini');
    expect(claude?.handoffQueue).toHaveLength(1);
    expect(claude?.handoffQueue?.[0]?.toAgentId).toBe('gpt');

    useAgentStore.getState().completeHandoff('claude');
    claude = useAgentStore.getState().agents.claude;
    expect(claude?.activeHandoff?.toAgentId).toBe('gpt');
    expect(claude?.handoffQueue).toBeUndefined();

    useAgentStore.getState().completeHandoff('claude');
    claude = useAgentStore.getState().agents.claude;
    expect(claude?.activeHandoff).toBeUndefined();
  });

  it("sends the delivering avatar to Vision's Lookout when task completes", () => {
    useAgentStore.getState().completeTaskSubmission(
      'task-done-1',
      'Refactor this function',
      'queued',
    );
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-done-1',
      agentId: 'claude',
      status: 'assigned',
      detail: 'Matched [code]',
      ts: 100,
    });
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-done-1',
      agentId: 'claude',
      status: 'done',
      detail: 'Completed in 10ms',
      ts: 120,
    });

    const state = useAgentStore.getState();
    expect(state.activeTask?.routeDecision?.agentId).toBe('claude');
    expect(state.activeTask?.routeDecision?.reason).toBe('Matched [code]');

    const deliveryWalk = state.agents.claude?.activeHandoff;
    expect(deliveryWalk).toBeDefined();
    expect(deliveryWalk?.targetLabel).toBe("Vision's Lookout");
    expect(
      deliveryWalk?.outboundPath[deliveryWalk.outboundPath.length - 1]?.id,
    ).toBe('station:visions-lookout');
    expect(
      deliveryWalk?.returnPath[deliveryWalk.returnPath.length - 1]?.id,
    ).toBe('station:writing-study');
  });

  it('returns failed avatars back to idle on agent:status idle while preserving failure info', () => {
    useAgentStore.getState().completeTaskSubmission(
      'task-fail-1',
      'Failing task',
      'queued',
    );
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-fail-1',
      agentId: 'claude',
      status: 'working',
      ts: 200,
    });
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-fail-1',
      agentId: 'claude',
      status: 'failed',
      detail: '[auth] Mock authentication failed',
      ts: 210,
    });
    expect(useAgentStore.getState().agents.claude?.avatarState).toBe('error');

    useAgentStore.getState().applyAgentStatus({
      agentId: 'claude',
      status: 'idle',
      tokenUsage: { inputTokens: 0, outputTokens: 0 },
      ts: 211,
    });

    const state = useAgentStore.getState();
    expect(state.agents.claude?.avatarState).toBe('idle');
    expect(state.activeTask?.failedAgent).toBe('claude');
    expect(state.activeTask?.failureReason).toBe(
      '[auth] Mock authentication failed',
    );
  });

  it('tracks socket connecting, connected, disconnected, and empty agent states', () => {
    expect(useAgentStore.getState().socketStatus).toBe('connecting');

    useAgentStore.getState().setSocketStatus('connected');
    expect(useAgentStore.getState().socketStatus).toBe('connected');
    expect(useAgentStore.getState().socketConnected).toBe(true);

    useAgentStore.getState().setSocketStatus('disconnected', 'transport close');
    expect(useAgentStore.getState().socketStatus).toBe('disconnected');
    expect(useAgentStore.getState().socketConnected).toBe(false);
    expect(useAgentStore.getState().socketError).toBe('transport close');

    useAgentStore.getState().hydrateAgents([]);
    expect(Object.keys(useAgentStore.getState().agents)).toHaveLength(0);
  });

  it('transitions to needs_review on uncertain tasks and stays preserved across trailing idle', () => {
    useAgentStore.getState().completeTaskSubmission(
      'task-uncertain-1',
      'Check contract risk',
      'queued',
    );
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-uncertain-1',
      agentId: 'gemini',
      status: 'needs_review',
      detail: 'Low confidence (0.42 < 0.60): hedging_language',
      ts: 300,
    });

    expect(useAgentStore.getState().agents.gemini?.avatarState).toBe(
      'needs_review',
    );

    // Trailing agent:status idle preserves needs_review so shrug + amber flag stay visible
    useAgentStore.getState().applyAgentStatus({
      agentId: 'gemini',
      status: 'idle',
      tokenUsage: { inputTokens: 20, outputTokens: 15 },
      ts: 301,
    });

    expect(useAgentStore.getState().agents.gemini?.avatarState).toBe(
      'needs_review',
    );

    useAgentStore.getState().acknowledgeAvatar('gemini');
    expect(useAgentStore.getState().agents.gemini?.avatarState).toBe('idle');
  });

  it('tracks deposited Shared Library notes, read events, and selected note inspection', () => {
    const note = {
      id: 'note-1',
      authorAgentId: 'gemini' as const,
      title: 'SLA Notice',
      content: 'Contract includes 99.95% uptime SLA.',
      createdAt: 1000,
    };

    useAgentStore.getState().applyLibraryNoteAdded(note);
    useAgentStore.getState().applyLibraryNoteAdded(note);
    expect(useAgentStore.getState().libraryNotes).toHaveLength(1);
    expect(useAgentStore.getState().rawEvents[0]?.channel).toBe(
      'library:note_added',
    );

    useAgentStore.getState().applyLibraryNoteRead({
      noteId: 'note-1',
      readerAgentId: 'claude',
      ts: 2000,
    });
    expect(useAgentStore.getState().lastReadNote?.readerAgentId).toBe('claude');
    expect(useAgentStore.getState().rawEvents[0]?.channel).toBe(
      'library:note_read',
    );

    useAgentStore.getState().selectLibraryNote('note-1');
    expect(useAgentStore.getState().selectedLibraryNoteId).toBe('note-1');
    expect(useAgentStore.getState().libraryPanelOpen).toBe(true);
  });

  it('selects an avatar to open its Agent Card and refreshes card metrics via hydrateAgentCard', () => {
    expect(useAgentStore.getState().selectedAgentId).toBeUndefined();

    useAgentStore.getState().selectAgent('claude');
    expect(useAgentStore.getState().selectedAgentId).toBe('claude');

    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-card-1',
      agentId: 'claude',
      status: 'done',
      detail: 'Finished writing',
      ts: 500,
    });

    useAgentStore.getState().hydrateAgentCard({
      id: 'claude',
      displayName: 'Claude',
      provider: 'anthropic',
      modelLabel: 'mock-claude',
      specialties: ['writing', 'code', 'reasoning'],
      status: 'idle',
      room: 'writing-study',
      tokenUsage: { inputTokens: 140, outputTokens: 210 },
    });

    const claude = useAgentStore.getState().agents.claude;
    expect(claude?.card.modelLabel).toBe('mock-claude');
    expect(claude?.card.specialties).toEqual(['writing', 'code', 'reasoning']);
    expect(claude?.card.tokenUsage).toEqual({
      inputTokens: 140,
      outputTokens: 210,
    });
    expect(claude?.avatarState).toBe('celebrating');

    useAgentStore.getState().selectAgent(undefined);
    expect(useAgentStore.getState().selectedAgentId).toBeUndefined();
  });

  it('syncs updated tokenUsage for all agents including idle summarizer via hydrateAgents without resetting terminal visual states', () => {
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-cost-1',
      agentId: 'claude',
      status: 'done',
      detail: 'Completed primary task',
      ts: 600,
    });
    useAgentStore.getState().applyTaskEvent({
      taskId: 'task-cost-2',
      agentId: 'gemini',
      status: 'needs_review',
      detail: 'Needs human review',
      ts: 610,
    });

    const refreshedCards = makeAgentCards().map((card) => {
      if (card.id === 'claude') {
        return {
          ...card,
          tokenUsage: { inputTokens: 600, outputTokens: 450 },
        };
      }
      if (card.id === 'gemini') {
        return {
          ...card,
          tokenUsage: { inputTokens: 250, outputTokens: 150 },
        };
      }
      if (card.id === 'deepseek') {
        return {
          ...card,
          tokenUsage: { inputTokens: 90, outputTokens: 30 },
        };
      }
      return card;
    });

    useAgentStore.getState().hydrateAgents(refreshedCards);

    const state = useAgentStore.getState();
    expect(state.agents.claude?.card.tokenUsage).toEqual({
      inputTokens: 600,
      outputTokens: 450,
    });
    expect(state.agents.gemini?.card.tokenUsage).toEqual({
      inputTokens: 250,
      outputTokens: 150,
    });
    expect(state.agents.deepseek?.card.tokenUsage).toEqual({
      inputTokens: 90,
      outputTokens: 30,
    });
    expect(state.agents.claude?.avatarState).toBe('celebrating');
    expect(state.agents.gemini?.avatarState).toBe('needs_review');
    expect(state.agents.deepseek?.avatarState).toBe('idle');
  });
});
