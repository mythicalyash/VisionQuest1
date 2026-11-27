import type { TaskStatus } from '@vision-house/shared';

export const ALLOWED_TASK_TRANSITIONS: Readonly<
  Record<TaskStatus, readonly TaskStatus[]>
> = {
  queued: ['assigned', 'failed'],
  assigned: ['working', 'failed'],
  working: ['working', 'waiting_on_tool', 'done', 'needs_review', 'failed'],
  waiting_on_tool: ['working', 'done', 'needs_review', 'failed'],
  done: [],
  needs_review: [],
  failed: [],
};

/** Thrown when attempting an illegal task lifecycle transition. */
export class InvalidTaskTransitionError extends Error {
  readonly from: TaskStatus;
  readonly to: TaskStatus;

  constructor(from: TaskStatus, to: TaskStatus) {
    super(`Illegal task status transition: ${from} -> ${to}`);
    this.name = 'InvalidTaskTransitionError';
    this.from = from;
    this.to = to;
  }
}

/** Return true if transitioning from `from` to `to` is allowed. */
export function validateTaskTransition(
  from: TaskStatus,
  to: TaskStatus,
): boolean {
  return ALLOWED_TASK_TRANSITIONS[from].includes(to);
}

/** Assert a valid lifecycle transition or throw InvalidTaskTransitionError. */
export function assertValidTransition(
  from: TaskStatus,
  to: TaskStatus,
): void {
  if (!validateTaskTransition(from, to)) {
    throw new InvalidTaskTransitionError(from, to);
  }
}
