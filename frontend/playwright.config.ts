import { defineConfig, devices } from "@playwright/test"

const PORT = Number(process.env.E2E_PORT || 3000)
const BASE_URL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html"]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    ignoreHTTPSErrors: true,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // the stack in docker-compose.ci.yaml, including its fake GitHub
          args: [
            "--host-resolver-rules=" +
              "MAP github.com:443 127.0.0.1:8443," +
              "MAP local.factorio.tech 127.0.0.1," +
              "MAP *.local.factorio.tech 127.0.0.1",
          ],
        },
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: BASE_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          NODE_TLS_REJECT_UNAUTHORIZED: "0",
        },
      },
})
