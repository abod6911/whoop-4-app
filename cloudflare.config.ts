import { defineConfig } from "cf/config";

export default defineConfig({
  accountId: "909950f14b44a63c3b182989a55e8a89",
  worker: {
    name: "whoop-pro",
    compatibilityDate: "2026-12-14",
    assets: {
      notFoundHandling: "single-page-application",
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
