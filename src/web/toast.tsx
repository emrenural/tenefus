import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, Info, X } from 'lucide-react';

export type ToastTone = 'ok' | 'err' | 'info';
interface Item { id: number; text: string; tone: ToastTone }
const listeners = new Set<(t: Item) => void>();
let seq = 0;

/** Sağ üstte kısa bildirim gösterir (ör. "Menü güncellendi"). */
export function toast(text: string, tone: ToastTone = 'ok') { const t = { id: ++seq, text, tone }; for (const fn of listeners) fn(t); }

export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const add = (t: Item) => { setItems(xs => [...xs.slice(-3), t]); setTimeout(() => setItems(xs => xs.filter(x => x.id !== t.id)), t.tone === 'err' ? 5000 : 3000); };
    listeners.add(add); return () => { listeners.delete(add); };
  }, []);
  return <div className="toaster" role="status" aria-live="polite">
    {items.map(t => <div key={t.id} className={`toast ${t.tone}`}>
      {t.tone === 'ok' ? <CircleCheck size={20} aria-hidden /> : t.tone === 'err' ? <CircleX size={20} aria-hidden /> : <Info size={20} aria-hidden />}
      <span>{t.text}</span>
      <button onClick={() => setItems(xs => xs.filter(x => x.id !== t.id))} aria-label="Kapat"><X size={16} /></button>
    </div>)}
  </div>;
}
