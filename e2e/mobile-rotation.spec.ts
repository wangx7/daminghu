import { expect, test, type Page } from '@playwright/test';
import type { PerspectiveCamera, Vector3 } from 'three';

const portrait = { width: 390, height: 844 };
const landscape = { width: 844, height: 390 };
const short = { width: 568, height: 260 };
test.use({ viewport: portrait, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });

async function checkTitle(page: Page, selector: string) {
  const title = page.locator(selector);
  await expect(title).toHaveText('大明湖');
  await expect.poll(() => title.evaluate(el => {
    const boxes = Array.from(el.children, c => c.getBoundingClientRect());
    const center = (r: DOMRect) => r.x + r.width / 2;
    return boxes.length === 3 && boxes.every((r, i) =>
      Math.abs(center(r) - center(boxes[0])) < 1 && r.top >= 0 && r.bottom <= innerHeight &&
      r.height > 0 && (!i || r.top >= boxes[i - 1].bottom));
  })).toBe(true);
}

test('boot and loading titles keep all three characters in one column', async ({ page }) => {
  let start!: () => void;
  const gate = new Promise<void>(resolve => { start = resolve; });
  await page.route('**/src/main.ts*', async route => { await gate; await route.continue(); });
  await page.route('**/*.woff2', route => route.abort());
  await page.goto('/', { waitUntil: 'commit' });
  try {
    await checkTitle(page, '.boot-title');
    await page.setViewportSize(short);
    await checkTitle(page, '.boot-title');
  } finally {
    start();
  }
  await checkTitle(page, '.home-title');
  await page.setViewportSize(portrait);
  await checkTitle(page, '.home-title');
});

test('camera follows a late stage resize after rotation and keeps Tuantuan in frame', async ({ page }) => {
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
});

async function checkTitleAfterReload(page: Page) {
  await page.reload();
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 40_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await checkTitle(page, '.home-title');
}
