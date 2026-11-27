import type { AgentId } from '@vision-house/shared';

export interface SamplePromptCase {
  readonly prompt: string;
  readonly expectedAgent: AgentId;
}

export const SAMPLE_PROMPTS: readonly SamplePromptCase[] = [
  {
    prompt:
      'Refactor this TypeScript function to avoid nested callbacks and add unit tests',
    expectedAgent: 'claude',
  },
  {
    prompt:
      'Draft a concise technical blog post explaining event-driven architecture',
    expectedAgent: 'claude',
  },
  {
    prompt:
      'Debug why this SQL query deadlocks under concurrent transactions',
    expectedAgent: 'claude',
  },
  {
    prompt:
      'Compare microservices vs modular monolith trade-offs for a small team',
    expectedAgent: 'claude',
  },
  {
    prompt:
      'What breaking news is trending on X about AI regulation right now?',
    expectedAgent: 'grok',
  },
  {
    prompt:
      "Write a viral thread summarizing today's live product launch announcements",
    expectedAgent: 'grok',
  },
  {
    prompt: 'Check the latest stock market headlines from this morning',
    expectedAgent: 'grok',
  },
  {
    prompt:
      'Draft three punchy social media replies to trending developer memes',
    expectedAgent: 'grok',
  },
  {
    prompt:
      'Analyze this UI screenshot and list accessibility contrast issues',
    expectedAgent: 'gemini',
  },
  {
    prompt:
      'Summarize the attached 120-page PDF vendor contract and extract renewal dates',
    expectedAgent: 'gemini',
  },
  {
    prompt:
      'Transcribe this 45-minute meeting video and highlight action items',
    expectedAgent: 'gemini',
  },
  {
    prompt:
      'Parse these invoice PDFs and extract line items into a structured table',
    expectedAgent: 'gemini',
  },
  {
    prompt:
      'Review the entire codebase context across 80 files for inconsistent error handling',
    expectedAgent: 'gemini',
  },
  {
    prompt:
      'Brainstorm 10 catchy product names and taglines for a 3D developer workspace',
    expectedAgent: 'gpt',
  },
  {
    prompt:
      'Outline a Q3 go-to-market strategy and pricing tiers for a B2B SaaS launch',
    expectedAgent: 'gpt',
  },
  {
    prompt:
      'Explain how photosynthesis converts sunlight into chemical energy',
    expectedAgent: 'gpt',
  },
  {
    prompt:
      'Suggest three creative angles to pitch our developer tool to engineering leaders',
    expectedAgent: 'gpt',
  },
  {
    prompt:
      'Solve the integral of x^2 * e^x dx and prove convergence step by step',
    expectedAgent: 'deepseek',
  },
  {
    prompt:
      'Find eigenvalues and eigenvectors of a 3x3 symmetric matrix with full proof',
    expectedAgent: 'deepseek',
  },
  {
    prompt:
      'Classify 10,000 customer support tickets in bulk at lowest token cost',
    expectedAgent: 'deepseek',
  },
] as const;
