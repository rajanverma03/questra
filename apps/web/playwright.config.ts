import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:5173",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      command: "bash -c 'set -a && source ../../.env.e2e && set +a && pnpm --filter @questra/api dev'",
      url: "http://localhost:4000/api/v1/health",
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command: "pnpm --filter @questra/web dev",
      url: "http://localhost:5173",
      reuseExistingServer: true,
      timeout: 30000,
    },
  ],
});
