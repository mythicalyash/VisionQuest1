import Anthropic from '@anthropic-ai/sdk';
import { DEFAULT_TIMEOUT_MS, executeWithPolicy } from './runner.js';
import type { AdapterInput, AdapterResult, AgentAdapter } from './types.js';

export const DEFAULT_ANTHROPIC_MAX_TOKENS = 4096;

export interface AnthropicAdapterOptions {
  apiKey: string;
  model: string;
  maxTokens?: number;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/** Create an adapter backed by the official Anthropic Messages SDK. */
export function createAnthropicAdapter(
  options: AnthropicAdapterOptions,
): AgentAdapter {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxTokens = options.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS;
  const client = new Anthropic({
    apiKey: options.apiKey,
    timeout: timeoutMs,
    maxRetries: 0,
  });

  return {
    id: 'claude',
    respond(input: AdapterInput): Promise<AdapterResult> {
      return executeWithPolicy(
        {
          provider: 'claude',
          timeoutMs,
          maxRetries: input.maxRetries,
          retryDelayMs: options.retryDelayMs,
        },
        async (signal) => {
          const messages = [
            ...(input.context ?? []).map((item) => ({
              role: item.role,
              content: item.content,
            })),
            { role: 'user' as const, content: input.prompt },
          ];

          const response = await client.messages.create(
            {
              model: options.model,
              max_tokens: maxTokens,
              ...(input.system ? { system: input.system } : {}),
              messages,
            },
            { signal, timeout: timeoutMs },
          );

          const text = response.content
            .flatMap((block) => (block.type === 'text' ? [block.text] : []))
            .join('');

          return {
            text,
            usage: {
              inputTokens: response.usage.input_tokens,
              outputTokens: response.usage.output_tokens,
            },
          };
        },
      );
    },
  };
}
