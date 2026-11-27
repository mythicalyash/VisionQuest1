import type {
  AgentCard,
  AgentId,
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  LibraryNote,
  LibraryNoteReadEvent,
  TaskEvent,
  TaskStatus,
} from '@vision-house/shared';
import { create } from 'zustand';
import {
  HOUSE_ROOM_BY_ID,
  HOUSE_WAYPOINT_GRAPH,
} from '@/config/house.config';
import type { TaskRecordPayload } from '@/lib/agentsApi';
import { findShortestPath } from '@/lib/pathfinding';
import {
  deriveInitialVisualState,
  isPreservedTerminalVisualState,
  reduceAgentStatusEvent,
  reduceTaskEvent,
  type ActiveHandoff,
  type ActiveTaskState,
  type AgentRuntimeState,
  type SocketConnectionStatus,
} from './avatarStateMachine';

const MAX_DEBUG_EVENTS = 100;
const MAX_MESSAGE_LOG = 100;
const LOOKOUT_ROOM_ID = 'visions-lookout';

export type DebugEventChannel =
  | 'task:event'
  | 'agent:status'
  | 'agent:message'
  | 'task:handoff'
  | 'library:note_added'
  | 'library:note_read';

export type AnyAgentSocketEvent =
  | TaskEvent
  | AgentStatusEvent
  | AgentMessageEvent
  | HandoffEvent
  | LibraryNote
  | LibraryNoteReadEvent;

export interface DebugEventEntry {
  id: string;
  channel: DebugEventChannel;
  receivedAt: number;
  payload: AnyAgentSocketEvent;
}

export interface AgentMessageLogEntry extends AgentMessageEvent {
  receivedAt: number;
}

interface AgentStoreState {
  agents: Partial<Record<AgentId, AgentRuntimeState>>;
  taskPrompts: Record<string, string>;
  rawEvents: DebugEventEntry[];
  messageLog: AgentMessageLogEntry[];
  socketStatus: SocketConnectionStatus;
  socketConnected: boolean;
  socketError?: string;
  activeTask?: ActiveTaskState;
  submittingPrompt: boolean;
  submitError?: string;
  libraryNotes: LibraryNote[];
  selectedLibraryNoteId?: string;
  libraryPanelOpen: boolean;
  lastReadNote?: LibraryNoteReadEvent;
  selectedAgentId?: AgentId;
  hydrateAgents: (cards: AgentCard[]) => void;
  hydrateAgentCard: (card: AgentCard) => void;
  selectAgent: (agentId?: AgentId) => void;
  hydrateLibraryNotes: (notes: LibraryNote[]) => void;
  applyLibraryNoteAdded: (note: LibraryNote) => void;
  applyLibraryNoteRead: (event: LibraryNoteReadEvent) => void;
  selectLibraryNote: (noteId?: string) => void;
  setLibraryPanelOpen: (open: boolean) => void;
  applyTaskEvent: (event: TaskEvent) => void;
  applyAgentStatus: (event: AgentStatusEvent) => void;
  applyAgentMessage: (event: AgentMessageEvent) => void;
  dismissSpeechBubble: (agentId: AgentId, bubbleId: string) => void;
  applyHandoffEvent: (event: HandoffEvent) => void;
  completeHandoff: (agentId: AgentId) => void;
  setTaskPrompt: (taskId: string, prompt: string) => void;
  beginTaskSubmission: (prompt: string) => void;
  completeTaskSubmission: (
    taskId: string,
    prompt: string,
    status: TaskStatus,
  ) => void;
  failTaskSubmission: (error: string) => void;
  hydrateTaskRecord: (record: TaskRecordPayload) => void;
  clearActiveTask: () => void;
  acknowledgeAvatar: (agentId: AgentId) => void;
  clearEvents: () => void;
  clearMessages: () => void;
  setSocketStatus: (status: SocketConnectionStatus, error?: string) => void;
  setSocketConnected: (connected: boolean) => void;
}

