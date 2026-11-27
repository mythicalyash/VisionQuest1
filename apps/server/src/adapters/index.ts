import type { AgentId } from '@vision-house/shared';
import type { ServerEnv } from '../env.js';
import { createAnthropicAdapter } from './anthropic.js';
import { createGeminiAdapter } from './gemini.js';
import { createOpenAICompatibleAdapter } from './openaiCompatible.js';
import type { AgentAdapter } from './types.js';

export type SkippedReason = 'missing_api_key' | 'missing_model';

export interface AdapterRegistry {
  get(id: AgentId): AgentAdapter | undefined;
  list(): AgentAdapter[];
  has(id: AgentId): boolean;
  skipped: Partial<Record<AgentId, SkippedReason>>;
}

const PROVIDER_ENV_HINTS: Record<
  AgentId,
  { keyVar: string; modelVar: string }
> = {
  claude: { keyVar: 'ANTHROPIC_API_KEY', modelVar: 'ANTHROPIC_MODEL' },
  gpt: { keyVar: 'OPENAI_API_KEY', modelVar: 'OPENAI_MODEL' },
  gemini: { keyVar: 'GEMINI_API_KEY', modelVar: 'GEMINI_MODEL' },
  grok: { keyVar: 'XAI_API_KEY', modelVar: 'XAI_MODEL' },
  deepseek: { keyVar: 'DEEPSEEK_API_KEY', modelVar: 'DEEPSEEK_MODEL' },
};

/** Build an adapter registry from environment config, skipping providers without a key. */
export function createAdapterRegistry(env: ServerEnv): AdapterRegistry {
  const adapters = new Map<AgentId, AgentAdapter>();
  const skipped: Partial<Record<AgentId, SkippedReason>> = {};

  function tryRegister(
    id: AgentId,
    config: { apiKey?: string; model?: string },
    build: (apiKey: string, model: string) => AgentAdapter,
  ): void {
    if (!config.apiKey) {
      skipped[id] = 'missing_api_key';
      return;
    }
    if (!config.model) {
      skipped[id] = 'missing_model';
      return;
    }
    adapters.set(id, build(config.apiKey, config.model));
  }

  tryRegister('claude', env.providers.claude, (apiKey, model) =>
    createAnthropicAdapter({ apiKey, model }),
  );
  tryRegister('gemini', env.providers.gemini, (apiKey, model) =>
    createGeminiAdapter({ apiKey, model }),
  );

  for (const id of ['gpt', 'grok', 'deepseek'] as const) {
    const providerConfig = env.providers[id];
    tryRegister(id, providerConfig, (apiKey, model) =>
      createOpenAICompatibleAdapter({
        id,
        apiKey,
        model,
        baseURL: providerConfig.baseUrl,
      }),
    );
  }

  return {
    get: (id) => adapters.get(id),
    list: () => Array.from(adapters.values()),
    has: (id) => adapters.has(id),
    skipped,
  };
}

/** Describe why a configured agent id is unavailable in the registry. */
export function describeMissingAdapter(
  id: AgentId,
  reason: SkippedReason | undefined,
): string {
  const hints = PROVIDER_ENV_HINTS[id];
  if (reason === 'missing_model') {
    return `Agent "${id}" is not configured: ${hints.modelVar} is missing in env.`;
  }
  return `Agent "${id}" is not configured: set ${hints.keyVar} and ${hints.modelVar} in .env.`;
}

export { createAnthropicAdapter } from './anthropic.js';
export {
  applyRetryConfidencePenalty,
  DEFAULT_CONFIDENCE_THRESHOLD,
  evaluateOutputConfidence,
  VERY_SHORT_OUTPUT_CHARS,
  type ConfidenceAssessment,
  type ConfidenceInput,
} from './confidence.js';
export { createGeminiAdapter } from './gemini.js';
export { createMockAdapter, MockAdapter } from './mock.js';
export type { MockAdapterOptions, MockFailureMode } from './mock.js';
export { createOpenAICompatibleAdapter } from './openaiCompatible.js';
export {
  DEFAULT_RETRY_DELAY_MS,
  DEFAULT_TIMEOUT_MS,
  executeWithPolicy,
  extractErrorStatus,
  normalizeAdapterError,
} from './runner.js';
export { AdapterError } from './types.js';
export type {
  AdapterErrorKind,
  AdapterErrorOptions,
  AdapterInput,
  AdapterResult,
  AgentAdapter,
  ConversationMessage,
} from './types.js';
