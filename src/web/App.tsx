import { useEffect, useState } from 'react';
import type { Session } from '../shared/types.ts';
import { loadSession, onSession } from './api.ts';
import { Link, match, navigate, usePath } from './router.tsx';
import { Toaster } from './toast.tsx';
import { Loading } from './ui.tsx';
import { Home } from './pages/Home.tsx';
import { Login } from './pages/Login.tsx';
import { ParentHome, ChildPage, AddChild } from './pages/Parent.tsx';
import { ParentForm } from './pages/ParentForm.tsx';
import { StudentMe } from './pages/StudentMe.tsx';
import { Panel } from './pages/Panel.tsx';
import { DonorHome } from './pages/Support.tsx';

export const homeFor = (s: Session) => s.role === 'veli' ? '/veli' : s.role === 'ogrenci' ? '/ogrenci' : s.role === 'bagisci' ? '/bagis' : s.role === 'kantinci' ? '/panel/kasa' : '/panel';

export function App() {
  const path = usePath();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => { const off = onSession(setSession); loadSession().catch(() => setSession(null)); return off; }, []);

  const needs = path.startsWith('/veli') ? 'veli' : path.startsWith('/ogrenci') ? 'ogrenci' : path.startsWith('/bagis') ? 'bagisci' : path.startsWith('/panel') ? 'staff' : null;
  const ok = !needs || (session && (needs === 'staff' ? ['admin', 'okul', 'kantinci'].includes(session.role) : session.role === needs));
  useEffect(() => {
    if (session === undefined) return;
    if (needs && !ok) navigate(session ? homeFor(session) : `/giris?rol=${needs === 'staff' ? 'personel' : needs}`, true);
  }, [session, needs, ok]);

  if (session === undefined || (needs && !ok)) return <Loading />;
  let page;
  let m;
  if (path === '/') page = <Home session={session} />;
  else if (path === '/giris') page = <Login />;
  else if (path === '/veli') page = <ParentHome session={session!} />;
  else if (path === '/veli/ekle') page = <AddChild session={session!} />;
  else if ((m = match('/veli/cocuk/:id/form', path))) page = <ParentForm session={session!} id={m.id} />;
  else if ((m = match('/veli/cocuk/:id', path))) page = <ChildPage session={session!} id={m.id} />;
  else if (path === '/ogrenci') page = <StudentMe session={session!} />;
  else if (path === '/bagis') page = <DonorHome session={session!} />;
  else if (path === '/panel' || (m = match('/panel/:section', path))) page = <Panel session={session!} section={m?.section || ''} />;
  else page = <div className="page narrow"><h1>Sayfa bulunamadı</h1><Link to="/">Ana sayfaya dön</Link></div>;
  return <>{page}<Toaster /></>;
}
