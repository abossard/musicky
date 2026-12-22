import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  root: 'app/web',
  plugins: [react()],
  build: { outDir: '../../dist', emptyOutDir: true, target: 'es2023' },
  test: { root: '.', include: ['app/**/*.test.ts'], testTimeout: 20_000 },
});
