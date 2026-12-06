// Phone-size browser run of the built web copy. Run by .github/workflows/check.yml on pull requests,
// after the site is built into ../site/apron-pocket the same way the deploy builds it.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.spec\.mjs$/,
  outputDir: "./output/results",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: 1,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node serve.mjs ../site 4173",
    url: "http://127.0.0.1:4173/apron-pocket/",
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    { name: "iphone-chromium", use: { ...devices["iPhone 13"], browserName: "chromium" } },
    { name: "iphone-webkit", use: { ...devices["iPhone 13"] } },
  ],
});
