import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests (pure TypeScript — no database, no network).
 * Database tests live in `*.db.test.ts` and run with `vitest.db.config.ts`.
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts'],
    exclude: ['**/*.db.test.ts', 'node_modules/**'],
  },
});
