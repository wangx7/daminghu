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

test('mobile landscape minimap, closer camera, thumb layout, and moto swap', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);
  await page.setViewportSize(portrait);
  await page.goto('/');
  await page.locator('.home-enter').click({ timeout: 40_000 });
  await expect(page.locator('.hud-minimap-canvas')).toBeVisible();

  // 旋转至手机横屏，验证右上角小地图定比容器尺寸与像素渲染正常
  await page.setViewportSize(landscape);
  await expect.poll(() => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.hud-minimap-canvas');
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 110 || rect.height < 45) return false;
    const aspect = rect.width / rect.height;
    if (Math.abs(aspect - 2.37) > 0.2) return false;
    if (canvas.width < 120 || canvas.height < 50) return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const px = ctx.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
    return px[3] > 200;
  })).toBe(true);

  // 验证手机横屏镜头拉近与大主键/辅键尺寸
  const metrics = await page.evaluate(() => {
    const game = (window as unknown as {
      __dmhGame: { player: { mobileLandscapeCamScale: number } };
    }).__dmhGame;
    const primary = document.querySelector('.gc-slot-primary')?.getBoundingClientRect();
    const s2 = document.querySelector('.gc-slot-s2')?.getBoundingClientRect();
    return {
      camScale: game.player.mobileLandscapeCamScale,
      primaryW: primary?.width ?? 0,
      s2W: s2?.width ?? 0,
    };
  });
  expect(metrics.camScale).toBeLessThan(0.8);
  expect(metrics.primaryW).toBeGreaterThanOrEqual(72);
  expect(metrics.s2W).toBeGreaterThanOrEqual(50);

  // 召唤座驾 -> 左侧保持统一摇杆 + 右侧保持 4 键布局（主键氮气，s2 一键切摩托）
  await page.locator('.gc-slot-s2').dispatchEvent('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0 });
  await expect(page.locator('.gc-joy-pad')).toBeVisible();
  await expect(page.locator('.gc-slot-primary')).toContainText('氮气');

  await page.locator('.gc-slot-s2').dispatchEvent('pointerdown', { pointerId: 2, pointerType: 'touch', button: 0 });
  await expect.poll(() => page.evaluate(() => {
    const game = (window as unknown as {
      __dmhGame: { player: { inMoto: boolean; landVehicleStyle: string } };
    }).__dmhGame;
    return game.player.inMoto && game.player.landVehicleStyle === 'moto';
  })).toBe(true);

  assertCleanDiagnostics(diag);
});

async function checkTitleAfterReload(page: Page) {
  await page.reload();
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('.home-title')).toHaveCount(0);
}
