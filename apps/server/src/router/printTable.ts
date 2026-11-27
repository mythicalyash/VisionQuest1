import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { route } from './router.js';
import { SAMPLE_PROMPTS, type SamplePromptCase } from './samplePrompts.js';

function padCell(value: string, width: number): string {
  return value.length >= width ? value : value.padEnd(width, ' ');
}

/** Format a table of `prompt | chosen agent | reason | confidence` rows. */
export function formatRouteTable(
  samples: readonly SamplePromptCase[] = SAMPLE_PROMPTS,
): string {
  const rows = samples.map((sample) => {
    const decision = route(sample.prompt);
    return {
      prompt: sample.prompt,
      agent: decision.agentId,
      reason: decision.reason,
      confidence: decision.confidence.toFixed(2),
    };
  });

  const promptWidth = Math.max(
    'prompt'.length,
    ...rows.map((row) => row.prompt.length),
  );
  const agentWidth = Math.max(
    'chosen agent'.length,
    ...rows.map((row) => row.agent.length),
  );
  const reasonWidth = Math.max(
    'reason'.length,
    ...rows.map((row) => row.reason.length),
  );
  const confWidth = 'confidence'.length;

  const formatRow = (
    prompt: string,
    agent: string,
    reason: string,
    confidence: string,
  ): string =>
    `${padCell(prompt, promptWidth)} | ${padCell(agent, agentWidth)} | ${padCell(reason, reasonWidth)} | ${padCell(confidence, confWidth)}`;

  const header = formatRow('prompt', 'chosen agent', 'reason', 'confidence');
  const separator = `${'-'.repeat(promptWidth)}-+-${'-'.repeat(agentWidth)}-+-${'-'.repeat(reasonWidth)}-+-${'-'.repeat(confWidth)}`;
  const body = rows.map((row) =>
    formatRow(row.prompt, row.agent, row.reason, row.confidence),
  );

  return [header, separator, ...body].join('\n');
}

const isEntrypoint =
  !process.env.VITEST &&
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  console.log(formatRouteTable());
}
