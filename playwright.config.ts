import fs = require('node:fs');
import path = require('node:path');
import { defineConfig, devices, type Project } from '@playwright/test';

const PORT = Number(process.env.PROBE_PORT || 4318);
process.env.PLAYWRIGHT_FAKE_MEDIA_CACHE ??= path.join(__dirname, '.cache', 'media');

// Firefox runs when it is installed (CI installs it); locally it is optional.
function hasFirefox(): boolean {
  try {
    return fs.existsSync(require('playwright-core').firefox.executablePath());
  } catch {
    return false;
  }
}

const projects: Project[] = [
  { name: 'chromium', testIgnore: ['**/firefox.spec.*'], use: { ...devices['Desktop Chrome'] } },
];
if (hasFirefox()) {
  projects.push({ name: 'firefox', testMatch: ['**/firefox.spec.ts'], use: { ...devices['Desktop Firefox'] } });
}

export default defineConfig({
  testDir: 'test',
  testMatch: '**/*.spec.ts',
  globalSetup: './test/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: 'node test/site/server.js',
    url: `http://127.0.0.1:${PORT}/`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
  },
  projects,
});
