import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Kestrel serves the built app. Don't load local credentials or copy public files.
export default defineConfig({
  plugins: [react()],
  envDir: false,
  envPrefix: [],
  publicDir: false,
  build: { sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
