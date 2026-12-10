// E 区（东岸 · 超然楼 / 水云居 / 六桥）现状基线与改造后验收截图与实走脚本
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const mode = process.env.E_MODE || 'baseline';
const outDir = resolve(`docs/验收截图/E区/${mode}`);
const base = process.env.DMH_URL || 'http://127.0.0.1:4173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_chaoran_east', title: '1. 超然楼 东立面（超然楼/湖光山色/超然致远+正面柱联）', camPos: [586, 22, -70], lookAt: [513, 24, -70], fov: 55 },
  { id: '02_chaoran_north', title: '2. 超然楼 北立面（齐烟岱云/碧天垂影）', camPos: [513, 28, -142], lookAt: [513, 28, -70], fov: 55 },
  { id: '03_chaoran_south', title: '3. 超然楼 南立面（五层「栏杆拍遍」）', camPos: [513, 28, 2], lookAt: [513, 28, -70], fov: 55 },
  { id: '04_chaoran_west', title: '4. 超然楼 西立面（五层「鹰起超然」，无外柱联）', camPos: [440, 26, -70], lookAt: [513, 26, -70], fov: 55 },
  { id: '05_shuiyunju_front', title: '5. 水云居 临湖西立面（二层石栏挑台+一层通高玻璃+灰瓦）', camPos: [722, 12, -135], lookAt: [766, 7, -155], fov: 55 },
];

const WALKS = [
  { id: 'walk_chaoran_stairs', name: '超然楼东广场→三段大石阶登台', from: [541, -70], to: [528, -70], maxMs: 9000 },
  { id: 'walk_quehua_bridge', name: '鹊华桥 南→北穿过五孔大石桥', from: [610, 74], to: [604, 14], maxMs: 12000 },
  { id: 'walk_ningxue_bridge', name: '凝雪桥 过方孔石桥', from: [443, 52], to: [443, 18], maxMs: 9000 },
  { id: 'walk_nanfeng_bridge', name: '南丰桥 过三孔白玉拱桥', from: [427, -148], to: [427, -178], maxMs: 9000 },
  { id: 'walk_shuiyunju_front', name: '水云居东侧环湖石板路步行', from: [785, -138], to: [785, -170], maxMs: 9000 },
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
const enterBtn = page.locator('.home-enter');
try {
  await enterBtn.waitFor({ state: 'visible', timeout: 35_000 });
  await enterBtn.click();
  await page.locator('.home-overlay').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(800);
} catch {}
await page.waitForTimeout(2000);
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
