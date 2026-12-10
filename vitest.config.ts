import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@catan/shared': path.resolve(__dirname, 'shared/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['shared/tests/**/*.test.ts', 'server/tests/**/*.test.ts'],
    testTimeout: 30000,
  },
});
