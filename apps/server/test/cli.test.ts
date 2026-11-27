import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli.js';
import { parseEnv } from '../src/env.js';

function createBufferIo(
  rawEnv: Record<string, string | undefined> = {},
  mockOptions?: Parameters<typeof runCli>[1]['mockOptions'],
) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
      env: parseEnv(rawEnv),
      mockOptions,
    },
  };
}

describe('server CLI (mock only)', () => {
  it('runs ask --agent mock without any API keys and prints text, usage, and latency', async () => {
    const { out, err, io } = createBufferIo();

    const code = await runCli(
      ['ask', '--agent', 'mock', 'Hello from test'],
      io,
    );

    expect(code).toBe(0);
    expect(err).toEqual([]);
    const output = out.join('\n');
    expect(output).toContain('Agent: mock');
    expect(output).toContain('[mock:claude] Hello from test');
    expect(output).toMatch(/Tokens: input=\d+ output=\d+ \(total=\d+\)/);
    expect(output).toMatch(/Latency: \d+ms/);
  });

  it('supports optional leading -- and --system flag', async () => {
    const { out, io } = createBufferIo();

    const code = await runCli(
      ['--', 'ask', '--agent', 'mock', '--system', 'Be brief', 'Ping'],
      io,
    );

    expect(code).toBe(0);
    expect(out.join('\n')).toContain('[mock:claude] Ping');
  });

  it('reports actionable diagnostics when a real agent is unconfigured', async () => {
    const { err, io } = createBufferIo({});

    const code = await runCli(['ask', '--agent', 'gemini', 'Hi'], io);

    expect(code).toBe(1);
    expect(err.join('\n')).toContain('GEMINI_API_KEY');
    expect(err.join('\n')).toContain('GEMINI_MODEL');
  });

  it('formats AdapterError cleanly when mock adapter fails', async () => {
    const { err, io } = createBufferIo({}, { failureMode: 'auth' });

    const code = await runCli(['ask', '--agent', 'mock', 'Hi'], io);

    expect(code).toBe(1);
    expect(err.join('\n')).toContain('[adapter:auth]');
  });
});
