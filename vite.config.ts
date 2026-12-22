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
    }, '^/catalog/(cards(?:/lookup)?|rates|quotes/(?:history|baselines))(?:[?]|$)': {
      target: loadEnv(mode, process.cwd()).VITE_CARDS_PROXY_TARGET || 'https://pokemon-meest-shared.abiboblf.chatgpt.site',
      changeOrigin: true,
    }},
  },
  base: '/pokemon-meest-december-2026/',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: {
        home: fileURLToPath(new URL('./index.html', import.meta.url)),
        purchases: fileURLToPath(new URL('./purchases.html', import.meta.url)),
        cards: fileURLToPath(new URL('./cards.html', import.meta.url)),
        sets: fileURLToPath(new URL('./sets.html', import.meta.url)),
        account: fileURLToPath(new URL('./account.html', import.meta.url)),
      },
    },
  },
}));
