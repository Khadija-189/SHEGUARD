import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT) || 4391;

// Reuse dist when present; set E2E_REBUILD=1 to force a rebuild.
if (!existsSync('dist/index.html') || process.env.E2E_REBUILD) {
  execSync('npm run build', { stdio: 'inherit' });
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    headless: true,
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'npx tsx e2e/testServer.ts',
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { E2E_PORT: String(port) },
  },
});
