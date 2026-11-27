import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@vision-house/shared/types': fileURLToPath(
        new URL('../../packages/shared/src/types.ts', import.meta.url),
      ),
      '@vision-house/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
});
