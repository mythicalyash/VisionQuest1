import type {
  AgentCard,
  AgentId,
  AgentMessageEvent,
  AgentTokenUsage,
  LibraryNote,
  TaskEvent,
  TaskPlan,
  TaskStatus,
} from '@vision-house/shared';

const DEFAULT_SERVER_URL = 'http://127.0.0.1:4000';

export interface TaskSummary {
  taskId: string;
  prompt: string;
}

export interface TaskRouteDecisionPayload {
  agentId: AgentId;
  reason: string;
  confidence: number;
  alternatives: AgentId[];
  plan?: TaskPlan;
}

export interface TaskAdapterResultPayload {
  text: string;
  usage: AgentTokenUsage;
  latencyMs: number;
  confidence?: number;
  confidenceSignals?: string[];
  flagged?: boolean;
  flagReason?: string;
}

export interface TaskStepResultPayload {
  stepIndex: number;
  agentId: AgentId;
  instruction: string;
  attempts: number;
  result: TaskAdapterResultPayload;
  summaryToNext?: string;
}

export interface TaskRecordPayload {
  taskId: string;
  prompt: string;
  status: TaskStatus;
  agentId?: AgentId;
  routeDecision?: TaskRouteDecisionPayload;
  plan?: TaskPlan;
  stepResults?: TaskStepResultPayload[];
  summarizerUsage?: Array<{ agentId: AgentId; usage: AgentTokenUsage }>;
  messages?: AgentMessageEvent[];
  result?: TaskAdapterResultPayload;
  error?: {
    kind: string;
    message: string;
  };
  events: TaskEvent[];
  createdAt?: number;
  updatedAt?: number;
}

export interface SubmitTaskResponse {
  taskId: string;
  status: TaskStatus;
}

export function getServerUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SERVER_URL?.trim();
  const base =
    configured && configured.length > 0 ? configured : DEFAULT_SERVER_URL;
  return base.replace(/\/+$/, '');
}

function isAgentCard(value: unknown): value is AgentCard {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.displayName === 'string' &&
    typeof record.room === 'string' &&
    typeof record.status === 'string' &&
    Array.isArray(record.specialties)
  );
}

function isTaskRecordPayload(value: unknown): value is TaskRecordPayload {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.taskId === 'string' &&
    typeof record.prompt === 'string' &&
    typeof record.status === 'string' &&
    Array.isArray(record.events)
  );
}

/** Fetch live AgentCards from the Vision House backend `GET /agents`. */
export async function fetchAgents(signal?: AbortSignal): Promise<AgentCard[]> {
  const response = await fetch(`${getServerUrl()}/agents`, {
    method: 'GET',
    cache: 'no-store',
    signal,
  });

  if (!response.ok) {
    throw new Error(`GET /agents failed with HTTP ${response.status}`);
  }

  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isAgentCard)) {
    throw new Error('GET /agents returned an unexpected payload');
  }

  return data;
}

/** Fetch a single AgentCard from `GET /agents/:id`. */
export async function fetchAgentById(
  agentId: AgentId,
  signal?: AbortSignal,
): Promise<AgentCard | null> {
  const response = await fetch(
    `${getServerUrl()}/agents/${encodeURIComponent(agentId)}`,
    {
      method: 'GET',
      cache: 'no-store',
      signal,
    },
  );

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GET /agents/${agentId} failed with HTTP ${response.status}`);
  }

  const data: unknown = await response.json();
  return isAgentCard(data) ? data : null;
}

/** Submit a prompt via `POST /tasks` and return the queued taskId + initial status. */
export async function submitTaskPrompt(
  prompt: string,
  signal?: AbortSignal,
): Promise<SubmitTaskResponse> {
  const response = await fetch(`${getServerUrl()}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt }),
    signal,
  });

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorMsg =
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof (body as { error: unknown }).error === 'string'
        ? (body as { error: string }).error
        : `POST /tasks failed with HTTP ${response.status}`;
    throw new Error(errorMsg);
  }

  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as { taskId?: unknown }).taskId !== 'string' ||
    typeof (body as { status?: unknown }).status !== 'string'
  ) {
    throw new Error('POST /tasks returned an unexpected payload');
  }

  return body as SubmitTaskResponse;
}

/** Fetch full TaskRecord (`GET /tasks/:id`) including routing, steps, messages, and result. */
export async function fetchTaskRecord(
  taskId: string,
  signal?: AbortSignal,
): Promise<TaskRecordPayload | null> {
  const response = await fetch(
    `${getServerUrl()}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'GET',
      cache: 'no-store',
      signal,
    },
  );

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GET /tasks/${taskId} failed with HTTP ${response.status}`);
  }

  const data: unknown = await response.json();
  return isTaskRecordPayload(data) ? data : null;
}

/** Fetch a single task summary (`taskId` + `prompt`) from `GET /tasks/:id`. */
export async function fetchTask(
  taskId: string,
  signal?: AbortSignal,
): Promise<TaskSummary | null> {
  const record = await fetchTaskRecord(taskId, signal);
  return record ? { taskId: record.taskId, prompt: record.prompt } : null;
}

function isLibraryNote(value: unknown): value is LibraryNote {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.authorAgentId === 'string' &&
    typeof record.content === 'string' &&
    typeof record.createdAt === 'number'
  );
}

/** Fetch all Shared Library notes from `GET /library/notes`. */
export async function fetchLibraryNotes(
  signal?: AbortSignal,
): Promise<LibraryNote[]> {
  const response = await fetch(`${getServerUrl()}/library/notes`, {
    method: 'GET',
    cache: 'no-store',
    signal,
  });

  if (!response.ok) {
    throw new Error(`GET /library/notes failed with HTTP ${response.status}`);
  }

  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isLibraryNote)) {
    throw new Error('GET /library/notes returned an unexpected payload');
  }
  return data;
}

/** Read a specific Shared Library note as `readerAgentId`, emitting `library:note_read`. */
export async function readLibraryNote(
  noteId: string,
  readerAgentId: AgentId,
  signal?: AbortSignal,
): Promise<LibraryNote | null> {
  const response = await fetch(
    `${getServerUrl()}/library/notes/${encodeURIComponent(noteId)}?reader=${encodeURIComponent(readerAgentId)}`,
    {
      method: 'GET',
      cache: 'no-store',
      signal,
    },
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(
      `GET /library/notes/${noteId} failed with HTTP ${response.status}`,
    );
  }
  const data: unknown = await response.json();
  return isLibraryNote(data) ? data : null;
}
