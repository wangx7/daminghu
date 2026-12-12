// 西岸 R13 改动用图：柳岸桥（西南门内）与西南门内眺望
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');

const outDir = resolve('test-results/B_R13_西岸');
mkdirSync(outDir, { recursive: true });
const base = process.env.WS_URL || 'http://127.0.0.1:4173/';

const SHOTS = [
  { id: '01_liuan_from_south', title: '柳岸桥 岸上正面', camPos: [-824, 4.6, 138], lookAt: [-824, 2.0, 110], fov: 55 },
  { id: '02_liuan_side', title: '柳岸桥 侧视（望拱洞与西侧锦鲤水湾倒影）', camPos: [-838, 4.2, 116], lookAt: [-824, 2.2, 116], fov: 58 },
  { id: '03_liuan_air', title: '柳岸桥 低空俯瞰', camPos: [-812, 22, 136], lookAt: [-830, 1.5, 114], fov: 52 },
  { id: '04_from_sw_gate', title: '西南门内望柳岸桥', camPos: [-861, 4.6, 212], lookAt: [-828, 3.0, 180], fov: 62 },
  { id: '05_ouxiang_qu', title: '廊榭曲桥（藕香榭）', camPos: [-800, 16, 168], lookAt: [-812, 1.5, 187], fov: 52 },
  { id: '08_canal_air', title: '通航渠+双桥+进水闸 鸟瞰', camPos: [-812, 44, 92], lookAt: [-838, 1.0, 30], fov: 50 },
  { id: '09_canal_low', title: '湖上望双桥（烟波—湖西—闸）', camPos: [-808, 2.4, 30], lookAt: [-856, 3.0, 30], fov: 62 },
  { id: '10_sluice', title: '进水闸 正面', camPos: [-843, 3.2, 30], lookAt: [-857, 3.4, 30], fov: 50 },
  { id: '11_yanbo_road', title: '环湖道上过烟波桥', camPos: [-822, 4.2, 54], lookAt: [-822, 3.2, 28], fov: 55 },
  { id: '12_huxi_side', title: '湖西桥 侧视（券洞）', camPos: [-826, 3.0, 30], lookAt: [-841, 3.2, 30], fov: 52 },
  { id: '13_yudai_check', title: '对照：玉带桥券洞', camPos: [-440, 4.0, 118], lookAt: [-430, 3.4, 81], fov: 55 },
];

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(base);
await page.waitForFunction(() => !!window.__dmhGame, null, { timeout: 120_000 });
await page.evaluate(() => { window.__dmhGame.setSeason?.('summer'); window.__dmhGame.setRenderPaused?.(true); });
await page.waitForTimeout(1500);
for (const s of SHOTS) {
  const url = await page.evaluate((opt) => {
    const g = window.__dmhGame;
    g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
    return g.captureSceneSnapshot({ ...opt, timeMode: 'noon' });
  }, { title: s.title, camPos: s.camPos, lookAt: s.lookAt, fov: s.fov });
  const file = resolve(outDir, `${s.id}.png`);
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log('saved', file);
}
await browser.close();
