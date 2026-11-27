import { randomUUID } from 'node:crypto';
import type { HandoffEvent } from '@vision-house/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { agentIdSchema } from '../agents/index.js';
import type { AppSocketServer } from '../socket.js';

const debugHandoffSchema = z
  .object({
    taskId: z.string().trim().min(1).optional(),
    from: agentIdSchema.optional(),
    to: agentIdSchema.optional(),
    reason: z.string().trim().min(1).optional(),
  })
  .optional();

/** Register dev-only debug routes (skipped in production). */
export function registerDebugRoutes(
  app: FastifyInstance,
  io: AppSocketServer,
): void {
  app.post('/debug/handoff', async (request, reply) => {
    const parsed = debugHandoffSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid debug handoff payload',
        issues: parsed.error.issues,
      });
    }

    const body = parsed.data ?? {};
    const from = body.from ?? 'claude';
    const to = body.to ?? (from === 'gemini' ? 'gpt' : 'gemini');

    if (from === to) {
      return reply.status(400).send({
        error: '`from` and `to` agents must be different',
      });
    }

    const event: HandoffEvent = {
      taskId: body.taskId ?? `handoff-${randomUUID().slice(0, 8)}`,
      from,
      to,
      reason: body.reason ?? 'Simulated task handoff',
    };

    io.emit('task:handoff', event);
    return reply.status(200).send({ ok: true, event });
  });
}
