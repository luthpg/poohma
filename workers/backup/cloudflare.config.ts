import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "poohma-backup",
    compatibilityDate: "2026-08-27",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "src/index.ts",
    workersDev: false,
    previewUrls: false,
    observability: {
      logs: {
        enabled: true,
        invocationLogs: true,
      },
    },
    triggers: [
      triggers.scheduled({
        schedule: "0 18 * * *",
      }),
    ],
    env: {
      BACKUP_BUCKET: bindings.r2({
        name: "poohma-backups",
      }),
    },
  },
});
