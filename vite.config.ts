import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({mode}) => ({
  server: {
    proxy: {'^/account/': {
      target: loadEnv(mode, process.cwd()).VITE_ACCOUNT_PROXY_TARGET || 'https://pokemon-meest-shared.abiboblf.chatgpt.site',
      changeOrigin: true,
      configure(proxy) { proxy.on('proxyReq', request => request.removeHeader('origin')); },
    }},
  },
  base: '/pokemon-meest-december-2026/',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: {
        purchases: fileURLToPath(new URL('./index.html', import.meta.url)),
        sets: fileURLToPath(new URL('./sets.html', import.meta.url)),
        account: fileURLToPath(new URL('./account.html', import.meta.url)),
      },
    },
  },
}));
