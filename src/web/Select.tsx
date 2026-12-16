import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface Option<T extends string> { value: T; label: string; hint?: string; icon?: ReactNode }

interface Props<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly Option<T>[];
  /** Değer seçeneklerde yoksa gösterilen metin (ör. "Okul seçin"). */
  placeholder?: string;
  /** Görünür etiket yoksa ekran okuyucu için ad. */
  ariaLabel?: string;
  disabled?: boolean;
  /** Başlıktaki yuvarlak okul seçici gibi kompakt görünüm. */
  variant?: 'field' | 'pill';
  /** Önde gösterilecek simge (yalnızca pill). */
  leading?: ReactNode;
  /** Seçenek sayısı bunu geçerse arama kutusu çıkar. */
  searchFrom?: number;
}

const norm = (s: string) => s.toLocaleLowerCase('tr');

/**
 * Tasarıma uygun açılır liste. Yerel <select> yerine kullanılır.
 * Liste gövdeye taşınır (portal); modal ve çekmecelerin kaydırma alanında kesilmez.
 * Klavye: ↑ ↓ Home End ile gezin, Enter/Boşluk ile seç, Esc ile kapat, harf yazarak atla.
 */
export function Select<T extends string>({ value, onChange, options, placeholder = 'Seçin', ariaLabel, disabled, variant = 'field', leading, searchFrom = 8 }: Props<T>) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [q, setQ] = useState('');
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const typed = useRef({ text: '', at: 0 });

  const searchable = options.length > searchFrom;
  const shown = useMemo(() => (q ? options.filter(o => norm(`${o.label} ${o.hint ?? ''}`).includes(norm(q))) : options), [options, q]);
  const current = options.find(o => o.value === value);

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(r.width, variant === 'pill' ? 240 : 180);
    const left = Math.min(r.left, innerWidth - width - 8);
    const below = innerHeight - r.bottom - 12, above = r.top - 12;
    const want = Math.min(340, options.length * 48 + (searchable ? 60 : 0) + 12);
    setPos(below >= Math.min(want, 220) || below >= above
      ? { left, width, top: r.bottom + 6, maxHeight: Math.min(340, below) }
      : { left, width, bottom: innerHeight - r.top + 6, maxHeight: Math.min(340, above) });
  }, [options.length, searchable, variant]);

  const openList = () => {
    if (disabled) return;
    const i = shown.findIndex(o => o.value === value);
    setActive(i < 0 ? 0 : i); setQ(''); place(); setOpen(true);
  };
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  const pick = (o: Option<T> | undefined) => { if (!o) return; if (o.value !== value) onChange(o.value); close(); };

  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    // Etiket metnine tıklamak da düğmeye tıklamak sayılır; orada kapatıp yeniden açmayalım.
    const outside = (e: MouseEvent) => { const t = e.target as Node; const host = btn.current?.closest('label') ?? btn.current; if (!host?.contains(t) && !pop.current?.contains(t)) close(false); };
    const reflow = () => place();
    document.addEventListener('mousedown', outside);
    addEventListener('resize', reflow); addEventListener('scroll', reflow, true);
    if (searchable) setTimeout(() => search.current?.focus(), 0);
    return () => { document.removeEventListener('mousedown', outside); removeEventListener('resize', reflow); removeEventListener('scroll', reflow, true); };
  }, [open, place, searchable]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' }); }, [active, open]);
  useEffect(() => { setActive(0); }, [q]);

  const onKey = (e: KeyboardEvent) => {
    const last = shown.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openList(); }
      return;
    }
    const move = (i: number) => { e.preventDefault(); setActive(Math.max(0, Math.min(last, i))); };
    if (e.key === 'ArrowDown') move(active + 1);
    else if (e.key === 'ArrowUp') move(active - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(last);
    else if (e.key === 'Enter' || (e.key === ' ' && !searchable)) { e.preventDefault(); pick(shown[active]); }
    // Modal/çekmece de Esc dinliyor: yalnızca listeyi kapat.
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (!searchable && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
      const now = Date.now(), t = typed.current;
      t.text = now - t.at > 700 ? e.key : t.text + e.key; t.at = now;
      const from = t.text.length === 1 ? active + 1 : active;
      const hit = [...shown.slice(from), ...shown.slice(0, from)].find(o => norm(o.label).startsWith(norm(t.text)));
      if (hit) setActive(shown.indexOf(hit));
    }
  };

  const activeId = open && shown[active] ? `${id}-o${active}` : undefined;
  return <>
    <button ref={btn} type="button" role="combobox" className={`select-btn ${variant} ${open ? 'open' : ''} ${current ? '' : 'empty'}`}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${id}-list` : undefined} aria-activedescendant={searchable ? undefined : activeId}
      aria-label={ariaLabel} disabled={disabled} onClick={() => (open ? close() : openList())} onKeyDown={onKey}>
      {leading && <span className="select-lead" aria-hidden>{leading}</span>}
      {current?.icon && <span className="select-icon" aria-hidden>{current.icon}</span>}
      <span className="select-value">{current ? current.label : placeholder}</span>
      <ChevronDown size={18} className="select-chev" aria-hidden />
    </button>
    {open && pos && createPortal(
      <div ref={pop} className="select-pop" style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}>
        {searchable && <div className="select-search"><Search size={16} aria-hidden />
          <input ref={search} value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder="Ara…" aria-label="Seçeneklerde ara"
            role="combobox" aria-expanded aria-controls={`${id}-list`} aria-activedescendant={activeId} aria-autocomplete="list" /></div>}
        <ul ref={list} id={`${id}-list`} role="listbox" aria-label={ariaLabel}>
          {!shown.length && <li className="select-none">Sonuç yok</li>}
          {shown.map((o, i) => <li key={o.value || '∅'} id={`${id}-o${i}`} data-i={i} role="option" aria-selected={o.value === value}
            className={`${i === active ? 'active' : ''} ${o.value === value ? 'selected' : ''}`}
            onMouseMove={() => i !== active && setActive(i)} onMouseDown={e => e.preventDefault()} onClick={() => pick(o)}>
            {o.icon && <span className="select-icon" aria-hidden>{o.icon}</span>}
            <span className="select-text"><span>{o.label}</span>{o.hint && <small>{o.hint}</small>}</span>
            {o.value === value && <Check size={16} className="select-check" aria-hidden />}
          </li>)}
        </ul>
      </div>, document.body)}
  </>;
}
