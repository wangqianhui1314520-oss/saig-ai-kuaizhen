import { createRoot } from 'react-dom/client';
import './index.css';

/* 引擎与样例先以经典脚本载入（与旧版同一份 /engine.js、/samples.js），再动态挂载 React。
 * 注意：不能在本文件静态 import lib/engine —— 那会让 K = window.KZ 在脚本加载前求值。 */
function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('加载失败：' + src));
    document.head.appendChild(s);
  });
}

(async () => {
  const base = ((import.meta as any).env?.VITE_API_BASE || '').replace(/\/+$/, '');
  await loadScript(base + '/engine.js');
  await loadScript(base + '/samples.js');
  const { default: App } = await import('./App');
  createRoot(document.getElementById('root')!).render(<App />);
})().catch(err => {
  document.getElementById('root')!.innerHTML =
    '<div style="padding:40px;font-family:sans-serif">页面加载失败：' + String(err && err.message || err) + '<br>请用启动器打开（node server.mjs）。</div>';
});