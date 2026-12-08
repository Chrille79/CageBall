import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the built page works from any folder on a static host.
  base: './',
  build: {
    target: 'es2022',
    // Three.js and the Rapier physics engine together are far above Vite's default 500 kB limit.
    chunkSizeWarningLimit: 6000,
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
  },
});
