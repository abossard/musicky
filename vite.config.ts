/// <reference types="vitest/config" />
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import react from '@vitejs/plugin-react';
import { join } from 'node:path';
import { defineConfig } from 'vite';

const words = (path: string) => join(import.meta.dirname, 'app/words', path);

export default defineConfig({
  root: 'app/web',
  plugins: [
    react(),
    paraglideVitePlugin({ project: words('project.inlang'), outdir: words('compiled'), emitTsDeclarations: true, strategy: ['localStorage', 'preferredLanguage', 'baseLocale'] }),
  ],
  build: { outDir: '../../dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 1000 },
  test: { root: '.', include: ['app/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 120_000 },
});
