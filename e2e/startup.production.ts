import { expect, test } from '@playwright/test';
import { assertCleanDiagnostics, attachDiagnostics } from './helpers/diagnostics';

test('first online visit supports an offline restart, including the game HUD', async ({ page, context, baseURL }) => {
  test.setTimeout(process.env.CI ? 150_000 : 60_000);
  const diag = attachDiagnostics(page, baseURL);
  const terrainWorker = page.waitForEvent('worker', {
    predicate: worker => worker.url().includes('terrain.worker-'),
  });
  await page.goto('/');
  await terrainWorker;
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assertCleanDiagnostics(diag);
  await context.setOffline(true);
  await page.reload();
  await page.locator('.home-enter').click({ timeout: 60_000 });
  await expect(page.locator('.menu-seal')).toBeVisible();
  expect(diag.pageErrors).toEqual([]);
});

test.describe('weak network', () => {
  test.use({ serviceWorkers: 'block' });

  test('a stalled core model does not prevent entry', async ({ page, baseURL }) => {
    const diag = attachDiagnostics(page, baseURL, { ignoreRequestPattern: /\/lixia_pavilion\.glb(?:\.gz)?$/ });
    let requested = false;
    await page.route(/\/lixia_pavilion\.glb(?:\.gz)?$/, () => { requested = true; });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect.poll(() => requested).toBe(true);
    await expect(page.getByRole('button', { name: '重新加载' })).toBeVisible();
    await page.locator('.home-enter').click({ timeout: 60_000 });
    await expect(page.locator('.menu-seal')).toBeVisible();
    expect(diag.pageErrors).toEqual([]);
  });
});

test('a browser blocking the terrain worker can still enter the lake with the synchronous terrain builder', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);
  // 仅禁用地形 Worker，保留纹理解码器自己的 Worker。
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        if (String(url).includes('terrain.worker-')) throw new DOMException('Blocked', 'SecurityError');
        super(url, options);
      }
    };
  });
  await page.goto('/?nohome');
  await expect(page.locator('.menu-seal')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.webgl-host canvas')).toBeVisible();
  assertCleanDiagnostics(diag);
});
