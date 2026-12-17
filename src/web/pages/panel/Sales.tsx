import { useState } from 'react';
import { Lock, Undo2, ProductIcon } from '../../icons.tsx';
import { tl, type Sale } from '../../../shared/types.ts';
import { get, send } from '../../api.ts';
import { toast } from '../../toast.tsx';
import { Empty, ErrorBox, Loading, Modal, time, todayKey, useAction, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';

export function Sales({ ctx }: { ctx: Ctx }) {
  const [day, setDay] = useState(todayKey());
  const list = useLoad(() => get<Sale[]>(`/sales?${ctx.q}&day=${day}`), [ctx.schoolId, day]);
  const [refund, setRefund] = useState<Sale | null>(null);
  const ok = (list.data || []).filter(s => s.status === 'tamam');
  const canRefund = (s: Sale) => s.status === 'tamam' && (ctx.session.role !== 'kantinci' || day === todayKey());
  return <>
    <div className="toolbar">
      <label className="field" style={{ width: 200 }}>Gün<input type="date" value={day} max={todayKey()} onChange={e => setDay(e.target.value || todayKey())} /></label>
      <div className="kpis" style={{ flex: 1 }}>
        <div className="kpi"><small>İşlem</small><strong>{ok.length}</strong></div>
        <div className="kpi"><small>Toplam</small><strong>{tl(ok.reduce((t, s) => t + s.total, 0))}</strong></div>
        <div className="kpi"><small>Nakit</small><strong>{tl(ok.filter(s => s.method === 'nakit').reduce((t, s) => t + s.total, 0))}</strong></div>
        <div className="kpi"><small>İade</small><strong>{(list.data || []).length - ok.length}</strong></div>
      </div>
    </div>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !list.data.length ? <Empty>Bu gün satış yok.</Empty> :
      <div className="table-wrap"><table>
        <thead><tr><th>#</th><th>Saat</th><th>Öğrenci</th><th>Ürünler</th><th>Ödeme</th><th>Kasiyer</th><th className="num">Tutar</th><th /></tr></thead>
        <tbody>{list.data.map(s => <tr key={s.id} style={s.status === 'iade' ? { opacity: .55 } : undefined}>
          <td className="tnum">{s.code}</td><td className="tnum">{time(s.at)}</td>
          <td>{s.studentId ? <><b>{s.studentName}</b><div className="small muted">{s.className} · {s.studentNumber}</div></> : <span className="muted small" title="Nakit alışverişte öğrenci kimliği yalnızca sistem yöneticisi, veli ve öğrenciye görünür"><Lock size={14} style={{ verticalAlign: -2 }} /> {s.studentName}</span>}</td>
          <td><span className="line-icons">{s.lines.map((l, i) => <ProductIcon key={i} icon={l.icon} size={26} />)}</span>{s.lines.map(l => `${l.qty > 1 ? l.qty + '× ' : ''}${l.name}`).join(', ')}
            {s.overrideReason && <div className="small" style={{ color: 'var(--allergy-dark)' }}>Gerekçeli alerji satışı: “{s.overrideReason}”</div>}</td>
          <td>{s.method === 'nakit' ? <span className="badge warn">Nakit</span> : <span className="badge">Burs bakiyesi</span>}</td>
          <td className="small">{s.cashierName}</td>
          <td className="num"><b>{tl(s.total)}</b>{s.status === 'iade' && <div><span className="badge muted">İade</span></div>}</td>
          <td className="num">{canRefund(s) && <button className="btn ghost sm" onClick={() => setRefund(s)}><Undo2 size={14} /> İade</button>}</td>
        </tr>)}</tbody>
      </table></div>}
    {refund && <RefundModal sale={refund} onClose={() => setRefund(null)} onDone={() => { setRefund(null); list.refresh(); }} />}
  </>;
}

function RefundModal({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const act = useAction();
  return <Modal title={`#${sale.code} iadesi`} onClose={onClose}>
    <p className="muted" style={{ margin: 0 }}>{sale.studentName} · {tl(sale.total)}. {sale.method === 'nakit' ? 'Nakit ödeme öğrenciye elden iade edilir.' : 'Tutar öğrencinin burs bakiyesine geri yüklenir.'} İade kayda geçer.</p>
    <label className="check"><input type="checkbox" checked={restock} onChange={e => setRestock(e.target.checked)} /><span><b>Ürün geri alındı, stoğa ekle</b><span className="hint" style={{ display: 'block' }}>Ürün tüketildiyse ya da bozulduysa işareti kaldırın.</span></span></label>
    <label className="field">Gerekçe<textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="ör. Yanlış ürün seçildi" /></label>
    <ErrorBox error={act.error} />
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={onClose}>Vazgeç</button>
      <button className="btn primary" disabled={act.busy || reason.trim().length < 3} onClick={() => act.run('r', () => send(`/sales/${sale.id}/refund`, { reason, restock })).then(r => { if (r) { toast('İade edildi'); onDone(); } })}>İade et</button></div>
  </Modal>;
}
