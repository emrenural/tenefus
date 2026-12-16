import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { allergenLabel, severityLabel } from '../shared/allergens.ts';
import { APP_NAME, APP_TAGLINE, type Allergy } from '../shared/types.ts';
import { ClientError } from './api.ts';

const TZ = 'Europe/Istanbul';
export const time = (iso?: string | null) => iso ? new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(new Date(iso)) : '—';
export const date = (iso?: string | null) => iso ? new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: TZ }).format(new Date(iso)) : '—';
export const dateTime = (iso?: string | null) => iso ? new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(new Date(iso)) : '—';
export const weekday = (day: string) => new Intl.DateTimeFormat('tr-TR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));
export const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export function Brand({ small }: { small?: boolean }) {
  return <span className="brand">
    <span className="brand-mark" aria-hidden><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M5 16a7 7 0 0 1 14 0" /><circle cx="12" cy="5.5" r="1.8" fill="currentColor" /><path d="M3 20h18" /></svg></span>
    <span className="brand-text"><b>{APP_NAME}</b>{!small && <small>{APP_TAGLINE}</small>}</span>
  </span>;
}

export const DemoPill = ({ children = 'Demo' }: { children?: ReactNode }) => <span className="demo-pill" role="note">● {children}</span>;

export function Loading({ label = 'Yükleniyor…' }: { label?: string }) {
  return <div className="state-box" role="status" aria-live="polite"><span className="spinner" aria-hidden /> {label}</div>;
}
export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  const msg = error instanceof ClientError ? error.message : 'Beklenmeyen bir hata oluştu.';
  return <div className="error-box" role="alert"><strong>{msg}</strong>{onRetry && <button className="btn ghost sm" onClick={onRetry}>Tekrar dene</button>}</div>;
}
export const Empty = ({ children }: { children: ReactNode }) => <div className="state-box empty">{children}</div>;

/** Veri yükler; `refresh` ile yeniden çeker. Bağlam değişince eski yanıt yeni ekranı doldurmaz. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const gen = useRef(0);
  const ref = useRef(load); ref.current = load;
  const refresh = useCallback(async () => {
    const mine = ++gen.current;
    try { const d = await ref.current(); if (mine === gen.current) { setData(d); setError(null); } return d; }
    catch (e) { if (mine === gen.current) setError(e); }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); setError(null); refresh(); }, deps);
  return { data, error, refresh, setData };
}

/** Tek bir eylemi kilitli çalıştırır; ağ hatasında aynı tekrar anahtarı korunur (çift satış olmaz). */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const keys = useRef(new Map<string, string>());
  const run = useCallback(async <T,>(id: string, fn: (key: string) => Promise<T>): Promise<T | undefined> => {
    if (!keys.current.has(id)) keys.current.set(id, crypto.randomUUID());
    setBusy(true); setError(null);
    try { const out = await fn(keys.current.get(id)!); keys.current.delete(id); return out; }
    catch (e) { if (!(e instanceof ClientError && e.code === 'AG_HATASI')) keys.current.delete(id); setError(e); }
    finally { setBusy(false); }
  }, []);
  return { busy, error, setError, run };
}

const sevOrder = { hayati: 0, ciddi: 1, hafif: 2 } as const;
export function AllergyChips({ allergies, none = 'Bilinen alerji yok' }: { allergies: Allergy[]; none?: ReactNode }) {
  if (!allergies.length) return <span className="strip-none">✓ {none}</span>;
  return <div className="allergy-strip">
    {[...allergies].sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]).map(a =>
      <span key={a.allergen} className={`badge ${a.severity === 'hafif' ? 'warn' : `allergy ${a.severity}`}`}>
        {a.severity === 'hayati' && '⚠ '}{allergenLabel(a.allergen)} · {severityLabel(a.severity)}
      </span>)}
  </div>;
}

