import type { AgentId } from '@vision-house/shared';
import { executeWithPolicy } from './runner.js';
import {
  AdapterError,
  type AdapterInput,
  type AdapterResult,
  type AgentAdapter,
} from './types.js';

export type MockFailureMode =
  | 'none'
  | 'auth'
  | 'rate_limit'
  | 'timeout'
  | 'server_error'
  | 'unknown'
  | 'rate_limit_once'
  | 'server_error_once';

export interface MockAdapterOptions {
  id?: AgentId;
  delayMs?: number;
  failureMode?: MockFailureMode;
  responseText?: string | ((input: AdapterInput, attempt: number) => string);
  flagged?: boolean;
  flagReason?: string;
  partialFailure?: boolean;
  confidence?: number;
  timeoutMs?: number;
  retryDelayMs?: number;
}

function waitWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().length / 4));
}

/** Deterministic fake adapter with configurable delay and failure modes for tests and CLI. */
export class MockAdapter implements AgentAdapter {
  readonly id: AgentId;
  private readonly delayMs: number;
  private readonly failureMode: MockFailureMode;
  private readonly responseText?:
    | string
    | ((input: AdapterInput, attempt: number) => string);
  private readonly flagged?: boolean;
  private readonly flagReason?: string;
  private readonly partialFailure?: boolean;
  private readonly confidenceOverride?: number;
  private readonly timeoutMs?: number;
  private readonly retryDelayMs: number;
  private calls = 0;

  constructor(options: MockAdapterOptions = {}) {
    this.id = options.id ?? 'claude';
    this.delayMs = options.delayMs ?? 0;
    this.failureMode = options.failureMode ?? 'none';
    this.responseText = options.responseText;
    this.flagged = options.flagged;
    this.flagReason = options.flagReason;
    this.partialFailure = options.partialFailure;
    this.confidenceOverride = options.confidence;
    this.timeoutMs = options.timeoutMs;
    this.retryDelayMs = options.retryDelayMs ?? 0;
  }

  /** Number of raw attempt invocations performed so far. */
  get callCount(): number {
    return this.calls;
  }

  respond(input: AdapterInput): Promise<AdapterResult> {
    return executeWithPolicy(
      {
        provider: this.id,
        timeoutMs: this.timeoutMs,
        maxRetries: input.maxRetries,
        retryDelayMs: this.retryDelayMs,
      },
      async (signal) => {
        this.calls += 1;
        const attempt = this.calls;

        await waitWithAbort(this.delayMs, signal);
        this.maybeFail(attempt);

        const text =
          typeof this.responseText === 'function'
            ? this.responseText(input, attempt)
            : (this.responseText ?? `[mock:${this.id}] ${input.prompt}`);

        const contextText = (input.context ?? [])
          .map((message) => message.content)
          .join('\n');
        const combinedPrompt = [input.system ?? '', contextText, input.prompt]
          .filter((part) => part.length > 0)
          .join('\n');

        return {
          text,
          usage: {
            inputTokens: estimateTokens(combinedPrompt),
            outputTokens: estimateTokens(text),
          },
          ...(this.flagged !== undefined ? { flagged: this.flagged } : {}),
          ...(this.flagReason !== undefined
            ? { flagReason: this.flagReason }
            : {}),
          ...(this.partialFailure !== undefined
            ? { partialFailure: this.partialFailure }
            : {}),
          ...(this.confidenceOverride !== undefined
            ? { confidenceOverride: this.confidenceOverride }
            : {}),
        };
      },
    );
  }

  private maybeFail(attempt: number): void {
    switch (this.failureMode) {
      case 'none':
        return;
      case 'auth':
        throw new AdapterError('auth', 'Mock authentication failed', {
          provider: this.id,
          status: 401,
        });
      case 'rate_limit':
        throw new AdapterError('rate_limit', 'Mock rate limit exceeded', {
          provider: this.id,
          status: 429,
        });
      case 'rate_limit_once':
        if (attempt === 1) {
          throw new AdapterError('rate_limit', 'Mock transient 429', {
            provider: this.id,
            status: 429,
          });
        }
        return;
      case 'server_error':
        throw Object.assign(new Error('Mock upstream server error'), {
          status: 503,
        });
      case 'server_error_once':
        if (attempt === 1) {
          throw Object.assign(new Error('Mock transient 502'), {
            status: 502,
          });
        }
        return;
      case 'timeout':
        throw new AdapterError('timeout', 'Mock simulated timeout', {
          provider: this.id,
        });
      case 'unknown':
        throw new Error('Mock unexpected failure');
    }
  }
}

export function createMockAdapter(options?: MockAdapterOptions): MockAdapter {
  return new MockAdapter(options);
}
