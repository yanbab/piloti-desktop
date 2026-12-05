import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "../tests/e2e",
  testMatch: /.*\.e2e\.ts/,
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: "http://127.0.0.1:4173",
    channel: process.platform === "darwin" ? "chrome" : undefined,
    viewport: { width: 1280, height: 800 },
    trace: "on-first-retry",
  },
  webServer: {
    command: "npm run dev -- --port 4173 --host 127.0.0.1",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});

