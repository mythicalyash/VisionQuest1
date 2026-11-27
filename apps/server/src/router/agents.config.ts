import type { AgentId } from '@vision-house/shared';

export interface AgentProfile {
  readonly id: AgentId;
  readonly displayName: string;
  readonly provider: string;
  readonly room: string;
  readonly costTier: number;
  readonly specialties: readonly string[];
}

export const AGENTS_CONFIG: readonly AgentProfile[] = [
  {
    id: 'claude',
    displayName: 'Claude',
    provider: 'anthropic',
    room: 'writing-study',
    costTier: 5,
    specialties: ['writing', 'code', 'reasoning'],
  },
  {
    id: 'grok',
    displayName: 'Grok',
    provider: 'xai',
    room: 'newsroom',
    costTier: 4,
    specialties: ['realtime', 'news', 'social'],
  },
  {
    id: 'gemini',
    displayName: 'Gemini',
    provider: 'google',
    room: 'shared-library',
    costTier: 2,
    specialties: ['multimodal', 'documents', 'long-context'],
  },
  {
    id: 'gpt',
    displayName: 'GPT',
    provider: 'openai',
    room: 'ops-desk',
    costTier: 3,
    specialties: ['general', 'brainstorm', 'strategy'],
  },
  {
    id: 'deepseek',
    displayName: 'DeepSeek',
    provider: 'deepseek',
    room: 'workshop',
    costTier: 1,
    specialties: ['math', 'cheap-bulk'],
  },
] as const;

/** Ordered agent preference when choosing the cheapest registered adapter. */
export const CHEAPEST_AGENT_ORDER: readonly AgentId[] = [...AGENTS_CONFIG]
  .sort((a, b) => a.costTier - b.costTier)
  .map((profile) => profile.id);

export const AGENT_CONFIG_BY_ID: Readonly<Record<AgentId, AgentProfile>> = {
  claude: AGENTS_CONFIG[0]!,
  grok: AGENTS_CONFIG[1]!,
  gemini: AGENTS_CONFIG[2]!,
  gpt: AGENTS_CONFIG[3]!,
  deepseek: AGENTS_CONFIG[4]!,
};
