import { initBrowserDb, persist, wipe } from '../server/db.browser.ts';
import { Store } from '../server/store.ts';
import { createApp } from '../server/app.ts';
import { setInBrowserServer } from './api.ts';
import { mount } from './mount.tsx';

/**
 * Tek HTML sürümünün girişi. Sunucu kodunun aynısı (kurallar, alerji denetimi, yetkiler) tarayıcının içinde çalışır;
 * istekler ağa gitmez. Oturum anahtarı ve veritabanı bu tarayıcıda saklanır.
 */
const SESSION = 'tenefus-oturum';

async function boot() {
  await initBrowserDb();
  const store = new Store();
  await persist();
  const app = createApp(store, { headerSession: true });
  setInBrowserServer(async (path, init) => {
    const headers = new Headers(init.headers);
    const sid = localStorage.getItem(SESSION);
    if (sid) headers.set('X-Session', sid);
    const res = await app.fetch(new Request(`http://tenefus.yerel/api/v1${path}`, { ...init, headers }));
    const set = res.headers.get('X-Set-Session');
    if (set !== null) { if (set) localStorage.setItem(SESSION, set); else localStorage.removeItem(SESSION); }
    await persist();
    return res;
  }, async () => {
    await wipe();
    localStorage.removeItem(SESSION);
    location.hash = '#/';
    location.reload();
  });
  mount();
}

boot().catch(e => {
  console.error(e);
  const root = document.getElementById('root');
  if (root) root.innerHTML = '<div style="font:16px system-ui;max-width:520px;margin:15vh auto;padding:0 20px"><h1>Teneffüs açılamadı</h1>'
    + '<p>Tarayıcı bu sayfanın veritabanını başlatamadı. Chrome, Edge ya da Firefox\'un güncel sürümüyle açmayı deneyin.</p></div>';
});
