// C 区（北岸西段）现状基线截图与实走核查脚本
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const mode = process.env.C_MODE || 'baseline';
const outDir = resolve(`docs/验收截图/C区/${mode}`);
const base = process.env.DMH_URL || 'http://127.0.0.1:4173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_tiegongci_aerial', title: '1. 铁公祠院落 鸟瞰（x=-528, z=-290）', camPos: [-485, 36, -242], lookAt: [-528, 4, -290], fov: 55 },
  { id: '02_tiegongci_east_gate', title: '2. 铁公祠 东门锁壳门楼近景（x=-496, z=-284）', camPos: [-492, 5.2, -272], lookAt: [-496, 4.2, -284], fov: 55 },
  { id: '03_shuangqiao', title: '3. 铁公祠双桥（四孔低平石板桥+水闸）', camPos: [-365, 24, -270], lookAt: [-398, 2, -302], fov: 55 },
  { id: '04_minghulou_front', title: '4. 明湖楼 正立面（台基石栏+台阶+黑筒瓦）', camPos: [-116, 8, -322], lookAt: [-116, 7, -360], fov: 55 },
  { id: '05_northgate_inner', title: '5. 大明湖北门 朝内（南面「北渚」匾）', camPos: [-60, 6, -396], lookAt: [-60, 5, -420], fov: 55 },
  { id: '06_northgate_outer', title: '6. 大明湖北门 朝外（北面「大明湖」匾+护城河桥）', camPos: [-60, 10, -456], lookAt: [-60, 5, -420], fov: 55 },
  { id: '07_baoding_beizhutai', title: '7. 曾巩画壁（绿琉璃瓦+白花岗岩浮雕）', camPos: [-58, 7.5, -316], lookAt: [-58, 4.8, -338], fov: 55 },
  { id: '08_baoding_close', title: '8. 明湖宝鼎（三足双立耳圆形青铜鼎+莲瓣座）', camPos: [-51, 9.2, -356], lookAt: [-58, 8.2, -368], fov: 50 },
  { id: '09_hupanyuhe_front', title: '9. 湖畔雨荷 北岸新址（x=32, z=-336）', camPos: [32, 9, -306], lookAt: [32, 7, -336], fov: 55 },
];

const WALKS = [
  { id: 'walk_northgate_bridge', name: '北门内→穿北门拱洞→过北门护城河桥', from: [-60, -408], to: [-60, -445], maxMs: 9000 },
  { id: 'walk_shuangqiao_south', name: '铁公祠双桥南桥 东→西', from: [-395, -285], to: [-418, -285], maxMs: 7000 },
  { id: 'walk_shuangqiao_north', name: '铁公祠双桥北桥 东→西', from: [-378, -319], to: [-402, -319], maxMs: 7000 },
  { id: 'walk_tiegong_east_gate', name: '铁公祠东门锁壳门楼 外→内穿过门洞', from: [-494, -278], to: [-498, -290], maxMs: 6000 },
  { id: 'walk_minghulou_front', name: '明湖楼南侧正门广场沿路步行', from: [-135, -339], to: [-95, -339], maxMs: 8000 },
  { id: 'walk_yuhe_front', name: '湖畔雨荷北岸广场步行', from: [18, -322], to: [46, -322], maxMs: 7000 },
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
