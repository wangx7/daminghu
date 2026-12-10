import { expect, test, type Page } from '@playwright/test';
import type { PerspectiveCamera, Vector3 } from 'three';
import { assertCleanDiagnostics, attachDiagnostics } from './helpers/diagnostics';

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
const short = { width: 568, height: 260 };
test.use({ viewport: portrait, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });

test('boot splash and ready home overlay omit vertical title and stay unobstructed', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL, {
    ignoreRequestPattern: /\.woff2$/,
    ignoreConsolePattern: /net::ERR_FAILED/,
  });
  let start!: () => void;
  const gate = new Promise<void>(resolve => { start = resolve; });
  await page.route('**/src/main.ts*', async route => { await gate; await route.continue(); });
  await page.route('**/*.woff2', route => route.abort());
  await page.goto('/', { waitUntil: 'commit' });
  try {
    await expect(page.locator('#boot-splash .boot-line')).toBeVisible();
    await expect(page.locator('.boot-title')).toHaveCount(0);
    await page.setViewportSize(short);
    await expect(page.locator('#boot-splash .boot-line')).toBeVisible();
    await expect(page.locator('.boot-title')).toHaveCount(0);
  } finally {
    start();
  }
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('.home-title')).toHaveCount(0);
  await page.setViewportSize(portrait);
  await expect(page.locator('.home-enter')).toBeVisible();
  await expect(page.locator('.home-title')).toHaveCount(0);
  assertCleanDiagnostics(diag);
});

test('camera follows a late stage resize after rotation and keeps Tuantuan in frame', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);
  await page.goto('/');
  await page.locator('.home-enter').click({ timeout: 40_000 });
  await expect(page.locator('.menu-seal')).toBeVisible();
  const host = page.locator('.webgl-host');
  const checkView = async () => {
    await expect.poll(() => host.evaluate(el => {
      const { camera, player } = (window as unknown as {
        __dmhGame: { camera: PerspectiveCamera; player: { pos: Vector3 } };
      }).__dmhGame;
      const canvas = el.querySelector('canvas')!;
      const rect = canvas.getBoundingClientRect();
      const center = player.pos.clone();
      center.y += 1.5;
      center.project(camera);
      const y = rect.top + rect.height * (1 - center.y) / 2;
      return rect.width === innerWidth && rect.height === innerHeight &&
        Math.abs(camera.aspect - innerWidth / innerHeight) < 0.001 &&
        Math.abs(canvas.width / canvas.height - camera.aspect) < 0.01 &&
        Math.abs(center.x) < 1 && Math.abs(center.z) < 1 && y > innerHeight * 0.2 && y < innerHeight * 0.8;
    })).toBe(true);
  };
  await checkView();
  // 模拟浏览器先通知窗口旋转，再更新动态视口高度，且不再触发 window.resize。
  await host.evaluate(el => Object.assign(el.style, { width: '390px', height: '844px' }));
  await page.setViewportSize(landscape);
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await host.evaluate(el => { el.style.width = ''; el.style.height = ''; });
  await checkView();
  for (const size of [portrait, short, portrait, landscape]) {
    await page.setViewportSize(size);
    await checkView();
  }
  await checkTitleAfterReload(page);
  assertCleanDiagnostics(diag);
});

async function checkTitleAfterReload(page: Page) {
  await page.reload();
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('.home-title')).toHaveCount(0);
}
