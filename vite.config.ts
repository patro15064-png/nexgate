import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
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
