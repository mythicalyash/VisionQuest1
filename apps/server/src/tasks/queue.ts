import type { TaskJobHandler, TaskJobPayload, TaskQueue } from './types.js';

/** In-memory TaskQueue processing jobs asynchronously via microtasks. */
export class InMemoryTaskQueue implements TaskQueue {
  private readonly pending: TaskJobPayload[] = [];
  private readonly inFlight = new Set<Promise<void>>();
  private handler?: TaskJobHandler;
  private scheduled = false;
  private closed = false;

  async enqueue(job: TaskJobPayload): Promise<void> {
    if (this.closed) {
      throw new Error('Cannot enqueue task on a closed TaskQueue.');
    }
    this.pending.push(job);
    this.scheduleDrain();
  }

  process(handler: TaskJobHandler): void {
    this.handler = handler;
    this.scheduleDrain();
  }

  async close(): Promise<void> {
    this.closed = true;
    this.pending.length = 0;
    await Promise.allSettled(Array.from(this.inFlight));
  }

  private scheduleDrain(): void {
    if (
      this.closed ||
      this.scheduled ||
      !this.handler ||
      this.pending.length === 0
    ) {
      return;
    }

    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      this.drain();
    });
  }

  private drain(): void {
    if (this.closed || !this.handler) {
      return;
    }

    while (this.pending.length > 0 && !this.closed) {
      const job = this.pending.shift()!;
      const run = Promise.resolve()
        .then(() => this.handler!(job))
        .catch(() => {})
        .finally(() => {
          this.inFlight.delete(run);
        });
      this.inFlight.add(run);
    }
  }
}
