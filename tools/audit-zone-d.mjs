// D 区（东北角 · 汇波楼 / 东门）现状基线与改造后验收截图与实走核查脚本
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const mode = process.env.D_MODE || 'baseline';
const outDir = resolve(`docs/验收截图/D区/${mode}`);
const base = process.env.DMH_URL || 'http://127.0.0.1:4173/';
mkdirSync(outDir, { recursive: true });

const SHOTS = [
  { id: '01_beijige_front', title: '1. 北极阁 正立面（7m高台+36级台阶+双青石滑道）', camPos: [161, 10, -310], lookAt: [161, 8, -350], fov: 55 },
  { id: '02_yuexiating', title: '2. 月下亭与北极阁西池（x=130, z=-351）', camPos: [130, 12, -320], lookAt: [130, 4, -351], fov: 55 },
  { id: '03_nanfengci_aerial', title: '3. 南丰祠院落全景（祠堂/戏楼/书画馆/钟亭/雨荷厅）', camPos: [338, 38, -255], lookAt: [335, 5, -316], fov: 58 },
  { id: '04_nanfeng_xilou', title: '4. 南丰戏楼 正立面（x=331, z=-293）', camPos: [331, 8, -268], lookAt: [331, 6, -293], fov: 55 },
  { id: '05_mingchang_zhongting', title: '5. 明昌钟亭与晏公台（x=355, z=-331）', camPos: [355, 11, -304], lookAt: [355, 8, -331], fov: 55 },
  { id: '06_oushenci', title: '6. 藕神祠 独立白墙小院北门（x=373, z=-340）', camPos: [373, 9, -359], lookAt: [373, 4.5, -340], fov: 55 },
  { id: '07_huibolou_south', title: '7. 汇波楼 南立面（七间重檐绿瓦+上下回廊）', camPos: [368, 18, -342], lookAt: [387, 13, -383], fov: 55 },
  { id: '08_huibolou_north', title: '8. 汇波楼 北立面（北水门券洞与闸板）', camPos: [404, 14, -420], lookAt: [387, 10, -383], fov: 55 },
  { id: '09_zengdi_north', title: '9. 曾堤北段与汇波水门桥（x=396, z=-312）', camPos: [425, 22, -280], lookAt: [392, 4, -326], fov: 58 },
  { id: '10_pingyuanlou', title: '10. 平远楼 临湖立面（x=498, z=-327）', camPos: [498, 15, -288], lookAt: [498, 8, -327], fov: 55 },
  { id: '11_eastgate_front', title: '11. 大明湖东门 东立面正面（五间六柱满绘彩画）', camPos: [544, 7.5, -382], lookAt: [519, 6.5, -382], fov: 55 },
];

const WALKS = [
  { id: 'walk_beijige_stairs', name: '北极阁 36级台阶 登台至门厅前', from: [161, -328], to: [161, -342], maxMs: 9000 },
  { id: 'walk_eastgate_pass', name: '大明湖东门 广场→穿门洞入园', from: [534, -382], to: [506, -382], maxMs: 9000 },
  { id: 'walk_eastgate_bridge', name: '东门鹊华路护城河桥 南→北', from: [528, -408], to: [528, -438], maxMs: 9000 },
  { id: 'walk_nanfeng_court', name: '南丰祠南门→穿院落至祠堂前', from: [317, -298], to: [317, -313], maxMs: 8000 },
  { id: 'walk_mingchang_pass', name: '明昌钟亭 晏公台登台/观钟', from: [355, -316], to: [355, -325], maxMs: 7000 },
  { id: 'walk_huibo_stairs', name: '汇波楼 西侧登城石阶上城台', from: [352.66, -395.38], to: [370.45, -388.7], maxMs: 9000 },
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
