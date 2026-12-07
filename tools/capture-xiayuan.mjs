// 遐园实景机位巡检截图：按 docs/实景参考/遐园 的照片机位渲染当前场景，便于逐张比对。
// 用法：
//   1) pnpm --filter @daminghu/web-client exec vite --host 127.0.0.1 --port 4173 --strictPort
//   2) node tools/capture-xiayuan.mjs [输出目录] [机位名过滤...]
// 默认加载 ?landmarks=devxy（去掉 xiayuan/kuixu 的 GLB，直接渲染 landmarks_extra.js 的程序化源码）。
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve(process.argv[2] || 'test-results/xiayuan-shots');
const filters = process.argv.slice(3);
const base = process.env.XY_URL || 'http://127.0.0.1:4173/';
const season = process.env.XY_SEASON || 'summer';
mkdirSync(outDir, { recursive: true });

// 世界坐标：+X 东、+Z 南、+Y 上，地面约 y=2
export const SHOTS = [
  { id: '01_east_gate', title: '01 东门正面', camPos: [-299, 3.6, 198], lookAt: [-313, 4.4, 194], fov: 54 },
  { id: '02_gate_in', title: '02 东门内侧障景', camPos: [-321, 3.8, 206], lookAt: [-313, 4.2, 194], fov: 58 },
  { id: '03b_east_corridor', title: '03b 东临湖敞廊通浩然亭', camPos: [-298, 7.5, 172], lookAt: [-317, 4.2, 162], fov: 55 },
  { id: '03c_corridor_lake_view', title: '03c 廊内望大明湖', camPos: [-313.5, 3.5, 172], lookAt: [-295, 3.2, 168], fov: 62 },
  { id: '03d_corridor_inside', title: '03d 东北敞廊内景', camPos: [-313.0, 3.5, 160.5], lookAt: [-313.0, 3.5, 184.0], fov: 56 },
  { id: '03e_ne_bend', title: '03e 东北角亭处拐弯', camPos: [-295, 14, 174], lookAt: [-324, 4.5, 154], fov: 54 },
  { id: '04_haoran', title: '04 浩然亭', camPos: [-322.5, 4.6, 162.5], lookAt: [-324, 7.6, 152], fov: 55 },
  { id: '04b_north_wall', title: '04b 北墙水门与浩然亭退让', camPos: [-334, 5.2, 162], lookAt: [-329, 3.8, 150], fov: 56 },
  { id: '04c_north_gate', title: '04c 遐园北门正面', camPos: [-344.5, 4.4, 136], lookAt: [-344.5, 4.2, 151], fov: 54 },
  { id: '04d_nw_wall', title: '04d 西北北墙闭环', camPos: [-405, 12, 134], lookAt: [-404, 3.5, 160], fov: 56 },
  { id: '06_cangbi', title: '06 苍碧亭', camPos: [-347.5, 4.2, 220], lookAt: [-344, 6.2, 232], fov: 55 },
  { id: '07_mingyi', title: '07 明漪舫正面', camPos: [-382.5, 3.9, 217], lookAt: [-387.5, 4.3, 233], fov: 54 },
  { id: '09_yupei_close', title: '09 玉佩桥拱券倒影', camPos: [-388, 2.2, 190], lookAt: [-388, 3.8, 174], fov: 50 },
  { id: '10_yupei', title: '10 玉佩桥荷塘', camPos: [-379, 5.2, 200], lookAt: [-390, 3.8, 176], fov: 55 },
  { id: '11_jinsi', title: '11 金丝榭', camPos: [-386.5, 3.8, 214], lookAt: [-396.5, 4.0, 192], fov: 58 },
  { id: '11b_moon_gate', title: '11b 金丝榭风雅月洞门', camPos: [-394.2, 3.45, 204.5], lookAt: [-403.0, 3.45, 204.5], fov: 58 },
  { id: '11c_bridge_to_gate', title: '11c 平拱桥望风雅洞', camPos: [-384.5, 3.85, 204.5], lookAt: [-403.0, 3.45, 204.5], fov: 56 },
  { id: '13_pond', title: '13 荷塘全景', camPos: [-350, 6.2, 237], lookAt: [-366, 2.8, 214], fov: 58 },
  { id: '15_guoxue', title: '15 国学讲堂', camPos: [-369, 3.8, 162.5], lookAt: [-369, 4.4, 154], fov: 56 },
  { id: '16_kuixu', title: '16 奎虚书藏航拍', camPos: [-392, 55, 232], lookAt: [-444, 5, 173], fov: 50 },
  { id: '90_aerial', title: '90 全园俯视', camPos: [-366, 230, 196.1], lookAt: [-366, 0, 196], fov: 40 },
  { id: '91_oblique', title: '91 全园东南鸟瞰', camPos: [-300, 70, 275], lookAt: [-366, 2, 196], fov: 55 },
];

const shots = filters.length ? SHOTS.filter((s) => filters.some((f) => s.id.includes(f))) : SHOTS;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(base);
await page.waitForFunction(() => !!window.__dmhGame, null, { timeout: 120_000 });
await page.evaluate((targetSeason) => {
  const g = window.__dmhGame;
  g.setSeason?.(targetSeason);
  g.setRenderPaused?.(true);
}, season);
await page.waitForTimeout(1500);

for (const s of shots) {
  const url = await page.evaluate((opt) => {
    const g = window.__dmhGame;
    // 连拍两次，让分块/植被预热
    g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
    return g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
  }, { title: s.title, camPos: s.camPos, lookAt: s.lookAt, fov: s.fov });
  const file = resolve(outDir, `${s.id}.png`);
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log('saved', file);
}

// 东门穿行真实第三人称视角抓拍（验证无相机穿顶黑屏）
if (!filters.length || filters.some((f) => '01b_gate_walk'.includes(f))) {
  await page.evaluate(() => {
    const g = window.__dmhGame;
    g.setInspectPose(-313.0, 2.28, 194.5, -Math.PI / 2, 0.14, 7.5);
    g.setRenderPaused?.(false);
  });
  await page.waitForTimeout(400);
  const gateWalkFile = resolve(outDir, '01b_gate_walk.png');
  await page.screenshot({ path: gateWalkFile });
  console.log('saved', gateWalkFile);
}
await browser.close();
