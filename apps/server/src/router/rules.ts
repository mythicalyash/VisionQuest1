export interface SpecialtyRule {
  readonly pattern: RegExp;
  readonly weight: number;
  readonly label: string;
}

export const SPECIALTY_RULES: Readonly<Record<string, readonly SpecialtyRule[]>> = {
  writing: [
    {
      pattern:
        /\b(blog post|essay|article|cover letter|copywriting|storytelling|newsletter|prose|editorial)\b/i,
      weight: 3,
      label: 'long-form writing',
    },
    {
      pattern:
        /\b(draft|rewrite|proofread|edit|tone|concise|narrative|write an email|write a letter)\b/i,
      weight: 2,
      label: 'writing/editing',
    },
    {
      pattern:
        /\b(?:writes?|drafts?) (?:the |an? )?(?:answer|response|explanation|summary|report|post)\b/i,
      weight: 3,
      label: 'final answer writing',
    },
  ],
  code: [
    {
      pattern:
        /\b(typescript|javascript|python|rust|golang|sql|react|fastify|vitest|unit tests?|refactor|debug|stack trace|regex|deadlock|callbacks?|sql query)\b/i,
      weight: 3,
      label: 'software engineering',
    },
    {
      pattern: /\b(function|bug|compile|api|endpoint|schema|algorithm|git|code)\b/i,
      weight: 2,
      label: 'code',
    },
  ],
  reasoning: [
    {
      pattern:
        /\b(trade-?offs?|pros and cons|root cause|compare architectures?|logic puzzle|step-by-step deduction|critique|design review|architecture)\b/i,
      weight: 3,
      label: 'deep reasoning',
    },
    {
      pattern: /\b(why does|evaluate|reason through|compare|tradeoff)\b/i,
      weight: 1,
      label: 'analysis',
    },
  ],
  realtime: [
    {
      pattern:
        /\b(right now|breaking|live updates?|trending|this morning|today'?s|real-?time|live)\b/i,
      weight: 3,
      label: 'realtime context',
    },
    {
      pattern: /\b(latest|current|today|recent|happening now)\b/i,
      weight: 2,
      label: 'timely query',
    },
  ],
  news: [
    {
      pattern:
        /\b(news|headlines?|announcements?|press release|current events?|regulation|market news)\b/i,
      weight: 3,
      label: 'news coverage',
    },
  ],
  social: [
    {
      pattern:
        /\b(tweet|x post|on x\b|viral|thread|memes?|tiktok|instagram|reddit|social media|hashtags?|replies to)\b/i,
      weight: 3,
      label: 'social media',
    },
  ],
  multimodal: [
    {
      pattern:
        /\b(screenshot|image|photo|diagram|chart|video|audio|transcribe|vision|frame-by-frame|ui screenshot)\b/i,
      weight: 3,
      label: 'multimodal input',
    },
  ],
  documents: [
    {
      pattern:
        /\b(pdfs?|spreadsheet|csv|contract|invoice|slide deck|parse these|vendor contract|extract line items)\b/i,
      weight: 3,
      label: 'document parsing',
    },
    {
      pattern: /\b(extract|table|document|report)\b/i,
      weight: 1,
      label: 'structured extraction',
    },
  ],
  'long-context': [
    {
      pattern:
        /\b(entire codebase|whole repository|across \d+ files|\d+-page|100k tokens|long transcript|full book|large log file|long-context|\d+-minute)\b/i,
      weight: 4,
      label: 'long-context window',
    },
  ],
  brainstorm: [
    {
      pattern:
        /\b(brainstorm|product names?|taglines?|creative angles?|pitch concepts?|catchy names?|10 ideas|slogans?)\b/i,
      weight: 3,
      label: 'brainstorming',
    },
    {
      pattern: /\b(ideas?|creative|concepts?|alternatives)\b/i,
      weight: 2,
      label: 'ideation',
    },
  ],
  strategy: [
    {
      pattern:
        /\b(go-to-market|gtm|pricing tiers?|pricing strategy|business plan|roadmap|okrs|positioning|launch plan|competitive strategy|saas launch|pitch our)\b/i,
      weight: 3,
      label: 'business strategy',
    },
    {
      pattern: /\b(strategy|strategic|q[1-4])\b/i,
      weight: 2,
      label: 'strategy',
    },
  ],
  general: [],
  math: [
    {
      pattern:
        /\b(integral|derivative|calculus|eigenvalues?|eigenvectors?|linear algebra|matrix|probability|combinatorics|theorem|solve the|equation|differential|convergence)\b/i,
      weight: 3,
      label: 'mathematics',
    },
    {
      pattern: /\b(math|proof|geometry|dx|3x3|polynomial)\b/i,
      weight: 2,
      label: 'formal math',
    },
  ],
  'cheap-bulk': [
    {
      pattern:
        /\b(bulk|batch|cheap|lowest token cost|low-cost|high-volume|dataset labeling|classify \d[\d,]*|sweep across thousands)\b/i,
      weight: 4,
      label: 'high-volume/low-cost',
    },
  ],
};
