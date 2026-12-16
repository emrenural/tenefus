import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { allergenLabel, severityLabel } from '../shared/allergens.ts';
import { APP_NAME, APP_TAGLINE, type Allergy } from '../shared/types.ts';
import { ClientError } from './api.ts';
import { createAvatar } from '@dicebear/core';
import * as notionists from '@dicebear/notionists';
import { Check, ShieldExclamationPoint, X } from './icons.tsx';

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

export const DemoPill = ({ children = 'Demo' }: { children?: ReactNode }) => <span className="demo-pill" role="note">{children}</span>;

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
  if (!allergies.length) return <span className="strip-none"><Check size={16} /> {none}</span>;
  return <div className="allergy-strip">
    {[...allergies].sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]).map(a =>
      <span key={a.allergen} className={`badge ${a.severity === 'hafif' ? 'warn' : `allergy ${a.severity}`}`}>
        {a.severity === 'hayati' && <ShieldExclamationPoint size={14} />}{allergenLabel(a.allergen)} · {severityLabel(a.severity)}
      </span>)}
  </div>;
}

/* ───────────── Avatar ─────────────
 * Fotoğraf yüklenmemiş öğrenciler için tekrarlanabilir çizim avatar: DiceBear "Notionists" (Zoish, CC0 1.0).
 * Tarayıcıda üretilir; dış sunucuya istek gitmez. Demoda gerçek çocuk fotoğrafı kullanılmaz. */
const AVATAR_BG = ['dcebfb', 'dff3ec', 'ece8fb', 'fdeee2', 'fdf6d8', 'e3f1f8'];
export function Avatar({ seed, photo, size = 96, label }: { seed: string; photo?: string | null; size?: number; label?: string }) {
  const uri = useMemo(() => photo ? null : createAvatar(notionists, { seed, backgroundColor: AVATAR_BG, scale: 110, translateY: 4, beardProbability: 0 }).toDataUri(), [seed, photo]);
  return <img src={photo || uri!} width={size} height={size} className="avatar" alt={label || (photo ? 'Öğrenci fotoğrafı' : 'Öğrenci avatarı')} />;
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
      <div className="spread"><h2 style={{ margin: 0 }}>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Kapat"><X size={18} /></button></div>
      {children}
    </div>
  </div>;
}

export const GENDER_LABEL = { kiz: 'Kız', erkek: 'Erkek' } as const;