/* ───────────── Avatar ─────────────
 * Demo öğrencileri için tekrarlanabilir çizim avatar. Gerçek fotoğraf yüklenince o gösterilir.
 * Demoda gerçek çocuk fotoğrafı kullanılmaz. */
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
const BG = ['#dcebfb', '#dff3ec', '#ece8fb', '#fdeee2', '#fdf6d8', '#e3f1f8'];
const SKIN = ['#f6d7bd', '#eec39f', '#d9a57c', '#b97f57', '#8d5a3b'];
const HAIR = ['#2b1d14', '#4a2f1e', '#7a4b26', '#a8702f', '#c9973f', '#1b1b1f'];
const SHIRT = ['#7fa9dc', '#8fcfb4', '#b6a7e8', '#f0b58f', '#e9cf6e'];
export function Avatar({ seed, photo, size = 96, label }: { seed: string; photo?: string | null; size?: number; label?: string }) {
  const svg = useMemo(() => {
    const h = hash(seed);
    const bg = BG[h % BG.length], skin = SKIN[(h >>> 3) % SKIN.length], hair = HAIR[(h >>> 6) % HAIR.length], style = (h >>> 9) % 3, glasses = (h >>> 12) % 5 === 0, shirt = SHIRT[(h >>> 15) % SHIRT.length];
    const eye = (x: number) => <g><ellipse cx={x} cy="51" rx="3.4" ry="3.8" fill="#fff" /><circle cx={x} cy="51.6" r="2.3" fill="#1b2638" /><circle cx={x + .8} cy="50.6" r=".7" fill="#fff" /></g>;
    return <svg viewBox="0 0 100 100" width={size} height={size} className="avatar" role="img" aria-label={label || 'Öğrenci avatarı'}>
      <rect width="100" height="100" fill={bg} />
      {style === 1 && <path d="M24 46 Q22 86 32 92 L68 92 Q78 86 76 46 Q76 18 50 18 Q24 18 24 46 Z" fill={hair} />}
      <path d="M22 100 Q24 76 50 74 Q76 76 78 100 Z" fill={shirt} />
      <rect x="43" y="64" width="14" height="13" rx="5" fill={skin} />
      <ellipse cx="50" cy="50" rx="20" ry="22" fill={skin} stroke="rgb(0 0 0 / .08)" />
      {style === 0 && <path d="M29 48 Q27 24 50 23 Q73 24 71 48 Q69 36 60 33 Q52 39 40 35 Q31 38 29 48 Z" fill={hair} />}
      {style === 1 && <path d="M30 46 Q30 26 50 26 Q70 26 70 46 Q66 34 50 34 Q34 34 30 46 Z" fill={hair} />}
      {style === 2 && <g fill={hair}><circle cx="50" cy="27" r="10" /><path d="M30 44 Q30 28 50 28 Q70 28 70 44 Q60 36 50 36 Q40 36 30 44 Z" /></g>}
      {eye(42)}{eye(58)}
      {glasses && <g fill="none" stroke="#1b2638" strokeWidth="1.5"><circle cx="42" cy="51" r="6.2" /><circle cx="58" cy="51" r="6.2" /><path d="M48.2 51h3.6" /></g>}
      <path d="M44 61 Q50 65.5 56 61" stroke="#5a2a20" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="36" cy="58" r="3" fill="#f28c80" opacity=".35" /><circle cx="64" cy="58" r="3" fill="#f28c80" opacity=".35" />
    </svg>;
  }, [seed, size, label]);
  if (photo) return <img src={photo} width={size} height={size} className="avatar" alt={label || 'Öğrenci fotoğrafı'} />;
  return svg;
}

/** Fotoğrafı tarayıcıda 320 px'e küçültür; sunucuya küçük bir JPEG gider. */
export async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const side = Math.min(img.width, img.height), c = document.createElement('canvas');
    c.width = c.height = 320;
    c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="modal-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><h2>{title}</h2>{children}</div>
  </div>;
}

export function Drawer({ title, children, onClose }: { title: ReactNode; children: ReactNode; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return <div className="drawer-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="drawer" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
      <div className="spread"><h2 style={{ margin: 0 }}>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Kapat">✕</button></div>
      {children}
    </div>
  </div>;
}

export const GENDER_LABEL = { kiz: 'Kız', erkek: 'Erkek' } as const;
