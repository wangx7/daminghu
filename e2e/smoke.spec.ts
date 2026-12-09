import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

interface Diagnostics {
  pageErrors: string[];
  consoleErrors: string[];
  badResponses: string[];
  failedRequests: string[];
  glbOkCount: number;
}

function attachDiagnostics(page: Page, baseURL?: string): Diagnostics {
  const originPrefix = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
  const diag: Diagnostics = {
    pageErrors: [],
    consoleErrors: [],
    badResponses: [],
    failedRequests: [],
    glbOkCount: 0,
  };

  page.on('pageerror', (err) => {
    diag.pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      diag.consoleErrors.push(msg.text());
    }
  });

  page.on('response', (res) => {
    const url = res.url();
    if (!url.startsWith(originPrefix)) return;
    if (res.status() >= 400) {
      diag.badResponses.push(`${res.status()} ${url}`);
    }
    if (/\.glb(?:\.gz)?$/.test(url) && res.status() === 200) {
      diag.glbOkCount += 1;
    }
  });

  page.on('requestfailed', (req) => {
    const url = req.url();
    if (!url.startsWith(originPrefix)) return;
    const errorText = req.failure()?.errorText ?? 'unknown';
    if (errorText === 'net::ERR_ABORTED') return;
    diag.failedRequests.push(`${errorText} ${url}`);
  });

  return diag;
}

function assertCleanDiagnostics(diag: Diagnostics) {
  expect(diag.pageErrors, `Uncaught page errors: ${diag.pageErrors.join('; ')}`).toEqual([]);
  expect(diag.consoleErrors, `Console errors: ${diag.consoleErrors.join('; ')}`).toEqual([]);
  expect(diag.badResponses, `HTTP >=400 responses: ${diag.badResponses.join('; ')}`).toEqual([]);
  expect(diag.failedRequests, `Failed requests: ${diag.failedRequests.join('; ')}`).toEqual([]);
}

async function waitForSceneReady(page: Page) {
  await page.goto('/');
  await expect(page.locator('.home-overlay')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#boot-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('.app-status-card.error')).toHaveCount(0);
  await page.locator('.home-enter').click();
  await expect(page.locator('.home-overlay')).toHaveCount(0);
  await expect(page.locator('.menu-seal')).toBeVisible();
}

test('boots without waiting for a streamed landmark and loads it after startup', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);
  const streamedUrl = /\/zhenhulou\.glb(?:\.gz)?$/;
  let requested = false;
  let release!: () => void;
  const holdModel = new Promise<void>((resolve) => { release = resolve; });
  await page.route(streamedUrl, async (route) => {
    requested = true;
    await holdModel;
    await route.continue();
  });

  const response = page.waitForResponse((res) => streamedUrl.test(res.url()) && res.ok(), { timeout: 50_000 });
  void response.catch(() => {});
  try {
    await waitForSceneReady(page);
    const canvas = page.locator('.webgl-host canvas');
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.height).toBeGreaterThan(300);

    await expect(page.locator('.menu-seal')).toBeVisible();
    expect(diag.glbOkCount).toBeGreaterThanOrEqual(20);
    await expect.poll(() => requested).toBe(true);
  } finally {
    release();
  }
  await response;
  assertCleanDiagnostics(diag);
});

