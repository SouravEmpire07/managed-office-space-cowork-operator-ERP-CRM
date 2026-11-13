import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Unit tests — no database, no network (Supabase clients are mocked in route
 * and proxy tests). Files named `*.db.test.ts` are reserved for live-database
 * tests and are excluded here.
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts', 'app/**/*.test.ts', 'components/**/*.test.ts', 'proxy.test.ts'],
    exclude: ['**/*.db.test.ts', 'node_modules/**'],
  },
});
