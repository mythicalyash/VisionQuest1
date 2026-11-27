import { z } from 'zod';

export const agentIdSchema = z.enum([
  'claude',
  'gpt',
  'gemini',
  'grok',
  'deepseek',
]);

export const agentStatusSchema = z.enum([
  'idle',
  'working',
  'blocked',
  'offline',
]);

export const agentTokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
});

export const agentCardSchema = z.object({
  id: agentIdSchema,
  displayName: z.string().min(1),
  provider: z.string().min(1),
  modelLabel: z.string().min(1),
  specialties: z.array(z.string()),
  status: agentStatusSchema,
  currentTaskId: z.string().min(1).optional(),
  room: z.string().min(1),
  tokenUsage: agentTokenUsageSchema,
});

export const agentCardsResponseSchema = z.array(agentCardSchema);

export const agentStatusEventSchema = z.object({
  agentId: agentIdSchema,
  status: agentStatusSchema,
  currentTaskId: z.string().min(1).optional(),
  tokenUsage: agentTokenUsageSchema,
  ts: z.number(),
});
