import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/pokemon-meest-december-2026/',
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: {
        purchases: fileURLToPath(new URL('./index.html', import.meta.url)),
        sets: fileURLToPath(new URL('./sets.html', import.meta.url)),
      },
    },
  },
});
