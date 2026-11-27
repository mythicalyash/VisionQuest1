import type { HandoffEvent } from '@vision-house/shared';
import { io as ioClient } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import { createServer } from '../src/app.js';
import { parseEnv } from '../src/env.js';
import { formatHandoffEvent } from '../src/watch.js';

describe('dev-only POST /debug/handoff route', () => {
  it('emits task:handoff over Socket.io in non-production environments', async () => {
    const { app } = createServer(parseEnv({ NODE_ENV: 'development' }));
    const address = await app.listen({ port: 0, host: '127.0.0.1' });
    const client = ioClient(address, { transports: ['websocket', 'polling'] });

    try {
      await new Promise<void>((resolve, reject) => {
        client.once('connect', () => resolve());
        client.once('connect_error', (err) => reject(err));
      });

      const received = new Promise<HandoffEvent>((resolve) => {
        client.once('task:handoff', (event) => resolve(event));
      });

      const response = await fetch(`${address}/debug/handoff`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          from: 'claude',
          to: 'gemini',
          reason: 'Verify long-context spec',
        }),
      });

      expect(response.status).toBe(200);
      const json = (await response.json()) as {
        ok: boolean;
        event: HandoffEvent;
      };
      expect(json.ok).toBe(true);
      expect(json.event.from).toBe('claude');
      expect(json.event.to).toBe('gemini');
      expect(json.event.reason).toBe('Verify long-context spec');

      const socketEvent = await received;
      expect(socketEvent).toEqual(json.event);
      expect(formatHandoffEvent(socketEvent)).toContain('task:handoff');
    } finally {
      client.disconnect();
      await app.close();
    }
  });

  it('rejects self-handoff when from equals to', async () => {
    const { app } = createServer(parseEnv({ NODE_ENV: 'test' }));
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/debug/handoff',
        payload: { from: 'claude', to: 'claude' },
      });
      expect(response.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it('disables POST /debug/handoff when NODE_ENV=production', async () => {
    const { app } = createServer(parseEnv({ NODE_ENV: 'production' }));
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/debug/handoff',
        payload: { from: 'claude', to: 'gemini' },
      });
      expect(response.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
