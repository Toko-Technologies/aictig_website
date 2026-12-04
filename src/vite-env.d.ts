/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
  // Add more env variables as needed
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Set at build time from git (vite.config.ts): `git describe` output and the commit date. */
declare const __APP_RELEASE__: { describe: string; date: string };
