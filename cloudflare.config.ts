import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'nexgate',
    compatibilityDate: '2026-12-01',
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
      notFoundHandling: 'single-page-application',
    },
  },
});
