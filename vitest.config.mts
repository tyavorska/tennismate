import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@/': fileURLToPath(new URL('./src/', import.meta.url)),
      // `server-only` throws outside a React Server environment; tests run server code directly.
      'server-only': fileURLToPath(new URL('./src/shared/testing/empty.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    // Other Claude Code sessions keep full copies of the repo here, with their own tests.
    exclude: [...configDefaults.exclude, '.claude/worktrees/**'],
    setupFiles: ['./src/shared/testing/setup.ts'],
    env: { DATABASE_PATH: ':memory:', TZ: 'UTC' },
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
});
