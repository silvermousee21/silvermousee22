import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// Integration tests target a *real* dev Supabase project (auth + RLS + triggers).
// They require .env.local to be populated with valid Supabase credentials and
// run in node (no jsdom). Kept out of the default `npm test` because they
// create real users and hit the network.
//
// Run with: `npm run test:integration`
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.{test,spec}.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // Each integration file runs in isolation; do not parallelize across files
    // by default to avoid hitting Supabase free-tier user creation rate limits.
    fileParallelism: false,
    env: {
      // Vitest auto-loads .env.* by default with Vite, but be explicit:
      // these names are what tests/integration/helpers/users.ts expects.
    },
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
});
