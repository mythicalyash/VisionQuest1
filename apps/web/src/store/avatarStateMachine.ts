import type {
  AgentCard,
  AgentId,
  AgentMessageEvent,
  AgentStatusEvent,
  HandoffEvent,
  TaskEvent,
  TaskPlan,
  TaskStatus,
} from '@vision-house/shared';
import type { WaypointNode } from '@/config/house.config';
import type {
  TaskRecordPayload,
  TaskRouteDecisionPayload,
} from '@/lib/agentsApi';

export type SocketConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface ActiveTaskState {
  taskId: string;
  prompt: string;
  status: TaskStatus;
  routeDecision?: TaskRouteDecisionPayload;
  plan?: TaskPlan;
  record?: TaskRecordPayload;
  failedAgent?: AgentId;
  failureReason?: string;
  updatedAt: number;
}

export type AvatarVisualState =
  | 'idle'
  | 'working'
  | 'blocked'
  | 'needs_review'
  | 'celebrating'
  | 'error';

export interface ActiveHandoff {
  readonly id: string;
  readonly taskId: string;
  readonly toAgentId: AgentId;
  readonly targetLabel?: string;
  readonly reason: string;
  readonly outboundPath: readonly WaypointNode[];
  readonly returnPath: readonly WaypointNode[];
  readonly targetFacing: number;
}

export interface AgentSpeechBubble {
  readonly id: string;
  readonly taskId: string;
  readonly from: AgentId;
  readonly to: AgentId;
  readonly summary: string;
  readonly shownAt: number;
}

export interface AgentRuntimeState {
  card: AgentCard;
  avatarState: AvatarVisualState;
  currentTaskId?: string;
  taskPrompt?: string;
  detail?: string;
  lastEvent?: TaskEvent | AgentStatusEvent | AgentMessageEvent | HandoffEvent;
  terminalTaskId?: string;
  activeHandoff?: ActiveHandoff;
  handoffQueue?: readonly ActiveHandoff[];
  activeBubble?: AgentSpeechBubble;
  stateEnteredAt: number;
}

export function deriveInitialVisualState(card: AgentCard): AvatarVisualState {
  if (card.status === 'working') {
    return 'working';
  }
  if (card.status === 'blocked') {
    return 'blocked';
  }
  return 'idle';
}

/** Pure event-driven transition from incoming `task:event` payloads. */
export function reduceTaskEvent(
  prev: AgentRuntimeState,
  event: TaskEvent,
  cachedPrompt: string | undefined,
  now: number,
): AgentRuntimeState {
  let nextState: AvatarVisualState = prev.avatarState;
  let nextTaskId: string | undefined = prev.currentTaskId;
  let nextTerminalTaskId = prev.terminalTaskId;

  switch (event.status) {
    case 'assigned':
    case 'working':
      nextState = 'working';
      nextTaskId = event.taskId;
      nextTerminalTaskId = undefined;
      break;
    case 'waiting_on_tool':
      nextState = 'blocked';
      nextTaskId = event.taskId;
      nextTerminalTaskId = undefined;
      break;
    case 'needs_review':
      nextState = 'needs_review';
      nextTaskId = event.taskId;
      nextTerminalTaskId = event.taskId;
      break;
    case 'done':
      nextState = 'celebrating';
      nextTaskId = event.taskId;
      nextTerminalTaskId = event.taskId;
      break;
    case 'failed':
      nextState = 'error';
      nextTaskId = event.taskId;
      nextTerminalTaskId = event.taskId;
      break;
    case 'queued':
      break;
  }

  const enteredNewState =
    nextState !== prev.avatarState ||
    ((nextState === 'celebrating' ||
      nextState === 'error' ||
      nextState === 'needs_review') &&
      event.taskId !== prev.terminalTaskId);

  return {
    ...prev,
    avatarState: nextState,
    currentTaskId: nextTaskId,
    taskPrompt:
      cachedPrompt ??
      (nextTaskId === prev.currentTaskId ? prev.taskPrompt : undefined),
    detail: event.detail ?? prev.detail,
    lastEvent: event,
    terminalTaskId: nextTerminalTaskId,
    stateEnteredAt: enteredNewState ? now : prev.stateEnteredAt,
  };
}

/** True for terminal feedback visuals preserved across trailing `idle` card/status updates. */
export function isPreservedTerminalVisualState(
  state: AvatarVisualState,
): boolean {
  return state === 'celebrating' || state === 'needs_review';
}

/** Pure event-driven transition from incoming `agent:status` payloads. */
export function reduceAgentStatusEvent(
  prev: AgentRuntimeState,
  event: AgentStatusEvent,
  cachedPrompt: string | undefined,
  now: number,
): AgentRuntimeState {
  const updatedCard: AgentCard = {
    ...prev.card,
    status: event.status,
    currentTaskId: event.currentTaskId,
    tokenUsage: event.tokenUsage,
  };

  let nextState: AvatarVisualState = prev.avatarState;
  let nextTaskId: string | undefined = prev.currentTaskId;
  let nextTerminalTaskId = prev.terminalTaskId;

  if (event.status === 'working') {
    nextState = 'working';
    nextTaskId = event.currentTaskId ?? prev.currentTaskId;
    nextTerminalTaskId = undefined;
  } else if (event.status === 'blocked') {
    nextState = 'blocked';
    nextTaskId = event.currentTaskId ?? prev.currentTaskId;
    nextTerminalTaskId = undefined;
  } else if (event.status === 'idle') {
    // Preserve celebrating and needs_review visuals so users see completion/shrug feedback until reset.
    if (!isPreservedTerminalVisualState(prev.avatarState)) {
      nextState = 'idle';
      nextTaskId = undefined;
      nextTerminalTaskId = undefined;
    }
  } else if (event.status === 'offline') {
    nextState = 'idle';
    nextTaskId = undefined;
    nextTerminalTaskId = undefined;
  }

  const enteredNewState = nextState !== prev.avatarState;

  return {
    ...prev,
    card: updatedCard,
    avatarState: nextState,
    currentTaskId: nextTaskId,
    taskPrompt:
      nextTaskId !== undefined
        ? (cachedPrompt ??
          (nextTaskId === prev.currentTaskId ? prev.taskPrompt : undefined))
        : undefined,
    lastEvent: event,
    terminalTaskId: nextTerminalTaskId,
    stateEnteredAt: enteredNewState ? now : prev.stateEnteredAt,
  };
}
