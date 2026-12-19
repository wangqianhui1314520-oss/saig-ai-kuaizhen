import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// 构建产物直接写进 app/public/（不清空目录：report.css、import-samples、favicon 保留）。
// 运行时仍由 server.mjs 提供静态服务，双击启动器不需要 Node 构建。
// 前后端分离开发：npm run dev 起前端（5173），API 与静态资源代理到本机后端（8787）；
// 独立部署前端时用 VITE_API_BASE 指向后端，并在后端配 ALLOW_ORIGIN。
const BACKEND = 'http://127.0.0.1:8787';
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/',
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  server: {
    proxy: Object.fromEntries(['/api', '/files', '/engine.js', '/samples.js', '/report.css', '/import-samples', '/favicon.svg']
      .map(p => [p, { target: BACKEND, changeOrigin: true }]))
  },
  build: {
    outDir: '../public',
    emptyOutDir: false,
    target: 'es2020',
    chunkSizeWarningLimit: 1600
  }
});