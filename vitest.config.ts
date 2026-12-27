import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@longroad/core': here('./packages/core/src/index.ts'),
      '@': here('./apps/server/src'),
    },
  },
  test: { include: ['{packages,apps}/*/test/**/*.test.ts'], pool: 'forks' },
});
