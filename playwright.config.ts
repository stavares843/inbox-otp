import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.SITE_PORT || 4320);

export default defineConfig({
  testDir: 'test',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  globalSetup: './test/e2e/global-setup.ts',
  projects: [
    { name: 'unit', testDir: 'test/unit' },
    {
      name: 'e2e',
      testDir: 'test/e2e',
      use: { ...devices['Desktop Chrome'], baseURL: `http://127.0.0.1:${PORT}` },
    },
  ],
  webServer: {
    command: 'node test/site/server.js',
    url: `http://127.0.0.1:${PORT}/health`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
  },
});
