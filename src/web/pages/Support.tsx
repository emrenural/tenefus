import { useEffect, useState } from 'react';
import { Accessibility, Check, HandHeart, Plus, ShieldCheck, Users, X } from '../icons.tsx';
import { tl, type Criteria, type Gender, type Program, type Session } from '../../shared/types.ts';
import { get, send } from '../api.ts';
import { toast } from '../toast.tsx';
import { Empty, ErrorBox, Loading, Modal, date, useAction, useLoad } from '../ui.tsx';
import { ParentShell } from './Parent.tsx';
import { Select } from '../Select.tsx';

type ProgramView = Program & { recipients?: { name: string; className: string; school: string }[] };
const STATUS: Record<Program['status'], { label: string; cls: string }> = {
  bekliyor: { label: 'Okul onayı bekliyor', cls: 'warn' }, dagitildi: { label: 'Dağıtıldı', cls: 'ok' }, reddedildi: { label: 'Reddedildi', cls: 'muted' },
};

/** Kriterleri okunur cümlelere çevirir. */
export function criteriaChips(c: Criteria): string[] {
  const out: string[] = [];
  if (c.gender) out.push(c.gender === 'kiz' ? 'Kız öğrenciler' : 'Erkek öğrenciler');
  if (c.disability) out.push('Engelli öğrenciler');
  if (c.ageMin != null || c.ageMax != null) out.push(c.ageMin != null && c.ageMax != null ? `${c.ageMin}–${c.ageMax} yaş` : c.ageMin != null ? `${c.ageMin} yaş ve üstü` : `${c.ageMax} yaş ve altı`);
  if (c.noScholarship) out.push('Henüz bursu olmayanlar');
  if (c.lowSpendDays && c.lowSpendMax != null) out.push(`Son ${c.lowSpendDays} günde ${tl(c.lowSpendMax)} altı harcama`);
  if (c.balanceBelow != null) out.push(`Burs bakiyesi ${tl(c.balanceBelow)} altında`);
  return out.length ? out : ['Tüm öğrenciler'];
}

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/\D/g, '')));
const lira = (v: string) => (v.trim() === '' ? null : Math.round(Number(v.replace(',', '.')) * 100));

