import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

// scripts/run-tests.mjs 以仓库根目录作为 cwd 启动测试
const rootDir = resolve(process.cwd());

function listSources(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listSources(full, exts));
    else if (exts.some((ext) => name.endsWith(ext))) out.push(full);
  }
  return out;
}

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function rel(file: string): string {
  return relative(rootDir, file).split('\\').join('/');
}

const BROWSER_GLOBALS = /\b(window|document|localStorage|sessionStorage)\b/;

// 存量直接依赖 DOM/BOM 的 engine-core 文件（迁移至 PlatformAdapter 前的冻结白名单）。
// 禁止新增条目；迁移完成的文件应从此处删除。
const LEGACY_DOM_ALLOWLIST = new Set([
  'packages/engine-core/src/DamingLakeGame.ts',
  'packages/engine-core/src/chaoranFireworks.ts',
  'packages/engine-core/src/daoistVoice.ts',
  'packages/engine-core/src/dingdangAudio.ts',
  'packages/engine-core/src/fortuneNpc.ts',
  'packages/engine-core/src/minimapRenderer.ts',
  'packages/engine-core/src/overheadChatBubble.ts',
  'packages/engine-core/src/platformAdapter.ts',
  'packages/engine-core/src/boardgames/huxinMagicCube.ts',
  'packages/engine-core/src/boardgames/huxinThemes.ts',
  'packages/engine-core/src/boardgames/tabletop3d/gomokuTable3D.ts',
  'packages/engine-core/src/boardgames/tabletop3d/tileTextures.ts',
]);

test('architecture: shared package stays platform-free and independent of other packages', () => {
  for (const file of listSources(join(rootDir, 'packages/shared/src'), ['.ts'])) {
    const code = stripComments(readFileSync(file, 'utf8'));
    assert.ok(!BROWSER_GLOBALS.test(code), `${rel(file)} must not touch window/document/storage`);
    assert.ok(!/@daminghu\/(engine-core|web-client)|from\s+['"]three['"]/.test(code), `${rel(file)} must not import engine-core/web-client/three`);
  }
});

test('architecture: engine-core never imports the web UI layer and never touches web storage', () => {
  for (const file of listSources(join(rootDir, 'packages/engine-core/src'), ['.ts', '.js'])) {
    const code = stripComments(readFileSync(file, 'utf8'));
    assert.ok(!/@daminghu\/web-client|from\s+['"](vue|pinia)['"]/.test(code), `${rel(file)} must not import web-client/vue/pinia`);
    assert.ok(!/\b(localStorage|sessionStorage)\b/.test(code), `${rel(file)} must not use localStorage/sessionStorage; persist via web-client`);
  }
});

test('architecture: new engine-core TypeScript modules go through PlatformAdapter instead of window/document', () => {
  const offenders: string[] = [];
  for (const file of listSources(join(rootDir, 'packages/engine-core/src'), ['.ts'])) {
    const path = rel(file);
    if (path.includes('/legacy/') || path.endsWith('.d.ts')) continue;
    if (LEGACY_DOM_ALLOWLIST.has(path)) continue;
    if (BROWSER_GLOBALS.test(stripComments(readFileSync(file, 'utf8')))) offenders.push(path);
  }
  assert.deepEqual(offenders, [], `use PlatformAdapter instead of direct DOM/BOM access: ${offenders.join(', ')}`);
});

test('architecture: web-client accesses localStorage only through utils/storage', () => {
  for (const file of listSources(join(rootDir, 'packages/web-client/src'), ['.ts', '.vue'])) {
    const path = rel(file);
    if (path === 'packages/web-client/src/utils/storage.ts') continue;
    assert.ok(!/\b(localStorage|sessionStorage)\b/.test(stripComments(readFileSync(file, 'utf8'))), `${path} must use utils/storage`);
  }
});
