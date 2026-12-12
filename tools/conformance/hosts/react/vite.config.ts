import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: __dirname,
  resolve: { tsconfigPaths: true },
  plugins: [react()],
  build: {
    outDir: resolve(
      __dirname,
      '../../../../dist/tools/conformance/hosts/react',
    ),
    emptyOutDir: true,
  },
});
