import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import './styles/hud.css';

// 动态注入 public/assets 下的霞鹜文楷子集字体，兼容 GitHub Pages 子路径部署并避免 Vite 静态路径警告
if (typeof document !== 'undefined') {
  const fontStyle = document.createElement('style');
  fontStyle.textContent = `@font-face { font-family: 'WK'; src: url('./assets/LXGWWenKai-Daming.woff2') format('woff2'); font-display: swap; }`;
  document.head.appendChild(fontStyle);
  document.fonts?.load?.("24px 'WK'").catch(() => {});
}

const app = createApp(App);
app.use(createPinia());
app.mount('#app');

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // 忽略本地非 HTTPS 或隐私模式下的 SW 注册失败
    });
  });
}
