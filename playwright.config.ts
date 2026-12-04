import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'test/acceptance',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: [['list'], ['junit', { outputFile: 'reports/e2e-junit.xml' }]],
  use: { trace: 'off' },
  // The gate must hold in all three engines. Run one with --project=firefox.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})
