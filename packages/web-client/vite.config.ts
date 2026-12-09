import { offlineShell } from './offlinePlugin';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { packSurveyModels } from './surveyAssetsPlugin';

export default defineConfig({
  base: './',
  plugins: [vue(), packSurveyModels(), offlineShell()],
  server: {
    port: 5173,
    host: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (id.includes('node_modules/three') && !id.endsWith('?url')) return 'vendor-three';
          if (id.includes('node_modules/peerjs')) return 'vendor-peerjs';
          if (id.includes('node_modules/qrcode')) return 'vendor-qrcode';
          if (
            id.includes('node_modules/vue') ||
            id.includes('node_modules/@vue/') ||
            id.includes('node_modules/pinia')
          ) {
            return 'vendor-vue';
          }
          if (id.includes('legacy/osm_data')) return 'data-osm';
          if (id.includes('packages/engine-core/src/legacy/')) return 'world-runtime';
        },
      },
    },
  },
});
