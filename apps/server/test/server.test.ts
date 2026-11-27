import type { AgentCard, TaskEvent } from '@vision-house/shared';
import { describe, expect, it } from 'vitest';
import { createServer } from '../src/app.js';
import { parseEnv } from '../src/env.js';

describe('server scaffold', () => {
  it('parses environment variables with safe runtime defaults and no hardcoded models', () => {
    const env = parseEnv({
      PORT: '',
      ANTHROPIC_API_KEY: '',
      ANTHROPIC_MODEL: '',
    });

    expect(env.port).toBe(4000);
    expect(env.host).toBe('127.0.0.1');
    expect(env.corsOrigin).toBe('http://localhost:3000');
    expect(env.providers.claude.apiKey).toBeUndefined();
    expect(env.providers.claude.model).toBeUndefined();
  });

  it('rejects invalid port values', () => {
    expect(() => parseEnv({ PORT: 'not-a-number' })).toThrow();
    expect(() => parseEnv({ PORT: '70000' })).toThrow();
  });

  it('responds with 200 OK on GET /health without external calls', async () => {
    const env = parseEnv({});
    const { app } = createServer(env);

    try {
      const response = await app.inject({
        method: 'GET',
        url: '/health',
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        ok: true,
        service: 'vision-house-server',
      });
    } finally {
      await app.close();
    }
  });

  it('supports shared AgentCard and TaskEvent types', () => {
    const card: AgentCard = {
      id: 'claude',
      displayName: 'Claude',
      provider: 'anthropic',
      modelLabel: 'mock-label',
      specialties: ['architecture'],
      status: 'idle',
      room: 'studio',
      tokenUsage: { inputTokens: 0, outputTokens: 0 },
    };

    const event: TaskEvent = {
      taskId: 'task-1',
      agentId: card.id,
      status: 'queued',
      ts: 1_700_000_000_000,
    };

    expect(card.id).toBe('claude');
    expect(event.status).toBe('queued');
  });
});
