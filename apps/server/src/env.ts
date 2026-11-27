import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_XAI_BASE_URL = 'https://api.x.ai/v1';
export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

const optionalEnvString = z
  .string()
  .optional()
  .transform((value) => {
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

function stringWithDefault(fallback: string) {
  return z
    .string()
    .optional()
    .transform((value) => {
      const trimmed = value?.trim();
      return trimmed && trimmed.length > 0 ? trimmed : fallback;
    });
}

const portSchema = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => {
    if (typeof value === 'number') {
      return value;
    }
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? Number(trimmed) : 4000;
  })
  .pipe(z.number().int().min(1).max(65535));

const confidenceThresholdSchema = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => {
    if (typeof value === 'number') {
      return value;
    }
    const trimmed = value?.trim();
    return trimmed && trimmed.length > 0 ? Number(trimmed) : 0.6;
  })
  .pipe(z.number().min(0).max(1));

const envSchema = z.object({
  NODE_ENV: stringWithDefault('development'),
  PORT: portSchema,
  HOST: stringWithDefault('127.0.0.1'),
  CORS_ORIGIN: stringWithDefault('http://localhost:3000'),
  CONFIDENCE_THRESHOLD: confidenceThresholdSchema,
  ANTHROPIC_API_KEY: optionalEnvString,
  ANTHROPIC_MODEL: optionalEnvString,
  OPENAI_API_KEY: optionalEnvString,
  OPENAI_MODEL: optionalEnvString,
  OPENAI_BASE_URL: stringWithDefault(DEFAULT_OPENAI_BASE_URL),
  GEMINI_API_KEY: optionalEnvString,
  GEMINI_MODEL: optionalEnvString,
  XAI_API_KEY: optionalEnvString,
  XAI_MODEL: optionalEnvString,
  XAI_BASE_URL: stringWithDefault(DEFAULT_XAI_BASE_URL),
  DEEPSEEK_API_KEY: optionalEnvString,
  DEEPSEEK_MODEL: optionalEnvString,
  DEEPSEEK_BASE_URL: stringWithDefault(DEFAULT_DEEPSEEK_BASE_URL),
});

export interface ProviderConfig {
  apiKey?: string;
  model?: string;
}

export interface OpenAICompatibleProviderConfig extends ProviderConfig {
  baseUrl: string;
}

export interface ServerEnv {
  nodeEnv: string;
  port: number;
  host: string;
  corsOrigin: string;
  confidenceThreshold: number;
  providers: {
    claude: ProviderConfig;
    gpt: OpenAICompatibleProviderConfig;
    gemini: ProviderConfig;
    grok: OpenAICompatibleProviderConfig;
    deepseek: OpenAICompatibleProviderConfig;
  };
}

/** Load root `.env` into `process.env` when present without failing if absent. */
export function loadRootEnv(): void {
  const currentDir = fileURLToPath(new URL('.', import.meta.url));
  const envPath = resolve(currentDir, '../../../.env');
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}

/** Parse and validate server configuration from environment variables. */
export function parseEnv(rawEnv: Record<string, string | undefined>): ServerEnv {
  const parsed = envSchema.parse(rawEnv);
  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    host: parsed.HOST,
    corsOrigin: parsed.CORS_ORIGIN,
    confidenceThreshold: parsed.CONFIDENCE_THRESHOLD,
    providers: {
      claude: {
        apiKey: parsed.ANTHROPIC_API_KEY,
        model: parsed.ANTHROPIC_MODEL,
      },
      gpt: {
        apiKey: parsed.OPENAI_API_KEY,
        model: parsed.OPENAI_MODEL,
        baseUrl: parsed.OPENAI_BASE_URL,
      },
      gemini: {
        apiKey: parsed.GEMINI_API_KEY,
        model: parsed.GEMINI_MODEL,
      },
      grok: {
        apiKey: parsed.XAI_API_KEY,
        model: parsed.XAI_MODEL,
        baseUrl: parsed.XAI_BASE_URL,
      },
      deepseek: {
        apiKey: parsed.DEEPSEEK_API_KEY,
        model: parsed.DEEPSEEK_MODEL,
        baseUrl: parsed.DEEPSEEK_BASE_URL,
      },
    },
  };
}
