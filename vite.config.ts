import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const dir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // pi-ai 的 provider-env.ts 在 Bun 沙箱分支里 require("node:fs").
      // 浏览器永远不触发该分支,此桩只为让打包解析通过。
      { find: /^node:fs$/, replacement: resolve(dir, 'src/stubs/node-fs.ts') },
    ],
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: ['.loca.lt', '.lhr.life'],
    // 同源代理:浏览器直连 anthropic 兼容网关会被 CORS 拦截,
    // 改为请求本地 /__anthropic/*,由 Vite 在服务端转发。
    proxy: {
      '/api/tts': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/__anthropic': {
        // VITE_ANTHROPIC_TARGET 填完整 anthropic 端点（如 https://gateway.example.com/anthropic），
        // 这里取其主机部分作为转发目标（与 src/agent/setup.ts 保持一致）。
        target: (process.env.VITE_ANTHROPIC_TARGET || 'https://your-anthropic-gateway.example.com/anthropic').replace(/\/anthropic\/?$/, ''),
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__anthropic/, ''),
      },
    },
  },
});