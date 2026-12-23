import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import setProductArt from './src/data/set-product-art.json' with { type: 'json' };

const recoverCatalog = readFileSync(new URL('./scripts/recover-catalog.js', import.meta.url), 'utf8');

export default defineConfig(({mode, command}) => {
  if (command === 'build') {
    for (const {file} of Object.values(setProductArt)) {
      if (!/^[a-z\d_-]+\.webp$/.test(file) || !existsSync(new URL('./public/photos/set-covers/' + file, import.meta.url))) {
        throw new Error('Missing set product artwork: ' + file);
      }
    }
  }
  return {
    server: {
      proxy: {'^/account/': {
        target: loadEnv(mode, process.cwd()).VITE_ACCOUNT_PROXY_TARGET || 'https://api-production-aa2e4444.up.railway.app',
        changeOrigin: true,
        configure(proxy) { proxy.on('proxyReq', request => request.removeHeader('origin')); },
      }, '^/catalog/(cards(?:/lookup)?|rates|quotes/(?:history|baselines))(?:[?]|$)': {
        target: loadEnv(mode, process.cwd()).VITE_CARDS_PROXY_TARGET || 'https://api-production-aa2e4444.up.railway.app',
        changeOrigin: true,
      }},
    },
    base: '/pokemon-meest-december-2026/',
    define: {'import.meta.env.VITE_CATALOG_REVISION': JSON.stringify(process.env.GITHUB_SHA?.slice(0, 12) || '')},
    plugins: [react(), tailwindcss(), {
      name: 'catalog-startup',
      transformIndexHtml(_html, {path}) {
        if (!/\/(cards|sets|naruto|account)\.html$/.test(path)) return [];
        return [{tag: 'script', children: recoverCatalog, injectTo: 'head-prepend'}];
      },
    }],
    build: {
      rolldownOptions: {
        input: {
          home: fileURLToPath(new URL('./index.html', import.meta.url)),
          purchases: fileURLToPath(new URL('./purchases.html', import.meta.url)),
          naruto: fileURLToPath(new URL('./naruto.html', import.meta.url)),
          cards: fileURLToPath(new URL('./cards.html', import.meta.url)),
          sets: fileURLToPath(new URL('./sets.html', import.meta.url)),
          collection: fileURLToPath(new URL('./collection.html', import.meta.url)),
          account: fileURLToPath(new URL('./account.html', import.meta.url)),
        },
      },
    },
  };
});
