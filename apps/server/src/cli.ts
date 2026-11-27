import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { AgentId } from '@vision-house/shared';
import {
  AdapterError,
  createAdapterRegistry,
  createMockAdapter,
  describeMissingAdapter,
  type AgentAdapter,
  type MockAdapterOptions,
} from './adapters/index.js';
import { loadRootEnv, parseEnv, type ServerEnv } from './env.js';

const VALID_AGENT_IDS = new Set<string>([
  'mock',
  'claude',
  'gpt',
  'gemini',
  'grok',
  'deepseek',
]);

export interface CliIo {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
  env?: ServerEnv;
  mockOptions?: MockAdapterOptions;
}

const USAGE =
  'Usage: pnpm --filter server cli ask --agent <mock|claude|gpt|gemini|grok|deepseek> [--system <text>] "<prompt>"';

function resolveAdapter(
  agentArg: string,
  env: ServerEnv,
  mockOptions?: MockAdapterOptions,
): { adapter?: AgentAdapter; label: string; error?: string } {
  if (!VALID_AGENT_IDS.has(agentArg)) {
    return {
      label: agentArg,
      error: `Unknown agent "${agentArg}". Expected one of: mock, claude, gpt, gemini, grok, deepseek.`,
    };
  }

  if (agentArg === 'mock') {
    return {
      label: 'mock',
      adapter: createMockAdapter(mockOptions),
    };
  }

  const agentId = agentArg as AgentId;
  const registry = createAdapterRegistry(env);
  const adapter = registry.get(agentId);
  if (!adapter) {
    return {
      label: agentId,
      error: describeMissingAdapter(agentId, registry.skipped[agentId]),
    };
  }

  return { label: agentId, adapter };
}

/** Execute the Vision House server CLI and return the exit code. */
export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const normalizedArgs = argv[0] === '--' ? argv.slice(1) : argv;

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: normalizedArgs,
      allowPositionals: true,
      options: {
        agent: { type: 'string', short: 'a' },
        system: { type: 'string', short: 's' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    io.stderr(
      error instanceof Error ? error.message : 'Invalid CLI arguments.',
    );
    io.stderr(USAGE);
    return 1;
  }

  if (parsed.values.help) {
    io.stdout(USAGE);
    return 0;
  }

  const [command, ...rest] = parsed.positionals;
  if (command !== 'ask') {
    io.stderr(
      command
        ? `Unknown command "${command}". Only "ask" is supported.`
        : 'Missing command.',
    );
    io.stderr(USAGE);
    return 1;
  }

  const agentArg = parsed.values.agent;
  if (typeof agentArg !== 'string' || agentArg.trim().length === 0) {
    io.stderr('Missing required flag --agent <id>.');
    io.stderr(USAGE);
    return 1;
  }

  const prompt = rest.join(' ').trim();
  if (prompt.length === 0) {
    io.stderr('Missing prompt text.');
    io.stderr(USAGE);
    return 1;
  }

  const serverEnv = io.env ?? parseEnv(process.env);
  const resolved = resolveAdapter(
    agentArg.trim(),
    serverEnv,
    io.mockOptions,
  );
  if (!resolved.adapter) {
    io.stderr(resolved.error ?? 'Failed to resolve agent adapter.');
    return 1;
  }

  try {
    const systemPrompt =
      typeof parsed.values.system === 'string' &&
      parsed.values.system.trim().length > 0
        ? parsed.values.system
        : undefined;

    const result = await resolved.adapter.respond({
      prompt,
      ...(systemPrompt ? { system: systemPrompt } : {}),
    });

    io.stdout(`Agent: ${resolved.label}`);
    io.stdout(`Text:\n${result.text}`);
    io.stdout(
      `Tokens: input=${result.usage.inputTokens} output=${result.usage.outputTokens} (total=${result.usage.inputTokens + result.usage.outputTokens})`,
    );
    io.stdout(`Latency: ${result.latencyMs}ms`);
    return 0;
  } catch (error) {
    if (error instanceof AdapterError) {
      io.stderr(`[adapter:${error.kind}] ${error.message}`);
    } else {
      io.stderr(error instanceof Error ? error.message : String(error));
    }
    return 1;
  }
}

const isEntrypoint =
  !process.env.VITEST &&
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  loadRootEnv();
  void runCli(process.argv.slice(2), {
    stdout: (line) => console.log(line),
    stderr: (line) => console.error(line),
  }).then((exitCode) => {
    process.exitCode = exitCode;
  });
}
