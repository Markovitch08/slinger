import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

function shortSha(): string {
  const ci = process.env.VITE_BUILD_SHA ?? process.env.GITHUB_SHA;
  if (ci) return ci.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

function buildTime(): string {
  return process.env.VITE_BUILD_TIME ?? new Date().toISOString().slice(0, 16).replace('T', ' ') + 'Z';
}

export default defineConfig({
  // GitHub Pages project site: https://<owner>.github.io/slinger/
  base: '/slinger/',
  define: {
    'import.meta.env.VITE_BUILD_SHA': JSON.stringify(shortSha()),
    'import.meta.env.VITE_BUILD_TIME': JSON.stringify(buildTime()),
  },
  build: {
    target: 'es2022',
    // three.js alone is larger than the default 500 kB warning threshold.
    chunkSizeWarningLimit: 900,
  },
});
