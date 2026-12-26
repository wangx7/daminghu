import { readFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import type { Plugin } from 'vite';

const compress = promisify(gzip);
const surveyDir = new URL('./public/assets/survey/', import.meta.url);
const outputDir = 'assets/survey/';

export function packSurveyModels(): Plugin {
  const packedModels = new Set<string>();
  return {
    name: 'pack-survey-models',
    apply: 'build',
    async generateBundle() {
      packedModels.clear();
      const manifest: { landmarks: Array<{ model: string; gzipModel?: string; enabled?: boolean }> } =
        JSON.parse(await readFile(new URL('landmarks.json', surveyDir), 'utf8'));
      const models = new Set(manifest.landmarks
        .filter((entry) => entry.enabled !== false && /^models\/original\/[\w-]+\.glb$/.test(entry.model))
        .map((entry) => entry.model));

      await Promise.all(Array.from(models, async (model) => {
        const raw = await readFile(fileURLToPath(new URL(model, surveyDir)));
        const source = await compress(raw);
        if (source.byteLength >= raw.byteLength * 0.9) return;
        packedModels.add(model);
        this.emitFile({ type: 'asset', fileName: `${outputDir}${model}.gz`, source });
      }));

      for (const entry of manifest.landmarks) {
        if (packedModels.has(entry.model)) entry.gzipModel = `${entry.model}.gz`;
      }
      this.emitFile({
        type: 'asset',
        fileName: `${outputDir}landmarks.json`,
        source: JSON.stringify(manifest),
      });
    },
    async writeBundle({ dir }) {
      if (!dir) return;
      const distSurveyDir = join(dir, outputDir);
      const entries = await readdir(distSurveyDir).catch(() => []);
      await Promise.all([
        // 清理样例模板与仅供单测使用的 landmarks.original.json，避免冗余文件进入生产包
        ...entries
          .filter((name) => /\.example\.json$/i.test(name) || name === 'landmarks.original.json')
          .map((name) => unlink(join(distSurveyDir, name)).catch(() => {})),
        // 已成功生成 .glb.gz 的模型删除未压缩原始 .glb（es2022 浏览器原生支持 DecompressionStream，立省 ~21.6MB）
        ...Array.from(packedModels, (model) => unlink(join(distSurveyDir, model)).catch(() => {})),
      ]);
    },
  };
}
