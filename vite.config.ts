import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { execFileSync } from 'child_process';

/**
 * Which release this build is, read from git when the site is built, so the
 * version shown in the dashboard (sign-in page and Settings → About this
 * software) moves on its own and cannot go stale. Releases are the vX.Y.Z
 * tags; `describe` adds how many commits came after the last one, and which.
 * A build without git (or without tags) still works and says so.
 */
function readRelease() {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: __dirname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return {
      describe: git('describe', '--tags', '--long', '--always', '--match', 'v[0-9]*.[0-9]*.[0-9]*'),
      date: git('log', '-1', '--format=%cs'),
    };
  } catch (err) {
    console.warn(`[release] could not read the version from git, showing it as unknown: ${(err as Error).message.split('\n')[0]}`);
    return { describe: '', date: '' };
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_RELEASE__: JSON.stringify(readRelease()),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      // Backend (server.cjs): run `npm run dev:server` in a second terminal.
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001',
      '/wp-graphql': {
        target: 'https://be.aictig.org',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/wp-graphql/, '/index.php?graphql'),
      },
      '/documents': {
        target: 'https://be.aictig.org',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/documents/, '/wp-content/uploads'),
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // One file per language (all its namespaces together), loaded on demand
        // by src/i18n/index.ts. English stays in the main bundle.
        manualChunks(id) {
          const m = id.match(/[\\/]i18n[\\/]locales[\\/]([a-z]{2})[\\/]/);
          if (m && m[1] !== 'en') return `locale-${m[1]}`;
          return undefined;
        },
      },
    },
  },
  preview: {
    allowedHosts: ['aictig.org', 'www.aictig.org'],
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/__tests__/setup.ts',
  },
});
