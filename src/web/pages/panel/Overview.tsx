import { BellRing, ClipboardList, HandHeart, PackageX, PackageSearch, ReceiptText, ShieldExclamationPoint, UserPlus, UsersRound, Wallet, ProductIcon } from '../../icons.tsx';
import { tl, type Overview as O } from '../../../shared/types.ts';
import { get, send } from '../../api.ts';
import { Link } from '../../router.tsx';
import { toast } from '../../toast.tsx';
import { ErrorBox, Loading, todayKey, useAction, useLoad, weekday } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';

export function Overview({ ctx }: { ctx: Ctx }) {
  const o = useLoad(() => get<O>(`/overview?${ctx.q}`), [ctx.schoolId]);
  const act = useAction();
  if (o.error) return <ErrorBox error={o.error} onRetry={o.refresh} />;
  if (!o.data) return <Loading />;
  const d = o.data, role = ctx.session.role;
  const maxH = Math.max(1, ...d.hourly.map(h => h.sales)), maxT = Math.max(1, ...d.top.map(t => t.qty));
  const nowH = new Date().getHours();
  const pct = d.students.total ? Math.round((d.students.formCompleted / d.students.total) * 100) : 0;
  const runDayEnd = () => act.run('gunsonu', () => send<{ summaries: number; idle: number }>('/day-end')).then(r => r && toast(`Gün sonu çalıştı: ${r.summaries} özet, ${r.idle} hareketsizlik bildirimi oluşturuldu.`));

  return <>
    <div className="kpis">
      {d.money
        ? <div className="kpi dark"><small>Bugünkü satış</small><strong>{tl(d.money.revenue)}</strong><small>{d.today.sales} işlem · bakiyeden {tl(d.money.balanceRevenue)} · nakit {tl(d.money.cashRevenue)}</small></div>
        : <div className="kpi dark"><small>Bugün kantine uğrayan</small><strong>{d.today.students}</strong><small>öğrenci · tutarlar kantinciye özeldir</small></div>}
      <div className="kpi"><span className="ic bg-rose"><ShieldExclamationPoint size={20} /></span><small>Alerji olayı (24 sa)</small><strong>{d.today.flagged}</strong></div>
      <div className="kpi"><span className="ic bg-blue"><ClipboardList size={20} /></span><small>Veli formu dolu</small><strong>%{pct}</strong><small>{d.students.formCompleted}/{d.students.total} öğrenci</small></div>
      <div className="kpi"><span className="ic bg-peach"><UsersRound size={20} /></span><small>Alerjisi bildirilen</small><strong>{d.students.withAllergy}</strong></div>
      {role === 'kantinci'
        ? <div className="kpi"><span className="ic bg-butter"><PackageX size={20} /></span><small>Azalan / tükenen ürün</small><strong>{d.lowStock}</strong>{d.lowStock > 0 && <Link to="/panel/stok" className="small">Stoğa git →</Link>}</div>
        : <div className="kpi"><span className="ic bg-butter"><Wallet size={20} /></span><small>14 gündür harçlık yüklenmeyen</small><strong>{d.students.noTopup14}</strong><Link to="/panel/destek" className="small">Destek programı →</Link></div>}
    </div>

    {role !== 'kantinci' && (d.students.pendingRequests > 0 || d.pendingPrograms > 0 || d.unverifiedProducts > 0) && <div className="card todo">
      <h2>Yapılacaklar</h2>
      <ul className="todo-list">
        {d.students.pendingRequests > 0 && <li><UserPlus size={18} aria-hidden /><span><b>{d.students.pendingRequests}</b> veli, çocuğunu hesabına bağlamak için onay bekliyor.</span><Link to="/panel/ogrenciler" className="btn sm">İncele</Link></li>}
        {d.pendingPrograms > 0 && <li><HandHeart size={18} aria-hidden /><span><b>{d.pendingPrograms}</b> destek programı onay bekliyor.</span><Link to="/panel/destek" className="btn sm">İncele</Link></li>}
        {d.unverifiedProducts > 0 && <li><PackageSearch size={18} aria-hidden /><span><b>{d.unverifiedProducts}</b> ürünün içeriği kantinci tarafından doğrulanmadı.</span><Link to="/panel/urunler" className="btn sm ghost">Ürünler</Link></li>}
      </ul>
    </div>}

    <div className="grid2">
      {d.money ? <div className="card">
        <div className="card-head"><div><h2>Son 7 gün</h2><span className="small muted">Günlük satış tutarı</span></div><Link to="/panel/satislar" className="small"><ReceiptText size={14} /> Satışlar →</Link></div>
        <div className="bars" role="img" aria-label="Son 7 günün satış tutarları">
          {d.money.week.map(w => <div key={w.day} className={`bar ${w.day === todayKey() ? 'now' : ''}`}><b>{w.revenue ? tl(w.revenue).replace(',00', '') : ''}</b><i style={{ height: `${(w.revenue / Math.max(1, ...d.money!.week.map(x => x.revenue))) * 100}%` }} /><span>{weekday(w.day)}</span></div>)}
        </div>
        <details className="small" style={{ marginTop: 10 }}><summary>Tablo olarak göster</summary>
          <table><thead><tr><th>Gün</th><th className="num">İşlem</th><th className="num">Tutar</th></tr></thead><tbody>{d.money.week.map(w => <tr key={w.day}><td>{w.day}</td><td className="num">{w.sales}</td><td className="num">{tl(w.revenue)}</td></tr>)}</tbody></table>
        </details>
      </div> : <div className="card">
        <h2>En çok tercih edilenler · 7 gün</h2><span className="small muted">Beslenme dengesini izlemek için adet bazında</span>
        {d.top.map(t => <div key={t.name} className="hbar"><ProductIcon icon={t.icon} size={32} /><span>{t.name}</span><span className="track"><i style={{ width: `${(t.qty / maxT) * 100}%` }} /></span><b className="tnum">{t.qty}</b></div>)}
      </div>}
      <div className="card">
        <h2>Bugün saatlik yoğunluk</h2><span className="small muted">Teneffüs saatleri planlamasına yardımcı olur</span>
        <div className="bars" role="img" aria-label="Saatlik satış adedi">
          {d.hourly.map(h => <div key={h.hour} className={`bar ${h.hour === nowH ? 'now' : ''}`}><b>{h.sales || ''}</b><i style={{ height: `${(h.sales / maxH) * 100}%` }} /><span>{String(h.hour).padStart(2, '0')}</span></div>)}
        </div>
      </div>
    </div>
    {d.money && <div className="card">
      <h2>En çok satanlar · 7 gün</h2>
      {d.top.map(t => <div key={t.name} className="hbar"><ProductIcon icon={t.icon} size={32} /><span>{t.name}</span><span className="track"><i style={{ width: `${(t.qty / maxT) * 100}%` }} /></span><b className="tnum">{t.qty}</b></div>)}
    </div>}
    {role === 'admin' && <div className="card">
      <div className="card-head"><div><h2>Gün sonu görevi</h2><span className="small muted">Gerçekte her gün 18:00'de kendiliğinden çalışır. Velilere gün özeti ve "birkaç gündür alışveriş yok" bildirimleri hazırlar.</span></div>
        <button className="btn" disabled={act.busy} onClick={runDayEnd}><BellRing size={16} /> Şimdi çalıştır (demo)</button></div>
      <ErrorBox error={act.error} />
      <Link to="/panel/bildirimler" className="small">Giden bildirimleri gör →</Link>
    </div>}
  </>;
}
