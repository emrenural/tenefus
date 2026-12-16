import { useState } from 'react';
import { BadgeCheck, Pencil, Plus, Search, Sparkles, X } from 'lucide-react';
import { ALLERGENS, allergenLabel, type AllergenId } from '../../../shared/allergens.ts';
import { tl, type Product } from '../../../shared/types.ts';
import { get, send } from '../../api.ts';
import { toast } from '../../toast.tsx';
import { Empty, ErrorBox, Loading, dateTime, useAction, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';

const EMPTY = { name: '', category: 'Paketli', price: 0, emoji: '🍽️', barcode: '', ingredients: '', allergens: [] as AllergenId[], traces: [] as AllergenId[], verified: false, active: true, stock: null as number | null, lowAt: 5 };
const EMOJIS = ['🥪', '🥐', '🥯', '🧀', '🥜', '🐟', '🧁', '🍮', '🍫', '🌰', '🍿', '🥨', '🍎', '🍌', '🍊', '🥚', '💧', '🥛', '🍹', '🍵', '🍓', '🍽️'];

export function Products({ ctx }: { ctx: Ctx }) {
  const canEdit = ctx.session.role !== 'okul';
  const list = useLoad(() => get<Product[]>(`/products?${ctx.q}&all=1`), [ctx.schoolId]);
  const [edit, setEdit] = useState<(typeof EMPTY & { id?: string }) | null>(null);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<'hepsi' | 'dogrulanmamis' | 'pasif'>('hepsi');
  const rows = (list.data || []).filter(p => p.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))
    && (only === 'hepsi' ? true : only === 'dogrulanmamis' ? !p.verified && p.active : !p.active));
  const unverified = (list.data || []).filter(p => !p.verified && p.active).length;

  return <>
    {unverified > 0 && <div className="warn-box"><b>{unverified} ürünün içeriği doğrulanmadı.</b> Bu ürünler alerjisi olan öğrencilere yalnızca uyarıyla satılır. Paketin üzerindeki içerik listesiyle karşılaştırıp onaylayın.</div>}
    <div className="toolbar">
      <div className="search"><Search size={18} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün ara" aria-label="Ürün ara" /></div>
      {(['hepsi', 'dogrulanmamis', 'pasif'] as const).map(k => <button key={k} className={`chip ${only === k ? 'on' : ''}`} onClick={() => setOnly(k)}>{k === 'hepsi' ? 'Tümü' : k === 'dogrulanmamis' ? 'Doğrulanmamış' : 'Satışta değil'}</button>)}
      {canEdit && <button className="btn primary" onClick={() => setEdit({ ...EMPTY })}><Plus size={18} /> Ürün ekle</button>}
    </div>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !rows.length ? <Empty>Ürün yok.</Empty> :
      <div className="table-wrap"><table>
        <thead><tr><th>Ürün</th><th>İçerir</th><th>Eser miktar</th><th>Doğrulama</th><th className="num">Stok</th><th className="num">Fiyat</th>{canEdit && <th />}</tr></thead>
        <tbody>{rows.map(p => <tr key={p.id} style={p.active ? undefined : { opacity: .5 }}>
          <td><span style={{ fontSize: 22, marginRight: 8 }} aria-hidden>{p.emoji}</span><b>{p.name}</b><div className="small muted">{p.category}{!p.active && ' · satışta değil'}</div></td>
          <td>{p.allergens.length ? <div className="row" style={{ gap: 4 }}>{p.allergens.map(a => <span key={a} className="badge allergy">{allergenLabel(a)}</span>)}</div> : <span className="muted small">—</span>}</td>
          <td>{p.traces.length ? <div className="row" style={{ gap: 4 }}>{p.traces.map(a => <span key={a} className="badge warn">{allergenLabel(a)}</span>)}</div> : <span className="muted small">—</span>}</td>
          <td>{p.verified ? <span className="badge ok" title={`${p.verifiedBy} · ${dateTime(p.verifiedAt)}`}><BadgeCheck size={14} /> Doğrulandı</span> : <span className="badge warn">{p.source === 'ai' ? <><Sparkles size={14} /> YZ taslağı</> : 'Doğrulanmadı'}</span>}</td>
          <td className="num">{p.stock === null ? <span className="muted small">Takip yok</span> : <span className={`stock-num ${p.stock === 0 ? 'zero' : p.stock <= p.lowAt ? 'low' : ''}`}>{p.stock}</span>}</td>
          <td className="num"><b>{tl(p.price)}</b></td>
          {canEdit && <td className="num"><button className="btn ghost sm" onClick={() => setEdit({ ...p })}><Pencil size={14} /> Düzenle</button></td>}
        </tr>)}</tbody>
      </table></div>}
    {edit && <ProductDrawer ctx={ctx} initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.refresh(); }} />}
  </>;
}

