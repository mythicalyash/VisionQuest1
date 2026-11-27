import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { TaskManager } from '../tasks/index.js';

const submitTaskBodySchema = z.object({
  prompt: z.string().trim().min(1, 'Prompt must not be empty'),
});

/** Register task submission and status lookup HTTP routes on Fastify. */
export function registerTaskRoutes(
  app: FastifyInstance,
  taskManager: TaskManager,
): void {
  app.post('/tasks', async (request, reply) => {
    const parsed = submitTaskBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid request body',
        issues: parsed.error.issues,
      });
    }

    const taskId = await taskManager.submitTask(parsed.data.prompt);
    const record = taskManager.getTask(taskId);
    return reply.status(202).send({
      taskId,
      status: record?.status ?? 'queued',
    });
  });

  app.get<{ Params: { id: string } }>(
    '/tasks/:id',
    async (request, reply) => {
      const record = taskManager.getTask(request.params.id);
      if (!record) {
        return reply.status(404).send({
          error: 'Task not found',
          taskId: request.params.id,
        });
      }

      return reply.status(200).send(record);
    },
  );
}
