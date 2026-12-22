import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// Rechen-Tests ohne Browser: npm test. Die Oberfläche prüft scripts/rauchtest.mjs (npm run rauchtest).
export default defineConfig({
  plugins: [svelte()],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
