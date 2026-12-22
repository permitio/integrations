import { createRequire } from 'node:module';
import type { ViteUserConfig } from 'vitest/config';

const config: ViteUserConfig = {
  // Exercise the same CommonJS workflow entry used by the installed n8n loader.
  resolve: { alias: { 'n8n-workflow': createRequire(import.meta.url).resolve('n8n-workflow') } },
  test: {
    include: ['test/**/*.test.ts'],
    maxWorkers: 2,
    coverage: {
      provider: 'v8',
      include: ['credentials/**/*.ts', 'nodes/**/*.ts'],
      reporter: ['text', 'lcov'],
      thresholds: { statements: 95, functions: 95, branches: 90, lines: 95 },
    },
  },
};

export default config;
