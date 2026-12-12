// B 区收口验收脚本：济南海底世界、鸳鸯亭+湖西码头、明湖西路桥、湖西桥、烟波桥、西护城河通航渠
// 同步输出截图到 docs/验收截图/西岸改造/B区收口/ 并跑 W 键连续实走
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve('docs/验收截图/西岸改造/B区收口');
const base = process.env.DMH_URL || 'http://127.0.0.1:4173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_ocean_world_front', title: '1. 济南海底世界 北侧入口', camPos: [-665.5, 4.2, -265.5], lookAt: [-665.5, 7, -250.5], fov: 78 },
  { id: '02_ocean_world_aerial', title: '2. 济南海底世界 鸟瞰与周边路网', camPos: [-616, 43, -202], lookAt: [-665.5, 4, -242.5], fov: 55 },
  { id: '03_yuanyang_ting', title: '3. 鸳鸯亭与湖西码头 近景', camPos: [-780, 6, -42], lookAt: [-798, 3.5, -62], fov: 55 },
  { id: '04_minghuxilu_bridge', title: '4. 明湖西路桥（跨西护城河 x=-910, z=216）', camPos: [-910, 8, 246], lookAt: [-910, 2.5, 216], fov: 55 },
  { id: '05_huxi_yanbo_canal', title: '5. 西护城河+通航渠+湖西桥+烟波桥 鸟瞰', camPos: [-855, 52, 68], lookAt: [-865, 1.0, 2], fov: 52 },
  { id: '06_longquan_chi', title: '6. 龙泉池与跨渠石桥', camPos: [-782, 7, 125], lookAt: [-795, 2.5, 108], fov: 55 },
];

const WALKS = [
  { id: 'walk_yanbo_bridge', name: '烟波桥 南岸→北岸', from: [-821, 20], to: [-821, -8], maxMs: 8000 },
  { id: 'walk_huxi_bridge', name: '湖西桥 南岸→北岸', from: [-867, 17], to: [-867, -13], maxMs: 8000 },
  { id: 'walk_minghuxilu_bridge', name: '明湖西路桥 东岸→西岸', from: [-894, 216], to: [-926, 216], maxMs: 8000 },
  { id: 'walk_yuanyang_enter_south', name: '湖西码头北侧→南入口登台进鸳鸯亭(东南亭)', from: [-794.62, -52.5], to: [-794.62, -58.62], maxMs: 6000 },
  { id: 'walk_yuanyang_enter_west', name: '西岸步道→西入口登台进鸳鸯亭(西北亭)', from: [-807.5, -65.38], to: [-801.38, -65.38], maxMs: 6000 },
  { id: 'walk_ocean_world_road', name: '海底世界北侧环湖路东西通行', from: [-686, -265], to: [-646, -265], maxMs: 18000 },
  { id: 'walk_ocean_world_front', name: '海底世界北侧步道 → 穿过亭阁进入海底隧道', from: [-665.5, -265], to: [-665.5, -238], maxMs: 15000 },
];

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));

await page.goto(base, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__dmhGame, null, { timeout: 120_000 });
// 点入场景（关闭极简启动首页，激活键盘操控）
const enterBtn = page.locator('.home-enter');
try {
  await enterBtn.waitFor({ state: 'visible', timeout: 35_000 });
  await enterBtn.click();
  await page.locator('.home-overlay').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(800);
} catch {
  // 无首页遮罩时直接继续
}
await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }).catch(() => {});
await page.waitForTimeout(1000);
await page.evaluate(() => {
  const g = window.__dmhGame;
  g.setSeason?.('summer');
  g.setTimeMode?.('noon');
  g.setRenderPaused?.(true);
});
await page.waitForTimeout(600);

for (const s of SHOTS) {
  const url = await page.evaluate((opt) => {
    const g = window.__dmhGame;
    g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
    return g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
  }, { title: s.title, camPos: s.camPos, lookAt: s.lookAt, fov: s.fov });
  writeFileSync(resolve(outDir, `${s.id}.png`), Buffer.from(url.split(',')[1], 'base64'));
  console.log('[shot]', s.id);
}

await page.evaluate(() => window.__dmhGame.setRenderPaused?.(false));
await page.waitForTimeout(300);

const walkResults = [];
for (const w of WALKS) {
  const yaw = Math.atan2(w.to[0] - w.from[0], w.to[1] - w.from[1]);
  const targetDist = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
  await page.evaluate(({ x, z, yaw }) => {
    const g = window.__dmhGame;
    g.world.primeAround(x, z, 5);
    g.player.teleport(x, z, yaw);
  }, { x: w.from[0], z: w.from[1], yaw });
  await page.waitForTimeout(300);

  const track = [];
  await page.keyboard.down('KeyW');
  const t0 = Date.now();
  let stuck = 0, lastPos = null, reached = false;
  while (Date.now() - t0 < w.maxMs) {
    await page.waitForTimeout(180);
    const st = await page.evaluate(() => {
      const p = window.__dmhGame.player;
      return { x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), swimming: !!p.swimming };
    });
    track.push(st);
    if (Math.hypot(w.to[0] - st.x, w.to[1] - st.z) < 2.2) { reached = true; break; }
    if (lastPos && Math.hypot(st.x - lastPos.x, st.z - lastPos.z) < 0.12) { if (++stuck >= 5) break; } else stuck = 0;
    lastPos = st;
  }
  await page.keyboard.up('KeyW');
  const first = track[0], last = track[track.length - 1];
  const moved = Math.hypot(last.x - first.x, last.z - first.z);
  const rem = Math.hypot(w.to[0] - last.x, w.to[1] - last.z);
  const ys = track.map(p => p.y);
  const swam = track.some(p => p.swimming);
  const status = reached && !swam ? 'PASS' : (swam ? 'SWAM' : 'BLOCKED');
  walkResults.push({ id: w.id, name: w.name, status, moved: +moved.toFixed(1), targetDist: +targetDist.toFixed(1), rem: +rem.toFixed(1), minY: Math.min(...ys), maxY: Math.max(...ys), end: last, swam });
  console.log('[walk]', w.id, status,
    `moved=${moved.toFixed(1)}/${targetDist.toFixed(1)}m`, `rem=${rem.toFixed(1)}m`,
    `y=[${Math.min(...ys)}..${Math.max(...ys)}]`, `end=(${last.x},${last.y},${last.z})`, `swam=${swam}`);
}

writeFileSync(resolve(outDir, 'walk_results.json'), JSON.stringify(walkResults, null, 2));
await browser.close();
