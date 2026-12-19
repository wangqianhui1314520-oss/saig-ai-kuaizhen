import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// 构建产物直接写进 app/public/（不清空目录：report.css、import-samples、favicon 保留）。
// 运行时仍由 server.mjs 提供静态服务，双击启动器不需要 Node 构建。
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: '/',
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  build: {
    outDir: '../public',
    emptyOutDir: false,
    target: 'es2020',
    chunkSizeWarningLimit: 1600
  }
});