function appendDebugEvent(
  list: DebugEventEntry[],
  channel: DebugEventChannel,
  payload: AnyAgentSocketEvent,
  now: number,
): DebugEventEntry[] {
  const entry: DebugEventEntry = {
    id: `${channel}-${now}-${Math.random().toString(36).slice(2, 8)}`,
    channel,
    receivedAt: now,
    payload,
  };
  return [entry, ...list].slice(0, MAX_DEBUG_EVENTS);
}

function buildStationWalk(
  fromRoomId: string,
  targetNodeId: string,
  toAgentId: AgentId,
  targetLabel: string | undefined,
  targetFacing: number,
  reason: string,
  taskId: string,
  now: number,
): ActiveHandoff | undefined {
  const startId = `station:${fromRoomId}`;
  const outbound = findShortestPath(HOUSE_WAYPOINT_GRAPH, startId, targetNodeId);
  if (outbound.length === 0) {
    return undefined;
  }
  const returning = findShortestPath(HOUSE_WAYPOINT_GRAPH, targetNodeId, startId);
  return {
    id: `walk-${now}-${Math.random().toString(36).slice(2, 7)}`,
    taskId,
    toAgentId,
    ...(targetLabel ? { targetLabel } : {}),
    reason,
    outboundPath: outbound,
    returnPath: returning,
    targetFacing,
  };
}

function enqueueWalkOnAgent(
  agent: AgentRuntimeState,
  walk: ActiveHandoff | undefined,
): AgentRuntimeState {
  if (!walk) {
    return agent;
  }
  const isWalking = Boolean(agent.activeHandoff);
  return {
    ...agent,
    activeHandoff: isWalking ? agent.activeHandoff : walk,
    handoffQueue: isWalking
      ? [...(agent.handoffQueue ?? []), walk]
      : agent.handoffQueue,
  };
}

function updateActiveTaskFromEvent(
  state: AgentStoreState,
  event: TaskEvent,
  now: number,
): ActiveTaskState | undefined {
  const existing = state.activeTask;
  const cachedPrompt = state.taskPrompts[event.taskId];
  const shouldAdopt =
    existing?.taskId === event.taskId ||
    event.status === 'queued' ||
    event.status === 'assigned';

  if (!shouldAdopt) {
    return existing;
  }

  const base: ActiveTaskState =
    existing && existing.taskId === event.taskId
      ? { ...existing }
      : {
          taskId: event.taskId,
          prompt: cachedPrompt ?? existing?.prompt ?? '',
          status: event.status,
          updatedAt: now,
        };

  if (cachedPrompt && !base.prompt) {
    base.prompt = cachedPrompt;
  }

  base.status = event.status;
  base.updatedAt = now;

  if (event.status === 'assigned' && event.agentId && !base.routeDecision) {
    base.routeDecision = {
      agentId: event.agentId,
      reason: event.detail ?? `Assigned to ${event.agentId}`,
      confidence: 1,
      alternatives: [],
    };
  }

  if (event.status === 'failed') {
    base.failedAgent =
      event.agentId ?? base.failedAgent ?? base.routeDecision?.agentId;
    base.failureReason = event.detail ?? 'Task execution failed';
  }

  return base;
}

