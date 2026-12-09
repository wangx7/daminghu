import { defineConfig } from '@playwright/test';
import base from './playwright.config';

const url = 'http://127.0.0.1:4187';
export default defineConfig({
  ...base,
  testMatch: '**/*.production.ts',
  use: { ...base.use, baseURL: url },
  webServer: {
    command: 'pnpm --filter @daminghu/web-client exec vite preview --host 127.0.0.1 --port 4187 --strictPort',
    url,
    reuseExistingServer: false,
  },
});
