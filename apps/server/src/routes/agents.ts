import type { FastifyInstance } from 'fastify';
import { agentIdSchema, type AgentStatusService } from '../agents/index.js';

/** Register Agent Card inspection endpoints on Fastify. */
export function registerAgentRoutes(
  app: FastifyInstance,
  agentService: AgentStatusService,
): void {
  app.get('/agents', async (_request, reply) => {
    const cards = agentService.getAgents();
    return reply.status(200).send(cards);
  });

  app.get<{ Params: { id: string } }>(
    '/agents/:id',
    async (request, reply) => {
      const parsedId = agentIdSchema.safeParse(request.params.id);
      if (!parsedId.success) {
        return reply.status(404).send({
          error: 'Agent not found',
          agentId: request.params.id,
        });
      }

      const card = agentService.getAgent(parsedId.data);
      return reply.status(200).send(card);
    },
  );
}
