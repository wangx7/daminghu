// A区（西南角）自动核查与实走验收脚本
// 针对总表中仍为「待核 / 待实走」的 7 项 + 扇面亭，执行：
// 1) 正午夏景多机位高清快照
// 2) 真实按住 W 键连续实走轨迹采样（记录 x/y/z/swimming/是否卡停）
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve(process.argv[2] || 'test-results/A_收口核查');
const base = process.env.DMH_URL || 'http://127.0.0.1:5173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_sw_gate_front', title: 'A-1 西南门正面', camPos: [-865.7, 6.5, 240], lookAt: [-865.7, 5.5, 214], fov: 54 },
  { id: '01b_sw_gate_aerial', title: 'A-1 西南门鸟瞰', camPos: [-845, 36, 248], lookAt: [-865.7, 3, 214], fov: 50 },
  { id: '02_fan_pavilion', title: 'A-2 扇面亭近景', camPos: [-422, 5.5, 221], lookAt: [-435, 4.2, 209], fov: 54 },
  { id: '03_jiaxuan_front', title: 'A-3 稼轩祠北大门', camPos: [-524.5, 6.0, 82], lookAt: [-524.5, 5.0, 106.5], fov: 54 },
  { id: '03b_jiaxuan_aerial', title: 'A-3 稼轩祠全景鸟瞰', camPos: [-492, 42, 74], lookAt: [-524.5, 4, 108], fov: 50 },
  { id: '04_yudai_bridge', title: 'A-4 玉带桥与翠柳屏岛', camPos: [-432, 16, 116], lookAt: [-424, 3.5, 78], fov: 54 },
  { id: '05_youan_bridge', title: 'A-5 幼安桥', camPos: [-462, 14, 228], lookAt: [-482.2, 3.5, 229.4], fov: 54 },
  { id: '06_yuhan_bridge', title: 'A-6 玉涵桥', camPos: [-658, 12, 198], lookAt: [-679.7, 3.0, 194.7], fov: 54 },
  { id: '07_island1_cuiliuping', title: 'A-7 洲岛1 翠柳屏岛', camPos: [-365, 26, 98], lookAt: [-385.1, 2.5, 70.5], fov: 52 },
  { id: '08_island14_tinghe', title: 'A-8 洲岛14 听荷小洲', camPos: [-545, 24, 255], lookAt: [-568.1, 2.5, 227.8], fov: 52 },
];

const WALKS = [
  { id: 'walk_sw_gate', name: '西南门广场→沿门轴(-20°)穿门洞→园内', from: [-871.2, 231.7], to: [-861.6, 205.4], maxMs: 7500 },
  { id: 'walk_fan_pavilion', name: '扇面亭东南石阶→登台进入亭内', from: [-431.6, 214.0], to: [-431.6, 207.2], maxMs: 5000 },
  { id: 'walk_jiaxuan_gate', name: '稼轩祠北门外→穿北大门→一进庭院', from: [-524.5, 80.5], to: [-524.5, 90.5], maxMs: 5000 },
  { id: 'walk_yudai_bridge', name: '玉带桥西头→沿校准桥轴过桥→翠柳屏岛', from: [-459.6, 94.0], to: [-397.4, 76.2], maxMs: 12000 },
  { id: 'walk_youan_bridge', name: '幼安桥北头→沿校准桥轴过桥→南头', from: [-476.2, 206.5], to: [-483.9, 252.3], maxMs: 9500 },
  { id: 'walk_yuhan_bridge', name: '玉涵桥东北头→过桥→西南头', from: [-670, 180.5], to: [-689.5, 209], maxMs: 7000 },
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
// 等首屏实测 GLB 加载完成
await page.waitForTimeout(3500);
await page.evaluate(() => {
  const g = window.__dmhGame;
  g.setSeason?.('summer');
  g.setTimeMode?.('noon');
  g.setRenderPaused?.(true);
});
await page.waitForTimeout(800);

// 1. 逐项截图
for (const s of SHOTS) {
  const url = await page.evaluate((opt) => {
    const g = window.__dmhGame;
    g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
    return g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
  }, { title: s.title, camPos: s.camPos, lookAt: s.lookAt, fov: s.fov });
  const file = resolve(outDir, `${s.id}.png`);
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log('[shot]', s.id);
}

// 2. 逐项真实 W 键实走测试
await page.evaluate(() => {
  const g = window.__dmhGame;
  g.setRenderPaused?.(false);
});
await page.waitForTimeout(400);

const walkSummary = [];

for (const w of WALKS) {
  const yaw = Math.atan2(w.to[0] - w.from[0], w.to[1] - w.from[1]);
  const targetDist = Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]);
  await page.evaluate(({ x, z, yaw }) => {
    const g = window.__dmhGame;
    g.world.primeAround(x, z, 5);
    g.player.teleport(x, z, yaw);
  }, { x: w.from[0], z: w.from[1], yaw });
  await page.waitForTimeout(350);

  const track = [];
  await page.keyboard.down('KeyW');
  const t0 = Date.now();
  let stuckFrames = 0;
  let lastPos = null;
  let reached = false;

  while (Date.now() - t0 < w.maxMs) {
    await page.waitForTimeout(180);
    const st = await page.evaluate(() => {
      const p = window.__dmhGame.player;
      return {
        x: Number(p.pos.x.toFixed(2)),
        y: Number(p.pos.y.toFixed(2)),
        z: Number(p.pos.z.toFixed(2)),
        swimming: !!p.swimming,
      };
    });
    track.push({ t: Date.now() - t0, ...st });
    const rem = Math.hypot(w.to[0] - st.x, w.to[1] - st.z);
    if (rem < 2.2) { reached = true; break; }
    if (lastPos && Math.hypot(st.x - lastPos.x, st.z - lastPos.z) < 0.12) {
      stuckFrames++;
      if (stuckFrames >= 5) break;
    } else {
      stuckFrames = 0;
    }
    lastPos = st;
  }
  await page.keyboard.up('KeyW');

  const first = track[0] || { x: w.from[0], y: 0, z: w.from[1], swimming: false };
  const last = track[track.length - 1] || first;
  const moved = Math.hypot(last.x - first.x, last.z - first.z);
  const rem = Math.hypot(w.to[0] - last.x, w.to[1] - last.z);
  const ys = track.map(p => p.y);
  const swam = track.some(p => p.swimming);
  const summary = {
    id: w.id,
    name: w.name,
    from: w.from,
    to: w.to,
    targetDist: Number(targetDist.toFixed(1)),
    moved: Number(moved.toFixed(1)),
    remaining: Number(rem.toFixed(1)),
    endPos: [last.x, last.y, last.z],
    minY: ys.length ? Math.min(...ys) : 0,
    maxY: ys.length ? Math.max(...ys) : 0,
    swam,
    reached,
    status: reached && !swam ? 'PASS' : (swam ? 'SWAM' : 'BLOCKED'),
    samples: track.length,
  };
  walkSummary.push(summary);
  writeFileSync(resolve(outDir, `${w.id}_track.json`), JSON.stringify({ summary, track }, null, 2));
  console.log('[walk]', summary.id, summary.status, `moved=${summary.moved}/${summary.targetDist}m`, `rem=${summary.remaining}m`, `y=[${summary.minY}..${summary.maxY}]`, `end=(${summary.endPos.join(',')})`, `swam=${summary.swam}`);
}

writeFileSync(resolve(outDir, 'summary.json'), JSON.stringify(walkSummary, null, 2));
await browser.close();
