import { defineConfig, devices } from '@playwright/test';
import { noRealMusic } from './app/test/fixtures/real-library';

/** Each project has its own server and its own copy of the real test library. So the tests of one project cannot disturb a different one. */
const PROJECTS = [
  { name: 'chromium', port: 3961, device: devices['Desktop Chrome'] },
  { name: 'webkit', port: 3962, device: devices['Desktop Safari'] },
  { name: 'mobile', port: 3963, device: devices['Pixel 5'] },
];
const address = (port: number) => `http://localhost:${port}`;

export default defineConfig({
  testDir: 'app/test/e2e',
  outputDir: '.work/e2e/results',
  reporter: [['list'], ['html', { outputFolder: '.work/e2e/report', open: 'never' }]],
  forbidOnly: !!process.env.CI,
  // On a busy computer, a new local connection alone can need 5 seconds.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: PROJECTS.map(({ name, port, device }) => ({ name, workers: 1, use: { ...device, baseURL: address(port) } })),
  // Without the music there is no server, and each test says why it does not run.
  webServer: noRealMusic() ? undefined : {
    command: `npx tsx app/test/fixtures/serve.ts ${PROJECTS.map(({ name, port }) => `${name}:${port}`).join(' ')}`,
    wait: { stdout: new RegExp(`(Musicky is ready[^]*){${PROJECTS.length}}`) },
    timeout: 300_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
  },
});
