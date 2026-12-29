import { defineConfig, devices } from '@playwright/test';

// Nightly journeys (tests/journeys): npm run test:journeys
// Adjust `command` and `url` to how this app starts.
const PORT = 3000;

export default defineConfig({
  testDir: './tests/journeys',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{testName}/{arg}{ext}',
  // A missing baseline fails in CI instead of being silently written.
  updateSnapshots: process.env.CI ? 'none' : 'missing',
  workers: 1,
  retries: process.env.CI ? 1 : 0, // pass-on-retry = flaky, not an issue
  reporter: [['list'], ['json', { outputFile: 'journeys-report/report.json' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
