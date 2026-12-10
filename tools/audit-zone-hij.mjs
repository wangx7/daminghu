// H / I / J 最后三区收官验收截图与实走脚本
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve('docs/验收截图/HIJ收官/after');
const base = process.env.DMH_URL || 'http://127.0.0.1:4173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_h_baihuazhou_aerial', title: 'H1. 百花洲 · 白雪楼 · 曲水亭 · 曲水亭街 全景（南门正南）', camPos: [-216, 30, 286], lookAt: [-216, 4, 326], fov: 60 },
  { id: '02_h_qushuiting_close', title: 'H2. 曲水亭 水中架空木敞厅与曲水河石桥（x=-222, z=324）', camPos: [-222, 9, 304], lookAt: [-222, 5, 324], fov: 55 },
  { id: '03_i_qiuliuyuan', title: 'I1. 秋柳园 垂花大门 · 碑廊 · 二层秋柳诗社（x=274, z=18）', camPos: [242, 14, 24], lookAt: [274, 8, 18], fov: 55 },
  { id: '04_i_furong_meixi', title: 'I2. 芙蓉桥（七孔）与梅溪廊桥（x=349..372, z=43..56）', camPos: [365, 18, 92], lookAt: [358, 4, 48], fov: 55 },
  { id: '05_j_qiqu_outing', title: 'J1. 稼轩祠北 · 七曲白石桥与藕亭/九曲亭（x=-520, z=55）', camPos: [-492, 16, 40], lookAt: [-520, 4, 56], fov: 55 },
];

const WALKS = [
  { id: 'walk_h_qushuiting_bridge', name: 'H 区 曲水河北石板小桥 西→东过河', from: [-231, 313], to: [-213, 313], maxMs: 8000 },
  { id: 'walk_i_qiuliu_gate', name: 'I 区 穿秋柳园垂花大门入碑廊院', from: [255, 18], to: [265, 18], maxMs: 7000 },
  { id: 'walk_j_qiqu_bridge', name: 'J 区 走七曲白石桥至藕亭（九曲亭）', from: [-519, 68], to: [-521, 56], maxMs: 8000 },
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
