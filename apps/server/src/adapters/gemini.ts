import { GoogleGenAI } from '@google/genai';
import { DEFAULT_TIMEOUT_MS, executeWithPolicy } from './runner.js';
import type { AdapterInput, AdapterResult, AgentAdapter } from './types.js';

export interface GeminiAdapterOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  retryDelayMs?: number;
}

/** Create an adapter backed by the official Google GenAI SDK. */
export function createGeminiAdapter(
  options: GeminiAdapterOptions,
): AgentAdapter {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ai = new GoogleGenAI({
    apiKey: options.apiKey,
    httpOptions: { timeout: timeoutMs },
  });

  return {
    id: 'gemini',
    respond(input: AdapterInput): Promise<AdapterResult> {
      return executeWithPolicy(
        {
          provider: 'gemini',
          timeoutMs,
          maxRetries: input.maxRetries,
          retryDelayMs: options.retryDelayMs,
        },
        async (signal) => {
          const contents = [
            ...(input.context ?? []).map((item) => ({
              role: item.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: item.content }],
            })),
            { role: 'user', parts: [{ text: input.prompt }] },
          ];

          const response = await ai.models.generateContent({
            model: options.model,
            contents,
            config: {
              ...(input.system ? { systemInstruction: input.system } : {}),
              abortSignal: signal,
              httpOptions: { timeout: timeoutMs },
            },
          });

          return {
            text: response.text ?? '',
            usage: {
              inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
              outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
            },
          };
        },
      );
    },
  };
}