/** Bağışçı, okul yönetimi ve sistem yöneticisi için ortak program oluşturma formu. Canlı eşleşme sayısı gösterir. */
export function ProgramForm({ session, fixedSchoolId, onClose, onDone }: { session: Session; fixedSchoolId?: string; onClose: () => void; onDone: () => void }) {
  const schools = useLoad(() => get<{ id: string; name: string; city: string }[]>('/public/schools'), []);
  const [f, setF] = useState({ title: '', message: '', schoolId: fixedSchoolId ?? '', amount: '100', maxStudents: '10' });
  const [c, setC] = useState({ gender: '' as Gender | '', disability: false, ageMin: '', ageMax: '', noScholarship: false, lowSpendDays: '', lowSpendMax: '', balanceBelow: '' });
  const [count, setCount] = useState<number | null | undefined>(undefined);
  const act = useAction();
  const criteria: Criteria = {
    gender: c.gender || null, disability: c.disability, ageMin: num(c.ageMin), ageMax: num(c.ageMax), noScholarship: c.noScholarship,
    lowSpendDays: num(c.lowSpendDays), lowSpendMax: c.lowSpendDays ? lira(c.lowSpendMax || '0') : null, balanceBelow: lira(c.balanceBelow),
  };
  const key = JSON.stringify([criteria, f.schoolId]);
  useEffect(() => {
    const t = setTimeout(() => { send<{ count: number | null }>('/programs/preview', { criteria, schoolId: f.schoolId || null }).then(r => setCount(r.count)).catch(() => setCount(undefined)); }, 250);
    return () => clearTimeout(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const amount = lira(f.amount) ?? 0, max = Number(f.maxStudents) || 0;
  const reach = count == null ? null : Math.min(count, max);
  const save = () => act.run('p', () => send<Program>('/programs', { ...f, schoolId: f.schoolId || null, criteria, amount, maxStudents: max }))
    .then(r => { if (r) { toast(session.role === 'bagisci' ? 'Program oluşturuldu; okul onayından sonra dağıtılır' : 'Program oluşturuldu'); onDone(); } });

  const presets: { label: string; apply: () => void }[] = [
    { label: 'Henüz bursu olmayanlar', apply: () => setC({ ...c, noScholarship: true }) },
    { label: 'Kantinden az alışveriş yapabilenler', apply: () => setC({ ...c, lowSpendDays: '14', lowSpendMax: '30' }) },
    { label: 'Burs bakiyesi ₺20 altında', apply: () => setC({ ...c, balanceBelow: '20' }) },
    { label: 'Engelli öğrenciler', apply: () => setC({ ...c, disability: true }) },
  ];

  return <Modal title="Yeni destek programı" onClose={onClose} wide>
    <div className="form cols">
      <label className="wide">Program adı<input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="ör. Kış dayanışması" /></label>
      <label className="wide">Öğrencilere/velilere mesaj <span className="hint">(isteğe bağlı, velilere iletilir)</span><input value={f.message} onChange={e => setF({ ...f, message: e.target.value })} placeholder="ör. Afiyet olsun!" maxLength={300} /></label>
      {fixedSchoolId === undefined && <label className="wide">Okul<Select value={f.schoolId} onChange={v => setF({ ...f, schoolId: v })}
        options={[{ value: '', label: 'Tüm okullar', hint: 'Kriterlere uyan her okuldan öğrenci' }, ...(schools.data || []).map(s => ({ value: s.id, label: s.name, hint: s.city }))]} /></label>}
    </div>
    <fieldset><legend>Kimlere? <span className="hint">Kriterler birlikte uygulanır (hepsine uyanlar)</span></legend>
      <div className="row" style={{ marginBottom: 10 }}>{presets.map(p => <button key={p.label} type="button" className="chip" onClick={p.apply}>{p.label}</button>)}</div>
      <div className="form cols">
        <label>Cinsiyet<Select<Gender | ''> value={c.gender} onChange={v => setC({ ...c, gender: v })} options={[{ value: '', label: 'Fark etmez' }, { value: 'kiz', label: 'Yalnızca kız öğrenciler' }, { value: 'erkek', label: 'Yalnızca erkek öğrenciler' }]} /></label>
        <label className="check"><input type="checkbox" checked={c.disability} onChange={e => setC({ ...c, disability: e.target.checked })} /><span><b>Yalnızca engelli öğrenciler</b></span></label>
        <label>En küçük yaş<input value={c.ageMin} onChange={e => setC({ ...c, ageMin: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder="—" /></label>
        <label>En büyük yaş<input value={c.ageMax} onChange={e => setC({ ...c, ageMax: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder="—" /></label>
        <label className="check"><input type="checkbox" checked={c.noScholarship} onChange={e => setC({ ...c, noScholarship: e.target.checked })} /><span><b>Yalnızca henüz bursu olmayanlar</b></span></label>
        <label>Burs bakiyesi şu tutarın altında (₺)<input value={c.balanceBelow} onChange={e => setC({ ...c, balanceBelow: e.target.value.replace(/[^\d,]/g, '') })} inputMode="decimal" placeholder="ör. 20" /></label>
        <label>Son … günde<input value={c.lowSpendDays} onChange={e => setC({ ...c, lowSpendDays: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder="ör. 14" /></label>
        <label>… ₺ altında kantin harcaması<input value={c.lowSpendMax} onChange={e => setC({ ...c, lowSpendMax: e.target.value.replace(/[^\d,]/g, '') })} inputMode="decimal" placeholder="ör. 30" disabled={!c.lowSpendDays} /></label>
      </div>
    </fieldset>
    <div className="form cols">
      <label>Öğrenci başına tutar (₺)<input value={f.amount} onChange={e => setF({ ...f, amount: e.target.value.replace(/[^\d,]/g, '') })} inputMode="decimal" /></label>
      <label>En fazla öğrenci<input value={f.maxStudents} onChange={e => setF({ ...f, maxStudents: e.target.value.replace(/\D/g, '') })} inputMode="numeric" /></label>
    </div>
    <div className="preview-count" aria-live="polite">
      <Users size={26} aria-hidden />
      {count === undefined ? <span className="muted">Hesaplanıyor…</span> : count === null
        ? <span><strong>3'ten az</strong><br /><span className="small muted">Çok küçük gruplarda kimlik tahmin edilebileceği için sayı gösterilmez.</span></span>
        : <span><strong>{count}</strong> öğrenci şu an uyuyor{reach !== null && count > 0 && <><br /><span className="small muted">En çok ihtiyacı olandan başlayarak {reach} öğrenciye · toplam {tl(reach * amount)}</span></>}</span>}
    </div>
    {session.role === 'bagisci' && <p className="small muted" style={{ margin: 0 }}><ShieldCheck size={14} style={{ verticalAlign: -2 }} /> Öğrencilerin adlarını görmezsiniz. Okul yönetimi onaylayınca öğrenciler burslu olur ve tutar burs bakiyelerine eklenir. Bu bakiye yalnızca kantinde harcanır; kasada kimse kimin destek aldığını bilmez.</p>}
    <p className="small muted" style={{ margin: 0 }}>Demo: gerçek ödeme alınmaz.</p>
    <ErrorBox error={act.error} />
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={onClose}>Vazgeç</button>
      <button className="btn primary" disabled={act.busy || f.title.trim().length < 3 || !amount || !max} onClick={save}><HandHeart size={16} /> Programı oluştur</button></div>
  </Modal>;
}

export function ProgramCard({ p, canDecide, onDecided }: { p: ProgramView; canDecide: boolean; onDecided?: () => void }) {
  const act = useAction();
  const [showRec, setShowRec] = useState(false);
  const decide = (approve: boolean) => act.run(p.id + approve, () => send(`/programs/${p.id}/decide`, { approve })).then(r => { if (r) { toast(approve ? 'Destek burs bakiyelerine eklendi' : 'Program reddedildi', approve ? 'ok' : 'info'); onDecided?.(); } });
  const masked = p.distributedCount === -1;
  return <article className="card prog">
    <div className="spread" style={{ alignItems: 'flex-start' }}>
      <div><h2 style={{ margin: 0 }}>{p.title}</h2><span className="small muted">{p.donorName} · {p.schoolName} · {date(p.createdAt)}</span></div>
      <span className={`badge ${STATUS[p.status].cls}`}>{STATUS[p.status].label}</span>
    </div>
    {p.message && <p className="small" style={{ margin: 0 }}>“{p.message}”</p>}
    <div className="crit">{criteriaChips(p.criteria).map(x => <span key={x} className="badge">{x.includes('Engelli') && <Accessibility size={12} />} {x}</span>)}</div>
    <div className="stat-row">
      <span>Öğrenci başı <b>{tl(p.amount)}</b></span>
      <span>En fazla <b>{p.maxStudents}</b> öğrenci</span>
      {p.status === 'bekliyor' && <span>Şu an uyan <b>{p.matchCount === null ? "3'ten az" : p.matchCount}</b></span>}
      {p.status === 'dagitildi' && <span>Ulaşılan <b>{masked ? "3'ten az" : p.distributedCount}</b> öğrenci · <b>{masked ? '—' : tl(p.distributedTotal)}</b></span>}
    </div>
    {p.decidedBy && <span className="small muted">{p.status === 'dagitildi' ? 'Onaylayan' : 'Karar veren'}: {p.decidedBy} · {date(p.decidedAt)}</span>}
    {p.recipients && <div>
      <button className="btn ghost sm" onClick={() => setShowRec(x => !x)}>{showRec ? 'Alıcıları gizle' : `Alıcıları göster (${p.recipients.length})`}</button>
      {showRec && <ul className="small" style={{ margin: '8px 0 0', columns: 2 }}>{p.recipients.map((r, i) => <li key={i}>{r.name} · {r.className}{p.schoolId === null ? ` · ${r.school}` : ''}</li>)}</ul>}
    </div>}
    {canDecide && p.status === 'bekliyor' && <>
      <ErrorBox error={act.error} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn sm danger" disabled={act.busy} onClick={() => decide(false)}><X size={14} /> Reddet</button>
        <button className="btn sm ok" disabled={act.busy || p.matchCount === 0} onClick={() => decide(true)}><Check size={14} /> Onayla ve dağıt</button>
      </div></>}
  </article>;
}

/** Okul yönetimi / sistem yöneticisi paneli: bekleyenleri onaylar, kendi programını da oluşturabilir. */
export function SupportPanel({ session, schoolId }: { session: Session; schoolId: string }) {
  const list = useLoad(() => get<ProgramView[]>('/programs'), []);
  const [creating, setCreating] = useState(false);
  const rows = (list.data || []).filter(p => session.role !== 'admin' || p.schoolId === null || p.schoolId === schoolId);
  const pending = rows.filter(p => p.status === 'bekliyor'), rest = rows.filter(p => p.status !== 'bekliyor');
  const canDecide = (p: Program) => session.role === 'admin' || p.schoolId === session.schoolId;
  return <>
    <div className="toolbar">
      <p className="small muted" style={{ margin: 0, flex: 1 }}>Bağışçılar kriter seçer, öğrenci adlarını görmez. Onayladığınızda öğrenciler burslu olur; tutar, kriterlere uyanlara en çok ihtiyacı olandan başlayarak burs bakiyesine eklenir. {session.role === 'okul' && 'Tüm okullara yönelik programları sistem yöneticisi onaylar.'}</p>
      <button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> Program oluştur</button>
    </div>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : <>
      <h2 className="sec-title">Onay bekleyen ({pending.length})</h2>
      {!pending.length ? <Empty>Bekleyen program yok.</Empty> : <div className="stack">{pending.map(p => <ProgramCard key={p.id} p={p} canDecide={canDecide(p)} onDecided={list.refresh} />)}</div>}
      <h2 className="sec-title">Geçmiş</h2>
      {!rest.length ? <Empty>Henüz program yok.</Empty> : <div className="stack">{rest.map(p => <ProgramCard key={p.id} p={p} canDecide={false} />)}</div>}
    </>}
    {creating && <ProgramForm session={session} fixedSchoolId={session.role === 'okul' ? schoolId : undefined} onClose={() => setCreating(false)} onDone={() => { setCreating(false); list.refresh(); }} />}
  </>;
}

/** Bağışçı ana sayfası. */
export function DonorHome({ session }: { session: Session }) {
  const list = useLoad(() => get<ProgramView[]>('/programs'), []);
  const [creating, setCreating] = useState(false);
  const given = (list.data || []).filter(p => p.status === 'dagitildi' && p.distributedTotal > 0).reduce((t, p) => t + p.distributedTotal, 0);
  return <ParentShell session={session} home="/bagis">
    <div className="spread"><h1>Merhaba, {session.name.replace(' (demo)', '')}</h1><button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> Destek programı oluştur</button></div>
    <p className="muted">Belirli bir öğrenci grubuna kantin bursu verin: henüz bursu olmayanlar, kantinden az alışveriş yapabilenler, kız/erkek öğrenciler, engelli öğrenciler ya da yaş aralığı.</p>
    <div className="kpis">
      <div className="kpi dark"><small>Ulaşan destek</small><strong>{tl(given)}</strong><small>okul onayından sonra dağıtılan</small></div>
      <div className="kpi"><small>Program</small><strong>{list.data?.length ?? '—'}</strong></div>
      <div className="kpi"><small>Onay bekleyen</small><strong>{(list.data || []).filter(p => p.status === 'bekliyor').length}</strong></div>
    </div>
    <div className="notice small"><ShieldCheck size={14} style={{ verticalAlign: -2 }} /> <b>Gizlilik:</b> Öğrenci adlarını ve kimin aldığını görmezsiniz; 3'ten az öğrenciye ulaşan programlarda sayı da gizlenir. Desteğiniz öğrencinin burs bakiyesine eklenir ve yalnızca kantinde harcanır; kasada tutar görünmez, öğrenci akranları arasında ayrışmaz.</div>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !list.data.length ? <Empty>Henüz programınız yok. İlk programınızı oluşturun.</Empty> :
      <div className="stack">{list.data.map(p => <ProgramCard key={p.id} p={p} canDecide={false} />)}</div>}
    {creating && <ProgramForm session={session} onClose={() => setCreating(false)} onDone={() => { setCreating(false); list.refresh(); }} />}
  </ParentShell>;
}
