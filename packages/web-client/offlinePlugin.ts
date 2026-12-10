import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const STATIC_CORE_FILES = [
  'index.html',
  'manifest.webmanifest',
  'assets/LXGWWenKai-Daming.woff2',
  'icons/favicon.svg',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
] as const;

// 仅在首次打开低频面板或进入棋牌魔方时才按需加载的懒加载块，不抢占首访 SW install 带宽。
const LAZY_OPTIONAL_CHUNK_RE =
  /^assets\/(?:boardgames|billiardsEngine|.*Table3D|TabletopOverlayHud|DivinationModal|QuizModal|MultiplayerPanel|ProfilePanel|MatchResultModal|Showcase3D|vendor-peerjs|vendor-qrcode|dijkstra)-[\w-]+\.(?:js|css)$/;

// 只预缓存首屏运行代码和应用壳，低频弹窗/棋牌与地标模型按需缓存，避免首访并发抢带宽。
export function offlineShell(): Plugin {
  return {
    name: 'offline-shell',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      if (!dir) throw new Error('离线缓存需要构建输出目录');
      const paths = Object.keys(bundle)
        .filter((path) => /\.(js|css|wasm)$/.test(path) && !LAZY_OPTIONAL_CHUNK_RE.test(path))
        .sort();
      const template = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
      const versionMarker = "/* build-version */ '1'";
      const assetsMarker = '/* build-assets */ []';
      if (!template.includes(versionMarker) || !template.includes(assetsMarker)) {
        throw new Error('public/sw.js 缺少构建注入占位符（build-version / build-assets）');
      }

      const hash = createHash('sha256').update(template).update(JSON.stringify(paths));
      for (const rel of STATIC_CORE_FILES) {
        hash.update(rel);
        hash.update(await readFile(join(dir, rel)));
      }
      const version = hash.digest('hex').slice(0, 16);
      const worker = template
        .replace(versionMarker, JSON.stringify(version))
        .replace(assetsMarker, JSON.stringify(paths));
      await writeFile(join(dir, 'sw.js'), worker);
    },
  };
}
