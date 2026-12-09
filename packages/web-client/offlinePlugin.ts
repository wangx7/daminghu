import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

// 只预缓存运行代码和应用壳，地标模型沿用按需缓存，避免首次安装重复下载整座湖。
export function offlineShell(): Plugin {
  return {
    name: 'offline-shell',
    apply: 'build',
    async writeBundle({ dir }, bundle) {
      if (!dir) throw new Error('离线缓存需要构建输出目录');
      const paths = Object.keys(bundle).filter((path) => /\.(js|css|wasm)$/.test(path)).sort();
      const template = await readFile(new URL('./public/sw.js', import.meta.url), 'utf8');
      const version = createHash('sha256')
        .update(template)
        .update(await readFile(join(dir, 'index.html')))
        .update(JSON.stringify(paths))
        .digest('hex').slice(0, 16);
      const worker = template
        .replace("/* build-version */ '1'", JSON.stringify(version))
        .replace('/* build-assets */ []', JSON.stringify(paths));
      await writeFile(join(dir, 'sw.js'), worker);
    },
  };
}
