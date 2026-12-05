import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

import { cloudflare } from "@cloudflare/vite-plugin";

const disableCloudflareRumInDev: Plugin = {
  name: 'nexgate-disable-cloudflare-rum-in-dev',
  apply: 'serve',
  transformIndexHtml(html) {
    return html.replace(
      /<script\s+defer\s+src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js"[\s\S]*?<\/script>/,
      '',
    );
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), cloudflare(), disableCloudflareRumInDev],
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