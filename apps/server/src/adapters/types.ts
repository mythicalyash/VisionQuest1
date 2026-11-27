import type { AgentId } from '@vision-house/shared';

export interface ConversationMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AdapterInput {
  prompt: string;
  system?: string;
  context?: ConversationMessage[];
  maxRetries?: number;
}

export type AdapterResult = {
  text: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
  latencyMs: number;
  confidence: number;
  confidenceSignals?: string[];
  flagged?: boolean;
  flagReason?: string;
};

export interface AgentAdapter {
  id: AgentId;
  respond(input: AdapterInput): Promise<AdapterResult>;
}

export type AdapterErrorKind = 'auth' | 'rate_limit' | 'timeout' | 'unknown';

export interface AdapterErrorOptions {
  provider?: AgentId;
  status?: number;
  cause?: unknown;
}

/** Normalized error thrown by all model adapters. */
export class AdapterError extends Error {
  readonly kind: AdapterErrorKind;
  readonly provider?: AgentId;
  readonly status?: number;

  constructor(
    kind: AdapterErrorKind,
    message: string,
    options?: AdapterErrorOptions,
  ) {
    super(
      message,
      options?.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'AdapterError';
    this.kind = kind;
    this.provider = options?.provider;
    this.status = options?.status;
  }
}
