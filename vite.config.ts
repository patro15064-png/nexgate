import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ mode }) => ({
  plugins: [react(), cloudflare()],
  build: {
    sourcemap: false,
    rolldownOptions:
      mode === 'production'
        ? {
            output: {
              minify: {
                compress: {
                  dropConsole: true,
                  dropDebugger: true,
                },
              },
            },
          }
        : undefined,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
}));