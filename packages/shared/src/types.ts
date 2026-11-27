export type AgentId = 'claude' | 'gpt' | 'gemini' | 'grok' | 'deepseek';

export type TaskStatus =
  | 'queued'
  | 'assigned'
  | 'working'
  | 'waiting_on_tool'
  | 'needs_review'
  | 'done'
  | 'failed';

export type AgentStatus = 'idle' | 'working' | 'blocked' | 'offline';

export interface AgentTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface AgentCard {
  id: AgentId;
  displayName: string;
  provider: string;
  modelLabel: string;
  specialties: string[];
  status: AgentStatus;
  currentTaskId?: string;
  room: string;
  tokenUsage: AgentTokenUsage;
}

export interface TaskEvent {
  taskId: string;
  agentId?: AgentId;
  status: TaskStatus;
  ts: number;
  detail?: string;
}

export interface AgentStatusEvent {
  agentId: AgentId;
  status: AgentStatus;
  currentTaskId?: string;
  tokenUsage: AgentTokenUsage;
  ts: number;
}

export interface HandoffEvent {
  taskId: string;
  from: AgentId;
  to: AgentId;
  reason: string;
}

export interface TaskPlanStep {
  agentId: AgentId;
  instruction: string;
}

/** Ordered list of up to 3 sequential agent steps. */
export type TaskPlan = TaskPlanStep[];

export interface AgentMessageEvent {
  id: string;
  taskId: string;
  from: AgentId;
  to: AgentId;
  summary: string;
}

export interface LibraryNote {
  id: string;
  authorAgentId: AgentId;
  title?: string;
  content: string;
  taskId?: string;
  tags?: string[];
  createdAt: number;
}

export interface LibraryNoteReadEvent {
  noteId: string;
  readerAgentId: AgentId;
  taskId?: string;
  ts: number;
}
