import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './styles/tokens.css';
import './styles/hud.css';
import { readSessionStorage, writeSessionStorage } from './utils/storage';

// 字体声明已统一在 index.html 注入，这里仅触发预加载避免重复 @font-face 定义
if (typeof document !== 'undefined') {
  document.fonts?.load?.("24px 'WK'").catch(() => {});
}

// iOS Safari 会忽略 user-scalable=no：多指捏合会放大整页，导致右侧 HUD 被挤出视口且无法缩回
if (typeof document !== 'undefined') {
  for (const evt of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
  }
  const resetScroll = () => {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  };
  window.visualViewport?.addEventListener('resize', resetScroll);
}

const app = createApp(App);
app.use(createPinia());
app.mount('#app');

// 发版后旧页面请求失效懒加载 chunk 时自动单次刷新恢复，避免弹窗点击无响应
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    const key = 'daminghu_preload_reload_at';
    const last = Number(readSessionStorage(key) || '0');
    const now = Date.now();
    if (now - last > 15_000) {
      writeSessionStorage(key, String(now));
      window.location.reload();
    }
  });
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 忽略本地非 HTTPS 或隐私模式下的 SW 注册失败
    });
  });
}
