import { useState } from 'react';
import { ClipboardCheck, PackagePlus, PackageMinus, Search, ProductIcon } from '../../icons.tsx';
import { STOCK_LABELS, type Product, type StockMovement } from '../../../shared/types.ts';
import { get, send } from '../../api.ts';
import { toast } from '../../toast.tsx';
import { Empty, ErrorBox, Loading, Modal, dateTime, useAction, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';

type Kind = 'giris' | 'fire' | 'sayim';
const KIND_UI: Record<Kind, { title: string; label: string; hint: string }> = {
  giris: { title: 'Mal girişi', label: 'Gelen adet', hint: 'Tedarikçiden gelen ürün stoğa eklenir.' },
  fire: { title: 'Fire / bozulan', label: 'Düşülecek adet', hint: 'Son kullanma tarihi geçen, bozulan ya da kırılan ürün. Açıklama zorunlu.' },
  sayim: { title: 'Sayım', label: 'Rafta sayılan adet', hint: 'Elle saydığınız adet yazılır; fark kayda geçer.' },
};

export function Stock({ ctx }: { ctx: Ctx }) {
  const products = useLoad(() => get<Product[]>(`/products?${ctx.q}`), [ctx.schoolId]);
  const moves = useLoad(() => get<StockMovement[]>(`/stock?${ctx.q}`), [ctx.schoolId]);
  const [q, setQ] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [op, setOp] = useState<{ product: Product; kind: Kind } | null>(null);
  const tracked = (products.data || []).filter(p => p.stock !== null);
  const low = tracked.filter(p => p.stock! <= p.lowAt);
  const rows = tracked.filter(p => p.name.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr')) && (!onlyLow || p.stock! <= p.lowAt))
    .sort((a, b) => (a.stock! - a.lowAt) - (b.stock! - b.lowAt));
  const refresh = () => { products.refresh(); moves.refresh(); };

  return <>
    {low.length > 0 && <div className="warn-box"><b>{low.length} ürün azaldı ya da tükendi:</b> {low.map(p => `${p.name} (${p.stock})`).join(', ')}</div>}
    <div className="toolbar">
      <div className="search"><Search size={18} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Ürün ara" aria-label="Ürün ara" /></div>
      <button className={`chip ${onlyLow ? 'on' : ''}`} onClick={() => setOnlyLow(x => !x)}>Yalnızca azalanlar</button>
    </div>
    <ErrorBox error={products.error} onRetry={products.refresh} />
    {!products.data ? <Loading /> : !rows.length ? <Empty>Stok takibi yapılan ürün yok. Ürün düzenleme ekranından açabilirsiniz.</Empty> :
      <div className="table-wrap"><table>
        <thead><tr><th>Ürün</th><th className="num">Stok</th><th className="num">Uyarı eşiği</th><th /></tr></thead>
        <tbody>{rows.map(p => <tr key={p.id}>
          <td><span className="prod-cell"><ProductIcon icon={p.icon} size={40} /><span><b>{p.name}</b><div className="small muted">{p.category}</div></span></span></td>
          <td className="num"><span className={`stock-num ${p.stock === 0 ? 'zero' : p.stock! <= p.lowAt ? 'low' : ''}`}>{p.stock}</span>{p.stock === 0 && <div><span className="badge allergy">Tükendi</span></div>}</td>
          <td className="num muted">{p.lowAt}</td>
          <td className="num"><span className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn sm primary" onClick={() => setOp({ product: p, kind: 'giris' })}><PackagePlus size={14} /> Giriş</button>
            <button className="btn sm ghost" onClick={() => setOp({ product: p, kind: 'sayim' })}><ClipboardCheck size={14} /> Sayım</button>
            <button className="btn sm danger" onClick={() => setOp({ product: p, kind: 'fire' })}><PackageMinus size={14} /> Fire</button>
          </span></td>
        </tr>)}</tbody>
      </table></div>}

    <div className="card">
      <h2>Stok hareketleri</h2>
      <ErrorBox error={moves.error} onRetry={moves.refresh} />
      {!moves.data ? <Loading /> : !moves.data.length ? <Empty>Hareket yok.</Empty> :
        <div className="table-wrap"><table>
          <thead><tr><th>Zaman</th><th>Ürün</th><th>Hareket</th><th className="num">Değişim</th><th className="num">Sonra</th><th>Kişi</th></tr></thead>
          <tbody>{moves.data.slice(0, 60).map(m => <tr key={m.id}>
            <td className="tnum small">{dateTime(m.at)}</td>
            <td><span className="prod-cell"><ProductIcon icon={m.icon} size={28} />{m.productName}</span></td>
            <td><span className={`badge ${m.kind === 'fire' ? 'allergy' : m.kind === 'giris' ? 'ok' : m.kind === 'satis' ? 'muted' : ''}`}>{STOCK_LABELS[m.kind]}</span>{m.note && <div className="small muted">{m.note}</div>}</td>
            <td className={`num ${m.delta > 0 ? 'delta-pos' : m.delta < 0 ? 'delta-neg' : ''}`}>{m.delta > 0 ? '+' : ''}{m.delta}</td>
            <td className="num tnum">{m.after}</td>
            <td className="small">{m.actorName}</td>
          </tr>)}</tbody>
        </table></div>}
    </div>
    {op && <StockModal {...op} onClose={() => setOp(null)} onDone={() => { setOp(null); refresh(); }} />}
  </>;
}

function StockModal({ product, kind, onClose, onDone }: { product: Product; kind: Kind; onClose: () => void; onDone: () => void }) {
  const ui = KIND_UI[kind];
  const [qty, setQty] = useState(kind === 'sayim' ? String(product.stock ?? 0) : '');
  const [note, setNote] = useState('');
  const act = useAction();
  const n = Number(qty);
  const after = kind === 'giris' ? (product.stock ?? 0) + n : kind === 'fire' ? (product.stock ?? 0) - n : n;
  const save = () => act.run('s', () => send<Product>('/stock', { productId: product.id, kind, qty: n, note })).then(r => { if (r) { toast(`${product.name}: stok ${r.stock}`); onDone(); } });
  return <Modal title={`${ui.title} · ${product.name}`} onClose={onClose}>
    <p className="muted small" style={{ margin: 0 }}>{ui.hint} Şu an stokta <b>{product.stock}</b> adet.</p>
    <div className="form cols">
      <label>{ui.label}<input autoFocus value={qty} onChange={e => setQty(e.target.value.replace(/\D/g, ''))} inputMode="numeric" /></label>
      <label>Açıklama{kind !== 'fire' && <span className="hint"> (isteğe bağlı)</span>}<input value={note} onChange={e => setNote(e.target.value)} placeholder={kind === 'fire' ? 'ör. SKT geçti' : kind === 'giris' ? 'ör. Fatura no 1234' : ''} /></label>
    </div>
    {qty !== '' && <p className="small" style={{ margin: 0 }}>Sonra: <b className={after < 0 ? 'delta-neg' : ''}>{after}</b> adet</p>}
    <ErrorBox error={act.error} />
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={onClose}>Vazgeç</button>
      <button className="btn primary" disabled={act.busy || qty === '' || after < 0 || (kind === 'fire' && note.trim().length < 3)} onClick={save}>Kaydet</button></div>
  </Modal>;
}
