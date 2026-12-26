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

// 仅在首次打开低频面板、联机、问卦、KTX2 解码或进入棋牌魔方时才按需加载的懒加载块，不抢占首访 SW install 带宽。
const LAZY_OPTIONAL_CHUNK_RE =
  /^assets\/(?:boardHelpers|boardTextures|cardTextures|jungleEngine|mahjongEngine|mahjongTextures|billiardsEngine|.*Table3D|TabletopOverlayHud|huxinThemes|voxelCardGeo|DivinationModal|divination|QuizModal|MultiplayerPanel|ProfilePanel|MatchResultModal|Showcase3D|vendor-peerjs|decodeAsync|vendor-qrcode|basis_transcoder|dijkstra)-[\w-]+\.(?:js|css|wasm)$/;

// 只预缓存首屏运行代码和应用壳，低频弹窗/棋牌与地标模型按需缓存，避免首访并发抢带宽。
export function offlineShell(): Plugin {
  return {
    name: 'offline-shell',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      if (!dir) throw new Error('离线缓存需要构建输出目录');
      const selected = new Set<string>(
        Object.keys(bundle).filter((path) => /\.(js|css|wasm)$/.test(path) && !LAZY_OPTIONAL_CHUNK_RE.test(path)),
      );
      // 补全核心块的全部静态依赖闭包，防止任何被核心块静态 import 的拆分块漏掉而导致离线启动失败
      const queue = Array.from(selected);
      while (queue.length > 0) {
        const key = queue.pop()!;
        const entry = bundle[key];
        if (!entry || entry.type !== 'chunk') continue;
        for (const dep of entry.imports) {
          if (bundle[dep] && !selected.has(dep)) {
            selected.add(dep);
            queue.push(dep);
          }
        }
        const importedCss = (entry as { viteMetadata?: { importedCss?: Set<string> } }).viteMetadata?.importedCss;
        if (importedCss) {
          for (const cssPath of importedCss) {
            if (bundle[cssPath] && !selected.has(cssPath)) {
              selected.add(cssPath);
            }
          }
        }
      }
      const paths = Array.from(selected).sort();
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