test('opens 4-section menu and navigates via landmark map', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);
  await page.setViewportSize({ width: 1000, height: 780 });

  await waitForSceneReady(page);

  await page.locator('.menu-seal').click();
  const menu = page.locator('.menu-sheet');
  await expect(menu).toBeVisible();

  const expectedTabs = ['玩法', '舆图', '行囊', '设置'];
  const tabs = menu.locator('.menu-tabs > button');
  await expect(tabs).toHaveCount(expectedTabs.length);
  for (let i = 0; i < expectedTabs.length; i += 1) {
    const tab = tabs.nth(i);
    await expect(tab).toBeVisible();
    await expect(tab).toContainText(expectedTabs[i]);
  }

  await tabs.filter({ hasText: '行囊' }).click();
  const weaponSubtab = menu.locator('.menu-subtabs > button', { hasText: '兵器' });
  await weaponSubtab.click();
  await expect(weaponSubtab).toHaveClass(/active/);

  await tabs.filter({ hasText: '设置' }).click();
  await expect(menu.locator('.menu-subtabs > button', { hasText: '画面与景致' })).toHaveClass(/active/);

  // 验证设置内「天象景致」单按钮点切磁贴 + 时辰天轨 + 一键打开局内观天条
  const presetTile = menu.locator('button[aria-label="切换明湖八景"]');
  const seasonTile = menu.locator('button[aria-label="切换季节"]');
  await expect(presetTile).toBeVisible();
  await presetTile.click();
  await expect(presetTile).toContainText('柳岸春烟');
  await expect(seasonTile).toContainText('春风柳絮');

  await menu.locator('.sky-stop-btn', { hasText: '华灯' }).click();
  await expect(menu.locator('.sky-stop-btn.active')).toHaveText('华灯');

  // 从菜单直达局内悬浮观天条（自动收起菜单，可在湖面实时点切）
  await menu.locator('button', { hasText: '湖面实时调景' }).click();
  await expect(menu).toHaveCount(0);

  const floatingBar = page.locator('.floating-scene-bar');
  await expect(floatingBar).toBeVisible();
  await floatingBar.locator('button[aria-label="切换天气"]').click();
  await floatingBar.locator('button[aria-label="切换月相"]').click();
  await floatingBar.locator('button[aria-label="同步此刻实时"]').click();
  await floatingBar.locator('button[aria-label="收起观天条"]').click();
  await expect(floatingBar).toHaveCount(0);

  await page.locator('.menu-seal').click();
  await expect(menu).toBeVisible();
  await menu.locator('.menu-tabs > button', { hasText: '舆图' }).click();

  const landmarks = menu.locator('.landmark-chip');
  expect(await landmarks.count()).toBeGreaterThanOrEqual(20);
  await landmarks.first().click();
  await expect(menu).toHaveCount(0);

  assertCleanDiagnostics(diag);
});

test('enters Huxin Magic Arena, launches Gomoku, inspects rules/hint, and exits cleanly', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);

  await waitForSceneReady(page);

  await page.locator('.menu-seal').click();
  await expect(page.locator('.menu-sheet')).toBeVisible();
  await page.locator('.menu-row', { hasText: '湖心亭魔方棋牌' }).click();

  const tabletopHud = page.locator('.tt-hud-root');
  await expect(tabletopHud).toBeVisible();
  const launchBtn = tabletopHud.locator('.tt-launch-btn');
  await expect(launchBtn).toBeVisible();

  await tabletopHud.locator('.tt-quick-dot', { hasText: '五子棋' }).click();
  await expect(tabletopHud.locator('.tt-cube-desc strong')).toHaveText('五子棋');
  await launchBtn.click();

  await expect(tabletopHud.locator('.tt-title-meta strong')).toHaveText('五子棋', { timeout: 30_000 });
  await expect(tabletopHud.locator('button.tt-chip:has-text("选局")')).toBeVisible({ timeout: 30_000 });

  await tabletopHud.locator('button.tt-chip:has-text("规则")').click();
  const rulesPop = tabletopHud.locator('.tt-rules-pop');
  await expect(rulesPop).toBeVisible();
  await rulesPop.locator('button:has-text("收起")').click();
  await expect(rulesPop).toBeHidden();

  const hintBtn = tabletopHud.locator('button.tt-chip:has-text("支招")');
  if (await hintBtn.isVisible()) {
    await hintBtn.click();
  }

  await tabletopHud.locator('button.tt-chip.exit').click();
  await expect(tabletopHud).toBeHidden();
  await expect(page.locator('.menu-seal')).toBeVisible();

  assertCleanDiagnostics(diag);
});

test('Enter enters once and the small-screen menu keeps keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.home-enter')).toBeVisible({ timeout: 45_000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('.menu-seal')).toBeVisible();
  await expect(page.locator('.chat-text-input')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.locator('.chat-text-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.locator('.menu-seal').click();
  await expect(page.locator('.menu-player-pill')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.menu-sheet :focus')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(page.locator('.menu-player-pill')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu-seal')).toBeFocused();
  // 回湖后空格仍用于跳跃，不能同时触发头像按钮。
  await page.keyboard.press('Space');
  await expect(page.locator('.menu-sheet')).toHaveCount(0);
  await expect(page.locator('.menu-seal')).toBeVisible();
});
