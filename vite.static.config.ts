import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/**
 * Tek dosyalık sürüm: `pnpm build:html` → dist/Teneffus.html
 * Sunucu kodu tarayıcıda çalışır: node:sqlite yerine sql.js (WebAssembly gömülü), scrypt yerine SHA-256.
 * Görseller, yazı tipleri ve kod tek HTML dosyasına gömülür (scripts/tek-html.mjs).
 */
const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  mode: 'static',
  base: './',
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^\.\/db\.ts$/, replacement: r('./src/server/db.browser.ts') },
      { find: /^sql\.js$/, replacement: r('./node_modules/sql.js/dist/sql-wasm-inline.js') },
    ],
  },
  build: {
    outDir: 'dist/static', emptyOutDir: true,
    assetsInlineLimit: 100_000_000, cssCodeSplit: false, modulePreload: false,
    chunkSizeWarningLimit: 10_000,
    rollupOptions: { input: r('./index.static.html'), output: { codeSplitting: false } },
  },
});
