import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the built page works from any folder on a static host.
  base: './',
  build: {
    target: 'es2022',
    // Three.js alone is larger than Vite's default 500 kB warning limit.
    chunkSizeWarningLimit: 1500,
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
  },
});
