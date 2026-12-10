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
  return {
    name: 'pack-survey-models',
    apply: 'build',
    async generateBundle() {
      const manifest: { landmarks: Array<{ model: string; gzipModel?: string; enabled?: boolean }> } =
        JSON.parse(await readFile(new URL('landmarks.json', surveyDir), 'utf8'));
      const models = new Set(manifest.landmarks
        .filter((entry) => entry.enabled !== false && /^models\/original\/[\w-]+\.glb$/.test(entry.model))
        .map((entry) => entry.model));
      const packed = new Set<string>();

      await Promise.all(Array.from(models, async (model) => {
        const raw = await readFile(fileURLToPath(new URL(model, surveyDir)));
        const source = await compress(raw);
        if (source.byteLength >= raw.byteLength * 0.9) return;
        packed.add(model);
        this.emitFile({ type: 'asset', fileName: `${outputDir}${model}.gz`, source });
      }));

      for (const entry of manifest.landmarks) {
        if (packed.has(entry.model)) entry.gzipModel = `${entry.model}.gz`;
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
      await Promise.all(
        entries
          .filter((name) => /\.example\.json$/i.test(name))
          .map((name) => unlink(join(distSurveyDir, name)).catch(() => {})),
      );
    },
  };
}
