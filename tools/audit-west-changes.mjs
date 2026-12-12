// 西岸改造审查脚本：实拍西南门内墙、柳岸桥+水湾、廊榭曲桥、原西门位、现湖西桥，并跑实走
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve('test-results/西岸审查');
const base = process.env.DMH_URL || 'http://127.0.0.1:5173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_sw_gate_inside_wall', title: '1. 西南门进园（围墙已外移至西护城河外岸 -946）', camPos: [-862, 4.2, 206], lookAt: [-846, 3.8, 186], fov: 60 },
  { id: '02_liuan_bridge_close', title: '2. 柳岸桥（龙泉池东邻侧看券洞与叠石水湾）', camPos: [-838, 4.0, 116], lookAt: [-824, 2.6, 116], fov: 55 },
  { id: '03_liuan_bridge_aerial', title: '3. 柳岸桥+锦鲤水湾+龙泉池鸟瞰', camPos: [-846, 32, 146], lookAt: [-830, 2.5, 114], fov: 55 },
  { id: '04_ouxiang_quqiao', title: '4. 廊榭曲桥（石构）', camPos: [-815, 7.5, 203], lookAt: [-807, 2.8, 184], fov: 55 },
  { id: '05_canal_moat_air', title: '5. 西护城河+实景通航渠+湖西桥+烟波桥 鸟瞰', camPos: [-855, 52, 68], lookAt: [-865, 1.0, 2], fov: 52 },
  { id: '06_huxi_side', title: '6. 湖西桥 侧视（OSM 实景位 x=-867）', camPos: [-846, 3.6, 5], lookAt: [-868, 3.0, 5], fov: 52 },
  { id: '07_yanbo_road', title: '7. 烟波桥承环湖观光车道（z=-2~14）', camPos: [-821, 4.2, 28], lookAt: [-821, 3.2, 5], fov: 55 },
  { id: '08_west_moat_junction', title: '8. 西护城河与通航渠平水直通交汇口', camPos: [-916, 16, 36], lookAt: [-905, 1.0, -4], fov: 55 },
];

const WALKS = [
  { id: 'walk_liuan_bridge', name: '柳岸桥南头→过桥→北头', from: [-824, 128], to: [-824, 103], maxMs: 7000 },
  { id: 'walk_sw_to_stele', name: '西南门内→直走《采桑子》词碑', from: [-862, 206], to: [-846, 192], maxMs: 6000 },
  { id: 'walk_quqiao_entry', name: '廊榭曲桥岸端→上桥直行', from: [-829, 191], to: [-811, 191], maxMs: 5500 },
  { id: 'walk_yanbo_bridge', name: '环湖道 南岸→过烟波桥→北岸', from: [-821, 20], to: [-821, -8], maxMs: 7000 },
  { id: 'walk_huxi_bridge', name: '湖西桥 南岸→过桥→北岸', from: [-867, 17], to: [-867, -13], maxMs: 7000 },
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
await page.waitForTimeout(3500);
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
  console.log('[walk]', w.id, reached && !swam ? 'PASS' : (swam ? 'SWAM' : 'BLOCKED'),
    `moved=${moved.toFixed(1)}/${targetDist.toFixed(1)}m`, `rem=${rem.toFixed(1)}m`,
    `y=[${Math.min(...ys)}..${Math.max(...ys)}]`, `end=(${last.x},${last.y},${last.z})`, `swam=${swam}`);
}

await browser.close();
