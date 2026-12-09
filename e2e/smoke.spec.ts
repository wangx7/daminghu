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
  await expect(page.locator('.hud-tl')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('.minimap-card')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#boot-splash')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.app-status-card.error')).toHaveCount(0);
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

    await expect(page.locator('.garage-entry-btn')).toBeVisible();
    expect(diag.glbOkCount).toBeGreaterThanOrEqual(20);
    await expect.poll(() => requested).toBe(true);
  } finally {
    release();
  }
  await response;
  assertCleanDiagnostics(diag);
});

test('opens garage modal with all 8 tabs and navigates via landmark map', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);
  await page.setViewportSize({ width: 1000, height: 780 });

  await waitForSceneReady(page);

  await page.locator('.garage-entry-btn').click();
  const garage = page.locator('.qq-garage');
  await expect(garage).toBeVisible();

  const expectedTabs = ['个人名帖', '万象玩法', '组队开黑', '兵器备战', '英雄华服', '烟花动作', '画质设置', '书院攻略'];
  const tabs = garage.locator('.garage-tabs > button');
  await expect(tabs).toHaveCount(expectedTabs.length);
  for (let i = 0; i < expectedTabs.length; i += 1) {
    const tab = tabs.nth(i);
    await expect(tab).toBeVisible();
    await expect(tab).toContainText(expectedTabs[i]);
  }

  // 8 个标签在窄屏下走横向滚动，因此校验「标签条容器」不压关闭按钮，并确认最后一页可滚到
  const stripBox = await garage.locator('.garage-tabs').boundingBox();
  const closeBox = await garage.locator('.close-btn').boundingBox();
  expect(stripBox).not.toBeNull();
  expect(closeBox).not.toBeNull();
  expect(stripBox!.x + stripBox!.width).toBeLessThanOrEqual(closeBox!.x + 1);
  await tabs.last().scrollIntoViewIfNeeded();
  await expect(tabs.last()).toBeVisible();

  await tabs.filter({ hasText: '兵器备战' }).click();
  await expect(tabs.filter({ hasText: '兵器备战' })).toHaveClass(/active/);

  await tabs.filter({ hasText: '画质设置' }).click();
  await expect(tabs.filter({ hasText: '画质设置' })).toHaveClass(/active/);

  // 验证大厅内「天象景致」单按钮点切磁贴 + 时辰天轨 + 一键打开局内观天条
  const presetTile = garage.locator('button[aria-label="切换明湖八景"]');
  const seasonTile = garage.locator('button[aria-label="切换季节"]');
  await expect(presetTile).toBeVisible();
  await presetTile.click();
  await expect(presetTile).toContainText('柳岸春烟');
  await expect(seasonTile).toContainText('春风柳絮');

  await garage.locator('.sky-stop-btn', { hasText: '华灯' }).click();
  await expect(garage.locator('.sky-stop-btn.active')).toHaveText('华灯');

  // 从大厅直达局内悬浮观天条（自动收起大厅，可在湖面实时点切）
  await garage.locator('button', { hasText: '湖面实时调景' }).click();
  await expect(garage).toBeHidden();

  const floatingBar = page.locator('.floating-scene-bar');
  await expect(floatingBar).toBeVisible();
  await floatingBar.locator('button[aria-label="切换天气"]').click();
  await floatingBar.locator('button[aria-label="切换月相"]').click();
  await floatingBar.locator('button[aria-label="同步此刻实时"]').click();
  await floatingBar.locator('button[aria-label="收起观天条"]').click();
  await expect(floatingBar).toBeHidden();
  await expect(page.locator('button[aria-label="打开观天调景条"]')).toBeVisible();

  await page.locator('.minimap-card').click();
  const mapModal = page.locator('.map-guide-modal');
  await expect(mapModal).toBeVisible();

  const landmarks = mapModal.locator('.landmark-chip');
  expect(await landmarks.count()).toBeGreaterThanOrEqual(20);
  await landmarks.first().click();
  await expect(mapModal).toBeHidden();

  assertCleanDiagnostics(diag);
});

test('enters Huxin Magic Arena, launches Gomoku, inspects rules/hint, and exits cleanly', async ({ page, baseURL }) => {
  const diag = attachDiagnostics(page, baseURL);

  await waitForSceneReady(page);

  await page.locator('.garage-entry-btn').click();
  await expect(page.locator('.qq-garage')).toBeVisible();
  await page.locator('.hok-quick-tile', { hasText: '湖心亭魔方棋牌' }).click();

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
  await expect(page.locator('.minimap-card')).toBeVisible();

  assertCleanDiagnostics(diag);
});
