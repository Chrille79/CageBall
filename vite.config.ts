import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * The version shown next to the settings button, so it is easy to tell which build is loaded.
 * GitHub's publish run sets GITHUB_RUN_NUMBER and GITHUB_SHA. Anywhere else the game says it is local.
 */
function versionText(command: 'build' | 'serve', mode: string): string {
  if (command === 'serve') {
    return 'Lokal version';
  }

  const builtAt = new Date().toLocaleString('sv-SE', {
    timeZone: 'Europe/Stockholm',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const github = loadEnv(mode, '.', 'GITHUB_');
  const run = github.GITHUB_RUN_NUMBER;
  const commit = github.GITHUB_SHA?.slice(0, 7);
  return run && commit
    ? `Version ${run} · ${commit} · ${builtAt}`
    : `Lokalt bygge · ${builtAt}`;
}

export default defineConfig(({ command, mode }) => ({
  // Relative asset paths, so the built page works from any folder on a static host.
  base: './',
  define: {
    __GAME_VERSION__: JSON.stringify(versionText(command, mode)),
  },
  build: {
    target: 'es2022',
    // Three.js and the Rapier physics engine together are far above Vite's default 500 kB limit.
    chunkSizeWarningLimit: 6000,
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
  },
}));
