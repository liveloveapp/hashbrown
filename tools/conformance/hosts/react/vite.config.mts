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
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react',
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            { name: 'hashbrown', test: /[\\/]packages[\\/](core|react)[\\/]/ },
          ],
        },
      },
    },
  },
});
