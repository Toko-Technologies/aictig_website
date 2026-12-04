/**
 * ESLint for the whole project: the React website and dashboard (src/), the
 * Node backend (server.cjs, server/, scripts/) and the build config files.
 * Run with `npm run lint`; CI runs it before every deploy.
 */
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';

// `const { password, ...safe } = user` drops a field on purpose.
const unusedVars = ['error', { ignoreRestSiblings: true }];

export default defineConfig([
  globalIgnores(['dist', 'dist.new', '.dist.old', 'dist-ssr', 'coverage', 'data', 'public']),

  // The browser app: TypeScript + React.
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: { globals: globals.browser },
    rules: { '@typescript-eslint/no-unused-vars': unusedVars },
  },

  // A context module exports its provider together with the hook that reads
  // it. Editing one reloads the page instead of hot-swapping it; that is fine.
  {
    files: ['src/context/**/*.tsx', 'src/admin/session.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // Tests run in Node (with jsdom) and read files from disk.
  {
    files: ['src/__tests__/**', 'src/test/**'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { 'react-refresh/only-export-components': 'off' },
  },

  // The backend and command-line scripts: CommonJS on Node.
  {
    files: ['**/*.cjs'],
    extends: [js.configs.recommended],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: { 'no-unused-vars': unusedVars },
  },

  // Build and tool config files, run by Node.
  {
    files: ['vite.config.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: { '@typescript-eslint/no-unused-vars': unusedVars },
  },
  {
    files: ['*.config.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
]);
