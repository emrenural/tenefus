import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createApp } from './app.ts';
import { Store } from './store.ts';

const store = new Store();
const app = createApp(store);

// Üretim derlemesi (pnpm build) varsa arayüzü de aynı porttan sunar.
app.use('/*', serveStatic({ root: './dist/client' }));
app.get('*', serveStatic({ path: './dist/client/index.html' }));

const port = Number(process.env.PORT || 8790);
serve({ fetch: app.fetch, port, hostname: '127.0.0.1' }, () => console.log(`API hazır → http://127.0.0.1:${port}`));
