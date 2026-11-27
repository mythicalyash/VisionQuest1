import type { AgentId } from '@vision-house/shared';
import { evaluateOutputConfidence } from './confidence.js';
import { AdapterError, type AdapterResult } from './types.js';

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_RETRY_DELAY_MS = 500;

export interface ExecutionOptions {
  provider: AgentId;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
}

export interface AttemptOutput {
  text: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
  flagged?: boolean;
  flagReason?: string;
  partialFailure?: boolean;
  confidenceOverride?: number;
}

const TIMEOUT_ERROR_NAMES = new Set([
  'AbortError',
  'TimeoutError',
  'APIConnectionTimeoutError',
  'HeadersTimeoutError',
]);

const TIMEOUT_ERROR_CODES = new Set([
  'ETIMEDOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** Extract numeric HTTP status code from SDK or custom error objects. */
export function extractErrorStatus(error: unknown): number | undefined {
  if (error instanceof AdapterError) {
    return error.status;
  }
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && Number.isInteger(status)) {
      return status;
    }
  }
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'number' && Number.isInteger(code)) {
      return code;
    }
  }
  return undefined;
}

function isTimeoutSignal(error: unknown, depth = 0): boolean {
  if (depth > 3 || error === null || typeof error !== 'object') {
    return false;
  }
  if (error instanceof AdapterError && error.kind === 'timeout') {
    return true;
  }
  const record = error as { name?: unknown; code?: unknown; cause?: unknown };
  if (typeof record.name === 'string' && TIMEOUT_ERROR_NAMES.has(record.name)) {
    return true;
  }
  if (typeof record.code === 'string' && TIMEOUT_ERROR_CODES.has(record.code)) {
    return true;
  }
  return 'cause' in record ? isTimeoutSignal(record.cause, depth + 1) : false;
}

function extractMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    return error;
  }
  return fallback;
}

function isRetryableError(error: unknown, timedOut: boolean): boolean {
  if (timedOut || isTimeoutSignal(error)) {
    return false;
  }
  if (error instanceof AdapterError && error.kind === 'rate_limit') {
    return true;
  }
  const status = extractErrorStatus(error);
  return status === 429 || (status !== undefined && status >= 500 && status < 600);
}

/** Normalize any thrown provider, network, or timeout error into AdapterError. */
export function normalizeAdapterError(
  error: unknown,
  provider: AgentId,
  timedOut = false,
): AdapterError {
  const status = extractErrorStatus(error);

  if (timedOut || isTimeoutSignal(error)) {
    return new AdapterError(
      'timeout',
      extractMessage(error, `Request to ${provider} timed out`),
      { provider, status, cause: error },
    );
  }

  if (error instanceof AdapterError) {
    if (error.provider === provider) {
      return error;
    }
    return new AdapterError(error.kind, error.message, {
      provider,
      status: error.status,
      cause: error,
    });
  }

  if (status === 401 || status === 403) {
    return new AdapterError(
      'auth',
      extractMessage(error, `Authentication failed for ${provider}`),
      { provider, status, cause: error },
    );
  }

  if (status === 429) {
    return new AdapterError(
      'rate_limit',
      extractMessage(error, `Rate limit exceeded for ${provider}`),
      { provider, status, cause: error },
    );
  }

  return new AdapterError(
    'unknown',
    extractMessage(error, `Unexpected error from ${provider}`),
    { provider, status, cause: error },
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function runAttemptWithTimeout(
  fn: (signal: AbortSignal) => Promise<AttemptOutput>,
  provider: AgentId,
  timeoutMs: number,
): Promise<{ output?: AttemptOutput; error?: unknown; timedOut: boolean }> {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(
        new AdapterError(
          'timeout',
          `Request to ${provider} timed out after ${timeoutMs}ms`,
          { provider },
        ),
      );
    }, timeoutMs);
  });

  const attemptPromise = fn(controller.signal);
  // Prevent unhandled rejection if the underlying SDK rejects after timeout wins the race.
  void attemptPromise.catch(() => {});

  try {
    const output = await Promise.race([attemptPromise, timeoutPromise]);
    return { output, timedOut: false };
  } catch (error) {
    return { error, timedOut };
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Execute an adapter call with a 30s timeout, one retry on 429/5xx,
 * normalized AdapterError handling, and latency measurement.
 */
export async function executeWithPolicy(
  options: ExecutionOptions,
  fn: (signal: AbortSignal) => Promise<AttemptOutput>,
): Promise<AdapterResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRetries = options.maxRetries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const startedAt = performance.now();

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const result = await runAttemptWithTimeout(fn, options.provider, timeoutMs);
    if (result.output !== undefined) {
      const assessed = evaluateOutputConfidence({
        text: result.output.text,
        flagged: result.output.flagged,
        retried: attempt > 0,
        partialFailure: result.output.partialFailure,
        confidenceOverride: result.output.confidenceOverride,
      });
      return {
        text: result.output.text,
        usage: result.output.usage,
        latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
        confidence: assessed.confidence,
        ...(assessed.signals.length > 0
          ? { confidenceSignals: assessed.signals }
          : {}),
        ...(result.output.flagged !== undefined
          ? { flagged: result.output.flagged }
          : {}),
        ...(result.output.flagReason !== undefined
          ? { flagReason: result.output.flagReason }
          : {}),
      };
    }

    if (attempt < maxRetries && isRetryableError(result.error, result.timedOut)) {
      if (retryDelayMs > 0) {
        await sleep(retryDelayMs);
      }
      continue;
    }

    throw normalizeAdapterError(result.error, options.provider, result.timedOut);
  }

  throw new AdapterError('unknown', `Unexpected retry exit for ${options.provider}`, {
    provider: options.provider,
  });
}