export const useAgentStore = create<AgentStoreState>((set) => ({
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

  hydrateAgents: (cards) =>
    set((state) => {
      const now = Date.now();
      const nextAgents: Partial<Record<AgentId, AgentRuntimeState>> = {};

      for (const card of cards) {
        const existing = state.agents[card.id];
        const taskId = card.currentTaskId ?? existing?.currentTaskId;
        const cachedPrompt = taskId ? state.taskPrompts[taskId] : undefined;

        if (
          existing &&
          isPreservedTerminalVisualState(existing.avatarState) &&
          card.status === 'idle'
        ) {
          nextAgents[card.id] = {
            ...existing,
            card,
            taskPrompt: cachedPrompt ?? existing.taskPrompt,
          };
          continue;
        }

        nextAgents[card.id] = {
          card,
          avatarState: deriveInitialVisualState(card),
          currentTaskId: card.currentTaskId,
          taskPrompt: cachedPrompt ?? existing?.taskPrompt,
          detail: existing?.detail,
          lastEvent: existing?.lastEvent,
          terminalTaskId: existing?.terminalTaskId,
          activeHandoff: existing?.activeHandoff,
          handoffQueue: existing?.handoffQueue,
          activeBubble: existing?.activeBubble,
          stateEnteredAt: existing?.stateEnteredAt ?? now,
        };
      }

      return { agents: nextAgents };
    }),

  applyTaskEvent: (event) =>
    set((state) => {
      const now = Date.now();
      const rawEvents = appendDebugEvent(
        state.rawEvents,
        'task:event',
        event,
        now,
      );
      const nextActiveTask = updateActiveTaskFromEvent(state, event, now);

      if (!event.agentId) {
        return { rawEvents, activeTask: nextActiveTask };
      }

      const prev = state.agents[event.agentId];
      if (!prev) {
        return { rawEvents, activeTask: nextActiveTask };
      }

      const cachedPrompt = state.taskPrompts[event.taskId];
      let nextAgent = reduceTaskEvent(prev, event, cachedPrompt, now);

      // On task completion, send the delivering avatar up to Vision's Lookout once per taskId.
      if (event.status === 'done' && event.taskId !== prev.terminalTaskId) {
        const lookoutFacing =
          HOUSE_ROOM_BY_ID[LOOKOUT_ROOM_ID]?.station.facing ?? Math.PI;
        const deliveryWalk = buildStationWalk(
          prev.card.room,
          `station:${LOOKOUT_ROOM_ID}`,
          event.agentId,
          "Vision's Lookout",
          lookoutFacing,
          "Delivering result to Vision's Lookout",
          event.taskId,
          now,
        );
        nextAgent = enqueueWalkOnAgent(nextAgent, deliveryWalk);
      }

      return {
        rawEvents,
        activeTask: nextActiveTask,
        agents: {
          ...state.agents,
          [event.agentId]: nextAgent,
        },
      };
    }),

  applyAgentStatus: (event) =>
    set((state) => {
      const now = Date.now();
      const rawEvents = appendDebugEvent(
        state.rawEvents,
        'agent:status',
        event,
        now,
      );

      const prev = state.agents[event.agentId];
      if (!prev) {
        return { rawEvents };
      }

      const taskId = event.currentTaskId ?? prev.currentTaskId;
      const cachedPrompt = taskId ? state.taskPrompts[taskId] : undefined;
      const nextAgent = reduceAgentStatusEvent(prev, event, cachedPrompt, now);

      return {
        rawEvents,
        agents: {
          ...state.agents,
          [event.agentId]: nextAgent,
        },
      };
    }),

  applyAgentMessage: (event) =>
    set((state) => {
      const now = Date.now();
      const rawEvents = appendDebugEvent(
        state.rawEvents,
        'agent:message',
        event,
        now,
      );
      const messageLog: AgentMessageLogEntry[] = [
        ...state.messageLog,
        { ...event, receivedAt: now },
      ].slice(-MAX_MESSAGE_LOG);

      const sender = state.agents[event.from];
      if (!sender) {
        return { rawEvents, messageLog };
      }

      return {
        rawEvents,
        messageLog,
        agents: {
          ...state.agents,
          [event.from]: {
            ...sender,
            lastEvent: event,
            activeBubble: {
              id: event.id,
              taskId: event.taskId,
              from: event.from,
              to: event.to,
              summary: event.summary,
              shownAt: now,
            },
          },
        },
      };
    }),

  dismissSpeechBubble: (agentId, bubbleId) =>
    set((state) => {
      const current = state.agents[agentId];
      if (!current?.activeBubble || current.activeBubble.id !== bubbleId) {
        return state;
      }
      return {
        agents: {
          ...state.agents,
          [agentId]: {
            ...current,
            activeBubble: undefined,
          },
        },
      };
    }),

  applyHandoffEvent: (event) =>
    set((state) => {
      const now = Date.now();
      const rawEvents = appendDebugEvent(
        state.rawEvents,
        'task:handoff',
        event,
        now,
      );

      const fromAgent = state.agents[event.from];
      const toAgent = state.agents[event.to];
      if (!fromAgent || !toAgent) {
        return { rawEvents };
      }

      const targetNodeId = `entry:${toAgent.card.room}`;
      const toRoom = HOUSE_ROOM_BY_ID[toAgent.card.room];
      const entryNode = HOUSE_WAYPOINT_GRAPH.nodes.find(
        (node) => node.id === targetNodeId,
      );
      const targetFacing =
        toRoom && entryNode
          ? Math.atan2(
              toRoom.station.x - entryNode.x,
              toRoom.station.z - entryNode.z,
            )
          : fromAgent.card.room === toAgent.card.room
            ? 0
            : Math.PI;

      const walk = buildStationWalk(
        fromAgent.card.room,
        targetNodeId,
        event.to,
        undefined,
        targetFacing,
        event.reason,
        event.taskId,
        now,
      );

      if (!walk) {
        return { rawEvents };
      }

      return {
        rawEvents,
        agents: {
          ...state.agents,
          [event.from]: enqueueWalkOnAgent(
            { ...fromAgent, lastEvent: event },
            walk,
          ),
        },
      };
    }),

  completeHandoff: (agentId) =>
    set((state) => {
      const current = state.agents[agentId];
      if (!current || !current.activeHandoff) {
        return state;
      }
      const [nextQueued, ...remainingQueue] = current.handoffQueue ?? [];
      return {
        agents: {
          ...state.agents,
          [agentId]: {
            ...current,
            activeHandoff: nextQueued,
            handoffQueue:
              remainingQueue.length > 0 ? remainingQueue : undefined,
          },
        },
      };
    }),

  setTaskPrompt: (taskId, prompt) =>
    set((state) => {
      const nextPrompts = {
        ...state.taskPrompts,
        [taskId]: prompt,
      };
      const nextAgents = { ...state.agents };
      let changed = false;

      for (const key of Object.keys(nextAgents) as AgentId[]) {
        const current = nextAgents[key];
        if (current && current.currentTaskId === taskId) {
          nextAgents[key] = {
            ...current,
            taskPrompt: prompt,
          };
          changed = true;
        }
      }

      const nextActiveTask =
        state.activeTask?.taskId === taskId && !state.activeTask.prompt
          ? { ...state.activeTask, prompt }
          : state.activeTask;

      return {
        taskPrompts: nextPrompts,
        activeTask: nextActiveTask,
        ...(changed ? { agents: nextAgents } : {}),
      };
    }),

  beginTaskSubmission: () =>
    set({
      submittingPrompt: true,
      submitError: undefined,
    }),

  completeTaskSubmission: (taskId, prompt, status) =>
    set((state) => {
      const now = Date.now();
      const nextPrompts = {
        ...state.taskPrompts,
        [taskId]: prompt,
      };
      const existing = state.activeTask;
      const merged: ActiveTaskState =
        existing && existing.taskId === taskId
          ? {
              ...existing,
              prompt,
              updatedAt: now,
            }
          : {
              taskId,
              prompt,
              status,
              updatedAt: now,
            };

      return {
        submittingPrompt: false,
        submitError: undefined,
        taskPrompts: nextPrompts,
        activeTask: merged,
      };
    }),

  failTaskSubmission: (error) =>
    set({
      submittingPrompt: false,
      submitError: error,
    }),

  hydrateTaskRecord: (record) =>
    set((state) => {
      const now = Date.now();
      const nextPrompts = {
        ...state.taskPrompts,
        [record.taskId]: record.prompt,
      };
      const current = state.activeTask;
      if (current && current.taskId !== record.taskId) {
        return { taskPrompts: nextPrompts };
      }

      const failedEvent = [...record.events]
        .reverse()
        .find((event) => event.status === 'failed');

      const nextActiveTask: ActiveTaskState = {
        taskId: record.taskId,
        prompt: record.prompt,
        status: record.status,
        routeDecision: record.routeDecision ?? current?.routeDecision,
        plan: record.plan ?? record.routeDecision?.plan ?? current?.plan,
        record,
        failedAgent:
          record.status === 'failed'
            ? (record.agentId ?? failedEvent?.agentId ?? current?.failedAgent)
            : undefined,
        failureReason:
          record.status === 'failed'
            ? (record.error?.message ??
              failedEvent?.detail ??
              current?.failureReason ??
              'Task execution failed')
            : undefined,
        updatedAt: now,
      };

      return {
        taskPrompts: nextPrompts,
        activeTask: nextActiveTask,
      };
    }),

  clearActiveTask: () =>
    set({
      activeTask: undefined,
      submitError: undefined,
    }),

  acknowledgeAvatar: (agentId) =>
    set((state) => {
      const current = state.agents[agentId];
      if (!current) {
        return state;
      }
      return {
        agents: {
          ...state.agents,
          [agentId]: {
            ...current,
            avatarState: deriveInitialVisualState(current.card),
            currentTaskId: current.card.currentTaskId,
            taskPrompt: undefined,
            terminalTaskId: undefined,
            stateEnteredAt: Date.now(),
          },
        },
      };
    }),

  clearEvents: () => set({ rawEvents: [] }),

  clearMessages: () =>
    set((state) => {
      const nextAgents = { ...state.agents };
      for (const key of Object.keys(nextAgents) as AgentId[]) {
        const current = nextAgents[key];
        if (current?.activeBubble) {
          nextAgents[key] = {
            ...current,
            activeBubble: undefined,
          };
        }
      }
      return { messageLog: [], agents: nextAgents };
    }),

  setSocketStatus: (status, error) =>
    set({
      socketStatus: status,
      socketConnected: status === 'connected',
      socketError: status === 'connected' ? undefined : error,
    }),

  setSocketConnected: (connected) =>
    set({
      socketConnected: connected,
      socketStatus: connected ? 'connected' : 'disconnected',
      socketError: undefined,
    }),

  hydrateLibraryNotes: (notes) =>
    set({ libraryNotes: notes }),

  applyLibraryNoteAdded: (note) =>
    set((state) => {
      const now = Date.now();
      const rawEvents = appendDebugEvent(
        state.rawEvents,
        'library:note_added',
        note,
        now,
      );
      const exists = state.libraryNotes.some((n) => n.id === note.id);
      const libraryNotes = exists
        ? state.libraryNotes
        : [...state.libraryNotes, note].slice(-40);
      return { rawEvents, libraryNotes };
    }),

  applyLibraryNoteRead: (event) =>
    set((state) => ({
      rawEvents: appendDebugEvent(
        state.rawEvents,
        'library:note_read',
        event,
        Date.now(),
      ),
      lastReadNote: event,
    })),

  selectLibraryNote: (noteId) =>
    set({
      selectedLibraryNoteId: noteId,
      ...(noteId ? { libraryPanelOpen: true } : {}),
    }),

  setLibraryPanelOpen: (open) => set({ libraryPanelOpen: open }),

  selectAgent: (agentId) => set({ selectedAgentId: agentId }),

  hydrateAgentCard: (card) =>
    set((state) => {
      const existing = state.agents[card.id];
      const now = Date.now();
      const taskId = card.currentTaskId ?? existing?.currentTaskId;
      const cachedPrompt = taskId ? state.taskPrompts[taskId] : undefined;

      if (!existing) {
        return {
          agents: {
            ...state.agents,
            [card.id]: {
              card,
              avatarState: deriveInitialVisualState(card),
              currentTaskId: card.currentTaskId,
              taskPrompt: cachedPrompt,
              stateEnteredAt: now,
            },
          },
        };
      }

      return {
        agents: {
          ...state.agents,
          [card.id]: {
            ...existing,
            card,
            taskPrompt: cachedPrompt ?? existing.taskPrompt,
          },
        },
      };
    }),
}));
