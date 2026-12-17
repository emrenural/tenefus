import { useEffect, useState, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const EVENT = 'kantin:navigate';
/**
 * Tek dosyalık sürümde (çift tıklayıp açılan HTML) adres çubuğunda sunucu yolu yoktur;
 * yönlendirme `#/panel` gibi adresin # kısmıyla yapılır.
 */
export const HASH = import.meta.env.MODE === 'static' || location.protocol === 'file:';

function current() {
  if (!HASH) return { path: location.pathname, search: location.search };
  const h = location.hash.replace(/^#/, '') || '/';
  const q = h.indexOf('?');
  return q < 0 ? { path: h, search: '' } : { path: h.slice(0, q) || '/', search: h.slice(q) };
}
export const hrefOf = (to: string) => (HASH ? `#${to}` : to);
/** Sayfa yenilemeden adresi değiştirir (geçmişe kayıt eklemeden). */
export function replaceUrl(to: string) { history.replaceState(null, '', hrefOf(to)); }
/** Adresteki sorgu parametreleri (`?rol=veli`). */
export const searchParams = () => new URLSearchParams(current().search);

export function navigate(to: string, replace = false) {
  if (replace) history.replaceState(null, '', hrefOf(to)); else history.pushState(null, '', hrefOf(to));
  window.dispatchEvent(new Event(EVENT));
  window.scrollTo(0, 0);
}

export function usePath() {
  const [path, setPath] = useState(() => current().path);
  useEffect(() => {
    const update = () => setPath(current().path);
    window.addEventListener('popstate', update);
    window.addEventListener('hashchange', update);
    window.addEventListener(EVENT, update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('hashchange', update); window.removeEventListener(EVENT, update); };
  }, []);
  return path;
}

/** `/orders/:id` gibi basit kalıpları eşler. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean), a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) out[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return out;
}

export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || rest.target) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={hrefOf(to)} onClick={handle} {...rest} />;
}
