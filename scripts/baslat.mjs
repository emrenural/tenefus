// Tek tıkla başlatma: Teneffus-Mac.command ve Teneffus-Windows.bat bu dosyayı çalıştırır.
// Bağımlılıkları kurar, arayüz derlemesi eskiyse yeniden derler, sunucuyu açar ve tarayıcıyı başlatır.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WIN = process.platform === 'win32';
const PORT = Number(process.env.PORT || 8790);
const APP = `http://127.0.0.1:${PORT}`;
process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const say = m => console.log(`\n▸ ${m}`);
const fail = m => { console.error(`\n✗ ${m}\n`); process.exit(1); };

const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 19)) fail(`Node.js ${process.versions.node} eski. 22.19 ya da daha yeni bir sürüm gerekli: https://nodejs.org (LTS)`);

const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit', shell: WIN }).status === 0;
const has = cmd => spawnSync(cmd, ['--version'], { stdio: 'ignore', shell: WIN }).status === 0;

async function alive() {
  try { const r = await fetch(`${APP}/api/v1/health`, { signal: AbortSignal.timeout(800) }); return r.ok; } catch { return false; }
}
function openBrowser() {
  if (process.env.TENEFFUS_NO_BROWSER) return;
  if (WIN) spawn('cmd', ['/c', 'start', '', APP], { detached: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [APP], { detached: true, stdio: 'ignore' }).unref();
}
function newest(dir) {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return t;
}

if (await alive()) { say(`Teneffüs zaten çalışıyor → ${APP}`); openBrowser(); process.exit(0); }

if (!existsSync('node_modules/.pnpm') && !existsSync('node_modules/vite')) {
  say('İlk açılış: gerekli paketler kuruluyor (bir kez, internet gerekir)…');
  const ok = has('pnpm') ? run('pnpm', ['install', '--frozen-lockfile']) : run('npx', ['--yes', 'pnpm@10', 'install', '--frozen-lockfile']);
  if (!ok) fail('Paketler kurulamadı. İnternet bağlantısını kontrol edip yeniden deneyin.');
}

const built = 'dist/client/index.html';
const src = Math.max(newest('src/web'), newest('src/shared'), newest('public'), statSync('index.html').mtimeMs);
if (!existsSync(built) || statSync(built).mtimeMs < src) {
  say('Arayüz hazırlanıyor…');
  if (!run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'])) fail('Arayüz derlenemedi.');
}

say('Sunucu başlatılıyor…');
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', 'tsx', 'src/server/index.ts'], { stdio: 'inherit', env: { ...process.env, PORT: String(PORT) } });
server.on('exit', code => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.kill(s));

for (let i = 0; i < 60 && !(await alive()); i++) await new Promise(r => setTimeout(r, 250));
say(`Hazır → ${APP}\n  Kapatmak için bu pencereyi kapatın ya da Ctrl+C'ye basın.`);
openBrowser();
