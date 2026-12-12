// G 区（南岸 · 南门 / 钟楼台基 / 明湖居 / 司家码头 / 老舍）验收截图与实走脚本
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve('docs/验收截图/G区/after');
const base = process.env.DMH_URL || 'http://127.0.0.1:4173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_bell_platform_aerial', title: 'G1. 明代钟楼寺钟楼台基 航拍（6.38m金字塔收分+32柱础+北侧台阶门楼）', camPos: [148, 22, 190], lookAt: [165, 6, 212], fov: 55 },
  { id: '02_southgate_paifang', title: 'G2. 大明湖南门牌坊（三阶黄琉璃+两侧绿瓦门房+白石小桥）', camPos: [-216, 9, 306], lookAt: [-216, 6, 278], fov: 58 },
  { id: '03_minghuju_aerial', title: 'G3. 明湖居 四合院回字形天井戏台（x=154, z=155）', camPos: [154, 34, 122], lookAt: [154, 9, 155], fov: 55 },
  { id: '04_sijia_paifang', title: 'G4. 司家码头牌楼（水木明瑟匾+北渚横苍色/南山印翠痕联）', camPos: [2, 6.5, 134], lookAt: [2, 6, 152], fov: 55 },
  { id: '05_laoshe_courtyard', title: 'G5. 老舍纪念馆 民居四合院尺度（x=235, z=142）', camPos: [235, 12, 166], lookAt: [235, 5, 142], fov: 55 },
];

const WALKS = [
  { id: 'walk_southgate', name: '大明湖南门牌坊 南→北穿过中门', from: [-216, 294], to: [-216, 266], maxMs: 9000 },
  { id: 'walk_bell_platform', name: '明代钟楼台基 北侧石阶 东→西登台', from: [169, 202.5], to: [160, 202.5], maxMs: 9000 },
  { id: 'walk_sijia_paifang', name: '司家码头牌楼 南→北穿门洞', from: [2, 162], to: [2, 142], maxMs: 8000 },
  { id: 'walk_minghuju_enter', name: '明湖居 正门入四合院天井曲艺大厅', from: [152, 134], to: [153.5, 155], maxMs: 9000 },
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
