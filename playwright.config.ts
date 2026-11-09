import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Nel cloud si usa /usr/bin/chromium; su un altro computer CHROMIUM_PATH oppure il Chromium
// installato da Playwright (npx playwright install chromium).
const chromium =
  process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    headless: true,
    launchOptions: {
      executablePath: chromium,
      args: ['--no-sandbox'],
    },
  },
  webServer: {
    command: 'npm run dev -- --port 5173',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: !process.env.CI,
  },
});
