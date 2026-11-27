import { EventEmitter } from 'node:events';
import type {
  AgentMessageEvent,
  HandoffEvent,
  TaskEvent,
} from '@vision-house/shared';

export type TaskEventListener = (event: TaskEvent) => void;
export type AgentMessageListener = (event: AgentMessageEvent) => void;
export type TaskHandoffListener = (event: HandoffEvent) => void;

/** Typed EventEmitter publishing TaskEvent, AgentMessageEvent, and HandoffEvent payloads. */
export class TaskEventEmitter extends EventEmitter {
  emitTaskEvent(event: TaskEvent): boolean {
    return this.emit('task:event', event);
  }

  onTaskEvent(listener: TaskEventListener): this {
    return this.on('task:event', listener);
  }

  offTaskEvent(listener: TaskEventListener): this {
    return this.off('task:event', listener);
  }

  emitAgentMessage(event: AgentMessageEvent): boolean {
    return this.emit('agent:message', event);
  }

  onAgentMessage(listener: AgentMessageListener): this {
    return this.on('agent:message', listener);
  }

  offAgentMessage(listener: AgentMessageListener): this {
    return this.off('agent:message', listener);
  }

  emitTaskHandoff(event: HandoffEvent): boolean {
    return this.emit('task:handoff', event);
  }

  onTaskHandoff(listener: TaskHandoffListener): this {
    return this.on('task:handoff', listener);
  }

  offTaskHandoff(listener: TaskHandoffListener): this {
    return this.off('task:handoff', listener);
  }
}
