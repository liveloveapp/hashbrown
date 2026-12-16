import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  resolve: { tsconfigPaths: true },
  plugins: [react()],
  build: {
    outDir: resolve(
      import.meta.dirname,
      '../../../../dist/tools/conformance/hosts/react',
    ),
    emptyOutDir: true,
    // Cache third-party modules independently of the fixture and SDK sources.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [{ name: 'vendor', test: /[\\/]node_modules[\\/]/ }],
        },
      },
    },
  },
});
