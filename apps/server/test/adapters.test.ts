import { describe, expect, it } from 'vitest';
import {
  AdapterError,
  MockAdapter,
  createAdapterRegistry,
  describeMissingAdapter,
  normalizeAdapterError,
} from '../src/adapters/index.js';
import { parseEnv } from '../src/env.js';

describe('model adapters (mock only)', () => {
  it('returns deterministic response, usage, and measured latency', async () => {
    const adapter = new MockAdapter({ id: 'gpt', delayMs: 15 });

    const result = await adapter.respond({
      system: 'Be concise.',
      context: [
        { role: 'user', content: 'Previous question' },
        { role: 'assistant', content: 'Previous answer' },
      ],
      prompt: 'Explain strict mode.',
    });

    expect(adapter.id).toBe('gpt');
    expect(adapter.callCount).toBe(1);
    expect(result.text).toBe('[mock:gpt] Explain strict mode.');
    expect(result.usage.inputTokens).toBeGreaterThan(0);
    expect(result.usage.outputTokens).toBeGreaterThan(0);
    expect(result.latencyMs).toBeGreaterThanOrEqual(10);
  });

  it('enforces timeout and does not retry client timeouts', async () => {
    const adapter = new MockAdapter({
      id: 'gemini',
      delayMs: 200,
      timeoutMs: 25,
    });

    let caught: unknown;
    try {
      await adapter.respond({ prompt: 'timeout test' });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AdapterError);
    expect((caught as AdapterError).kind).toBe('timeout');
    expect((caught as AdapterError).provider).toBe('gemini');
    expect(adapter.callCount).toBe(1);
  });

  it('retries once on HTTP 429 and succeeds if second attempt recovers', async () => {
    const adapter = new MockAdapter({
      id: 'claude',
      failureMode: 'rate_limit_once',
    });

    const result = await adapter.respond({ prompt: 'retry 429' });

    expect(adapter.callCount).toBe(2);
    expect(result.text).toBe('[mock:claude] retry 429');
  });

  it('stops after one retry when HTTP 429 persists', async () => {
    const adapter = new MockAdapter({
      id: 'grok',
      failureMode: 'rate_limit',
    });

    let caught: unknown;
    try {
      await adapter.respond({ prompt: 'persistent 429' });
    } catch (error) {
      caught = error;
    }

    expect(adapter.callCount).toBe(2);
    expect(caught).toBeInstanceOf(AdapterError);
    expect((caught as AdapterError).kind).toBe('rate_limit');
    expect((caught as AdapterError).status).toBe(429);
  });

  it('retries once on HTTP 5xx and normalizes persistent 5xx as unknown', async () => {
    const recovering = new MockAdapter({
      id: 'deepseek',
      failureMode: 'server_error_once',
    });
    const okResult = await recovering.respond({ prompt: 'retry 5xx' });
    expect(recovering.callCount).toBe(2);
    expect(okResult.text).toBe('[mock:deepseek] retry 5xx');

    const failing = new MockAdapter({
      id: 'deepseek',
      failureMode: 'server_error',
    });
    let caught: unknown;
    try {
      await failing.respond({ prompt: 'persistent 5xx' });
    } catch (error) {
      caught = error;
    }

    expect(failing.callCount).toBe(2);
    expect(caught).toBeInstanceOf(AdapterError);
    expect((caught as AdapterError).kind).toBe('unknown');
    expect((caught as AdapterError).status).toBe(503);
  });

  it('does not retry auth or generic unknown errors', async () => {
    const authAdapter = new MockAdapter({ id: 'claude', failureMode: 'auth' });
    let authErr: unknown;
    try {
      await authAdapter.respond({ prompt: 'bad key' });
    } catch (error) {
      authErr = error;
    }
    expect(authAdapter.callCount).toBe(1);
    expect(authErr).toBeInstanceOf(AdapterError);
    expect((authErr as AdapterError).kind).toBe('auth');
    expect((authErr as AdapterError).status).toBe(401);

    const unknownAdapter = new MockAdapter({
      id: 'gpt',
      failureMode: 'unknown',
    });
    let unknownErr: unknown;
    try {
      await unknownAdapter.respond({ prompt: 'boom' });
    } catch (error) {
      unknownErr = error;
    }
    expect(unknownAdapter.callCount).toBe(1);
    expect(unknownErr).toBeInstanceOf(AdapterError);
    expect((unknownErr as AdapterError).kind).toBe('unknown');
  });

  it('normalizes SDK-shaped errors consistently', () => {
    const forbidden = normalizeAdapterError(
      Object.assign(new Error('Forbidden'), { status: 403 }),
      'gpt',
    );
    expect(forbidden).toBeInstanceOf(AdapterError);
    expect(forbidden.kind).toBe('auth');
    expect(forbidden.status).toBe(403);

    const timeout = normalizeAdapterError(
      Object.assign(new Error('Timed out'), { name: 'APIConnectionTimeoutError' }),
      'claude',
    );
    expect(timeout.kind).toBe('timeout');
  });

  it('builds registry from env, skips missing keys/models, and constructs configured providers', () => {
    const emptyRegistry = createAdapterRegistry(parseEnv({}));
    expect(emptyRegistry.list()).toHaveLength(0);
    expect(emptyRegistry.skipped).toEqual({
      claude: 'missing_api_key',
      gpt: 'missing_api_key',
      gemini: 'missing_api_key',
      grok: 'missing_api_key',
      deepseek: 'missing_api_key',
    });

    const partialEnv = parseEnv({
      ANTHROPIC_API_KEY: 'test-key-not-used',
      OPENAI_API_KEY: 'test-key-not-used',
      OPENAI_MODEL: 'test-model-a',
      XAI_API_KEY: 'test-key-not-used',
      XAI_MODEL: 'test-model-b',
      DEEPSEEK_API_KEY: 'test-key-not-used',
      DEEPSEEK_MODEL: 'test-model-c',
      GEMINI_API_KEY: 'test-key-not-used',
      GEMINI_MODEL: 'test-model-d',
    });

    const registry = createAdapterRegistry(partialEnv);
    expect(registry.has('claude')).toBe(false);
    expect(registry.skipped.claude).toBe('missing_model');
    expect(describeMissingAdapter('claude', registry.skipped.claude)).toContain(
      'ANTHROPIC_MODEL',
    );
    expect(registry.list().map((adapter) => adapter.id).sort()).toEqual([
      'deepseek',
      'gemini',
      'gpt',
      'grok',
    ]);
  });
});
