// Vite'ın ürettiği dosyaları tek, kendi kendine yeten bir HTML'e gömer: dist/Teneffus.html
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'dist/static';
let html = readFileSync(join(dir, 'index.static.html'), 'utf8');
const read = p => readFileSync(join(dir, p.replace(/^\.?\//, '')), 'utf8');

html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) =>
  `<script type="module">${read(src).replace(/<\/script/gi, '<\\/script')}</script>`);
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) =>
  `<style>${read(href).replace(/<\/style/gi, '<\\/style')}</style>`);

const left = [...html.matchAll(/(?:src|href)="(\.\/|\/)assets\/[^"]+"/g)].map(m => m[0]);
if (left.length) { console.error('Gömülmemiş dosya kaldı:', left); process.exit(1); }
const assets = readdirSync(join(dir, 'assets'));
writeFileSync('dist/Teneffus.html', html);
writeFileSync('Teneffus.html', html); // depoda indirilebilir kopya
console.log(`Teneffus.html ve dist/Teneffus.html hazır (${(html.length / 1024 / 1024).toFixed(2)} MB; ${assets.length} parça gömüldü)`);