function ProductDrawer({ ctx, initial, onClose, onSaved }: { ctx: Ctx; initial: typeof EMPTY & { id?: string }; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState(initial);
  const [track, setTrack] = useState(initial.id ? initial.stock !== null : true);
  const [initialStock, setInitialStock] = useState('');
  const [price, setPrice] = useState(initial.price ? (initial.price / 100).toFixed(2).replace('.', ',') : '');
  const act = useAction();
  // İçerik değişirse doğrulama düşer: kantinci etiketle yeniden karşılaştırmalı.
  const change = (patch: Partial<typeof p>) => setP(x => ({ ...x, ...patch, ...(('allergens' in patch || 'traces' in patch || 'ingredients' in patch) ? { verified: false } : {}) }));
  const toggle = (k: 'allergens' | 'traces', a: AllergenId) => {
    const on = p[k].includes(a);
    const other = k === 'allergens' ? 'traces' : 'allergens';
    change({ [k]: on ? p[k].filter(x => x !== a) : [...p[k], a], [other]: p[other].filter(x => x !== a) } as Partial<typeof p>);
  };
  const kurus = Math.round(Number(price.replace(',', '.')) * 100);
  const save = () => act.run('save', () => send('/products', { id: p.id, name: p.name, category: p.category, emoji: p.emoji, barcode: p.barcode, ingredients: p.ingredients, allergens: p.allergens, traces: p.traces, verified: p.verified, active: p.active,
    schoolId: ctx.schoolId, price: kurus, trackStock: track, lowAt: Number(p.lowAt) || 0, ...(!initial.id && track ? { initialStock: Number(initialStock) || 0 } : {}) })).then(r => { if (r) { toast(initial.id ? 'Ürün güncellendi' : 'Ürün eklendi'); onSaved(); } });

  return <div className="drawer-bg" onMouseDown={e => e.target === e.currentTarget && onClose()}>
    <div className="drawer" role="dialog" aria-modal="true" aria-label="Ürün">
      <div className="spread"><h2 style={{ margin: 0 }}>{initial.id ? 'Ürünü düzenle' : 'Yeni ürün'}</h2><button className="icon-btn" onClick={onClose} aria-label="Kapat"><X size={18} /></button></div>
      <div className="notice small"><Sparkles size={14} style={{ verticalAlign: -2 }} /> <b>Yapay zekâyla doldurma Faz 2'de geliyor:</b> barkod okut ya da paket etiketinin fotoğrafını çek, içerik ve alerjenler taslak olarak dolsun. Kayıt öncesi her zaman siz onaylarsınız.</div>
      <div className="form cols">
        <label className="wide">Ürün adı<input value={p.name} onChange={e => change({ name: e.target.value })} /></label>
        <label>Kategori<input value={p.category} onChange={e => change({ category: e.target.value })} list="cats" /><datalist id="cats">{['Sıcak', 'Soğuk', 'Unlu mamul', 'Paketli', 'Meyve', 'İçecek', 'Tatlı'].map(c => <option key={c} value={c} />)}</datalist></label>
        <label>Fiyat (₺)<input value={price} onChange={e => setPrice(e.target.value.replace(/[^\d,.]/g, ''))} inputMode="decimal" /></label>
        <label>Barkod<input value={p.barcode} onChange={e => change({ barcode: e.target.value })} inputMode="numeric" /></label>
        <label className="wide">Simge<div className="pick-grid">{EMOJIS.map(e => <button type="button" key={e} className="pick" aria-pressed={p.emoji === e} onClick={() => change({ emoji: e })} style={{ fontSize: 18 }}>{e}</button>)}</div></label>
        <label className="wide">İçindekiler (paket üzerindeki gibi)<textarea value={p.ingredients} onChange={e => change({ ingredients: e.target.value })} /></label>
      </div>
      <fieldset><legend>İçerir</legend>
        <div className="pick-grid">{ALLERGENS.map(a => <button type="button" key={a.id} className="pick" aria-pressed={p.allergens.includes(a.id)} onClick={() => toggle('allergens', a.id)}>{a.label}</button>)}</div>
      </fieldset>
      <fieldset><legend>Eser miktarda içerebilir</legend>
        <div className="pick-grid">{ALLERGENS.map(a => <button type="button" key={a.id} className="pick trace" aria-pressed={p.traces.includes(a.id)} onClick={() => toggle('traces', a.id)}>{a.label}</button>)}</div>
      </fieldset>
      <label className="check" style={{ background: p.verified ? 'var(--ok-soft)' : 'var(--warn-soft)', borderRadius: 12, padding: '10px 12px' }}>
        <input type="checkbox" checked={p.verified} onChange={e => setP({ ...p, verified: e.target.checked })} />
        <span><b>İçeriği paket etiketiyle karşılaştırdım, doğrudur.</b><span className="hint" style={{ display: 'block' }}>Onayınız adınız ve saatle kayda geçer.</span></span>
      </label>
      <fieldset><legend>Stok</legend>
        <label className="check"><input type="checkbox" checked={track} onChange={e => setTrack(e.target.checked)} /><span><b>Stok takibi yap</b><span className="hint" style={{ display: 'block' }}>Her satışta adet düşer, tükenince kasada satılamaz. Su, çay gibi sınırsız ürünlerde kapatabilirsiniz.</span></span></label>
        {track && <div className="form cols">
          {!initial.id ? <label>Başlangıç adedi<input value={initialStock} onChange={e => setInitialStock(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="0" /></label>
            : <p className="small muted" style={{ margin: 0 }}>Şu an stokta <b>{initial.stock ?? 0}</b> adet. Mal girişi ve sayımı Stok bölümünden yapın.</p>}
          <label>Azaldı uyarısı (adet ve altı)<input value={String(p.lowAt)} onChange={e => setP({ ...p, lowAt: Number(e.target.value.replace(/\D/g, '')) || 0 })} inputMode="numeric" /></label>
        </div>}
      </fieldset>
      <label className="check"><input type="checkbox" checked={p.active} onChange={e => setP({ ...p, active: e.target.checked })} /><span><b>Satışta</b></span></label>
      {initial.id && initial.price !== kurus && Number.isFinite(kurus) && <p className="notice small">Fiyat değişikliği ({tl(initial.price)} → {tl(kurus)}) vergi takibi için işlem kaydına yazılır.</p>}
      <ErrorBox error={act.error} />
      <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={onClose}>Vazgeç</button><button className="btn primary" disabled={act.busy || !p.name || !Number.isFinite(kurus)} onClick={save}>Kaydet</button></div>
    </div>
  </div>;
}
