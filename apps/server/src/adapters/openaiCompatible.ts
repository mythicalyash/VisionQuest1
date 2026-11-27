import type { AgentId } from '@vision-house/shared';
import OpenAI from 'openai';
import { DEFAULT_TIMEOUT_MS, executeWithPolicy } from './runner.js';
import type { AdapterInput, AdapterResult, AgentAdapter } from './types.js';

export interface OpenAICompatibleOptions {
  id: AgentId;
  apiKey: string;
  model: string;
  baseURL: string;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/** Create an adapter for OpenAI or any OpenAI-compatible Chat Completions endpoint. */
export function createOpenAICompatibleAdapter(
  options: OpenAICompatibleOptions,
): AgentAdapter {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const client = new OpenAI({
    apiKey: options.apiKey,
    baseURL: options.baseURL,
    timeout: timeoutMs,
    maxRetries: 0,
  });

  return {
    id: options.id,
    respond(input: AdapterInput): Promise<AdapterResult> {
      return executeWithPolicy(
        {
          provider: options.id,
          timeoutMs,
          maxRetries: input.maxRetries,
          retryDelayMs: options.retryDelayMs,
        },
        async (signal) => {
          const messages: Array<{
            role: 'system' | 'user' | 'assistant';
            content: string;
          }> = [];

          if (input.system) {
            messages.push({ role: 'system', content: input.system });
          }
          for (const item of input.context ?? []) {
            messages.push({ role: item.role, content: item.content });
          }
          messages.push({ role: 'user', content: input.prompt });

          const response = await client.chat.completions.create(
            {
              model: options.model,
              messages,
            },
            { signal, timeout: timeoutMs },
          );

          return {
            text: response.choices[0]?.message?.content ?? '',
            usage: {
              inputTokens: response.usage?.prompt_tokens ?? 0,
              outputTokens: response.usage?.completion_tokens ?? 0,
            },
          };
        },
      );
    },
  };
}
