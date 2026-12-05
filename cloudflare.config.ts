import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'nexgate',
    entrypoint: 'src/worker.ts',
    compatibilityDate: '2026-11-23',
    env: {
      ASSETS: bindings.assets(),
    },
    observability: {
      enabled: true,
      logs: {
        enabled: true,
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.01,
      },
    },
    assets: {
      htmlHandling: 'none',
      notFoundHandling: 'single-page-application',
    },
  },
});
