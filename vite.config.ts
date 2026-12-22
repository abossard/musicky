/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'app/web',
  plugins: [react()],
  build: { outDir: '../../dist', emptyOutDir: true, target: 'es2023' },
  test: { root: '.', include: ['app/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 120_000 },
});
