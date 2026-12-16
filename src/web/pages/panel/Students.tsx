import { useState } from 'react';
import { Accessibility, Check, Plus, Search, UserPlus, X, ProductIcon } from '../../icons.tsx';
import { FLAG_LABELS } from '../../../shared/allergy.ts';
import { dietLabel } from '../../../shared/allergens.ts';
import { ageOf, tl, type Gender, type LineFlag, type Student } from '../../../shared/types.ts';
import { get, send } from '../../api.ts';
import { toast } from '../../toast.tsx';
import { AllergyChips, Avatar, Drawer, Empty, ErrorBox, GENDER_LABEL, Loading, Modal, date, dateTime, useAction, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';
import { Select } from '../../Select.tsx';

interface Profile {
  student: Student; lastTopup: string | null; supportTotal: number;
  groups: Record<LineFlag, { name: string; icon: string; reasons: string[] }[]>;
  guardians: { name: string; relation: string }[];
}
interface Req { id: string; relation: string; at: string; parent: string; email: string; student: string; number: string; className: string }

type Filter = 'hepsi' | 'alerji' | 'formsuz' | 'dusuk' | 'engel';
const FILTERS: Record<Filter, string> = { hepsi: 'Tümü', alerji: 'Alerjisi olan', formsuz: 'Formu eksik', dusuk: 'Bakiyesi ₺50 altı', engel: 'Engelli' };

export function Students({ ctx }: { ctx: Ctx }) {
  const list = useLoad(() => get<Student[]>(`/students?${ctx.q}`), [ctx.schoolId]);
  const reqs = useLoad(() => get<Req[]>(`/guardian-requests?${ctx.q}`), [ctx.schoolId]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('hepsi');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows = (list.data || []).filter(s => `${s.firstName} ${s.lastName} ${s.number} ${s.className}`.toLocaleLowerCase('tr').includes(q.toLocaleLowerCase('tr'))
    && (filter === 'hepsi' || (filter === 'alerji' ? s.allergies.length > 0 : filter === 'formsuz' ? !s.formCompleted : filter === 'dusuk' ? (s.balance ?? 0) < 5000 : s.disability)));
  return <>
    {!!reqs.data?.length && <GuardianRequests reqs={reqs.data} onDone={() => { reqs.refresh(); }} />}
    <div className="toolbar">
      <div className="search"><Search size={18} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Ad, numara ya da sınıf" aria-label="Öğrenci ara" /></div>
      {(Object.keys(FILTERS) as Filter[]).map(k => <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{FILTERS[k]}</button>)}
      <button className="btn primary" onClick={() => setAdding(true)}><Plus size={18} /> Öğrenci ekle</button>
    </div>
    <p className="small muted" style={{ margin: 0 }}>Bakiyeler destek kararları içindir; öğrencinin <b>ne aldığı</b> ve kantincinin cirosu okul yönetimine gösterilmez. Bir öğrenciye tıklayınca kantinde neleri alıp alamayacağını görürsünüz.</p>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !rows.length ? <Empty>Öğrenci bulunamadı.</Empty> :
      <div className="table-wrap"><table>
        <thead><tr><th>Öğrenci</th><th>Sınıf</th><th>Alerji</th><th>Veli kısıtı</th><th>Form</th><th className="num">Bakiye</th></tr></thead>
        <tbody>{rows.map(s => <tr key={s.id} className="clickable" onClick={() => setOpen(s.id)} tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOpen(s.id)}>
          <td><span className="row" style={{ flexWrap: 'nowrap' }}><Avatar seed={s.avatarSeed} photo={s.photo} size={40} /><span><b>{s.firstName} {s.lastName}</b>{s.disability && <Accessibility size={14} aria-label="Engelli" style={{ marginLeft: 6, verticalAlign: -2 }} />}<div className="small muted">No {s.number}{s.gender ? ` · ${GENDER_LABEL[s.gender]}` : ''}{ageOf(s.birthDate) !== null ? ` · ${ageOf(s.birthDate)} yaş` : ''}</div></span></span></td>
          <td>{s.className}</td>
          <td>{s.allergies.length ? <AllergyChips allergies={s.allergies} /> : <span className="muted small">Yok</span>}</td>
          <td className="small">{[s.dailyLimit !== null && `Günlük ${tl(s.dailyLimit)}`, ...s.blockedCategories.map(c => `${c} kapalı`)].filter(Boolean).join(' · ') || <span className="muted">—</span>}</td>
          <td>{s.formCompleted ? <span className="badge ok">Dolu</span> : <span className="badge warn">Bekliyor</span>}</td>
          <td className="num"><b className={(s.balance ?? 0) < 5000 ? 'low-bal' : ''}>{tl(s.balance ?? 0)}</b></td>
        </tr>)}</tbody>
      </table></div>}
    {adding && <AddStudent ctx={ctx} onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.refresh(); }} />}
    {open && <ProfileDrawer id={open} onClose={() => setOpen(null)} onChanged={list.refresh} />}
  </>;
}

function GuardianRequests({ reqs, onDone }: { reqs: Req[]; onDone: () => void }) {
  const act = useAction();
  const decide = (r: Req, approve: boolean) => act.run(r.id, () => send(`/guardian-requests/${r.id}`, { approve })).then(x => { if (x) { toast(approve ? `${r.parent} artık ${r.student} için veli` : 'İstek reddedildi', approve ? 'ok' : 'info'); onDone(); } });
  return <div className="card">
    <div className="card-head"><div><h2><UserPlus size={18} style={{ verticalAlign: -3 }} /> Veli bağlantı istekleri</h2>
      <span className="small muted">Okul kaydındaki veli e-postasıyla eşleşmeyen istekler buraya düşer. Onaylamadan önce veliyi tanıdığınızdan emin olun.</span></div></div>
    <ErrorBox error={act.error} />
    <div className="req-list">{reqs.map(r => <div key={r.id} className="req">
      <span><b>{r.parent}</b> <span className="muted small">({r.email})</span><br /><span className="small">{r.student} · {r.className} · No {r.number} için <b>{r.relation}</b> · {dateTime(r.at)}</span></span>
      <span className="row"><button className="btn sm danger" disabled={act.busy} onClick={() => decide(r, false)}><X size={14} /> Reddet</button><button className="btn sm ok" disabled={act.busy} onClick={() => decide(r, true)}><Check size={14} /> Onayla</button></span>
    </div>)}</div>
  </div>;
}

const GROUP_ORDER: { flag: LineFlag; title: string; hint: string }[] = [
  { flag: 'yasak', title: 'Satılamaz', hint: 'Hayati alerji — kasa kilitler' },
  { flag: 'engel', title: 'Gerekçe gerekir', hint: 'Ciddi alerji — kantinci gerekçe yazmadan satamaz' },
  { flag: 'kisit', title: 'Veli kısıtı', hint: 'Velinin kapattığı kategori' },
  { flag: 'uyari', title: 'Dikkat', hint: 'Hafif alerji, eser miktar ya da doğrulanmamış içerik' },
  { flag: 'uygun', title: 'Alabilir', hint: '' },
];

function ProfileDrawer({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const p = useLoad(() => get<Profile>(`/students/${id}`), [id]);
  const [edit, setEdit] = useState<{ className: string; gender: Gender | null; birthDate: string; disability: boolean } | null>(null);
  const act = useAction();
  const s = p.data?.student;
  const save = () => act.run('save', () => send<Profile>(`/students/${id}`, { ...edit, birthDate: edit!.birthDate || null }, { method: 'PUT' })).then(r => { if (r) { p.setData(r); setEdit(null); onChanged(); toast('Öğrenci bilgisi güncellendi'); } });
  return <Drawer title={s ? `${s.firstName} ${s.lastName}` : 'Öğrenci'} onClose={onClose}>
    <ErrorBox error={p.error} onRetry={p.refresh} />
    {!p.data || !s ? <Loading /> : <>
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <Avatar seed={s.avatarSeed} photo={s.photo} size={84} />
        <div style={{ display: 'grid', gap: 4 }}>
          <span className="muted small">{s.className} · No {s.number}{s.gender ? ` · ${GENDER_LABEL[s.gender]}` : ''}{s.birthDate ? ` · ${ageOf(s.birthDate)} yaş` : ''}{s.disability ? ' · Engelli' : ''}</span>
          <span><b className="big-num">{tl(s.balance ?? 0)}</b> <span className="small muted">bakiye</span></span>
          <span className="small muted">Son harçlık yükleme: {p.data.lastTopup ? date(p.data.lastTopup) : 'hiç yok'}{p.data.supportTotal ? ` · alınan destek ${tl(p.data.supportTotal)}` : ''}</span>
          <span className="small muted">Veli: {p.data.guardians.map(g => `${g.name} (${g.relation})`).join(', ') || 'bağlı veli yok'}</span>
        </div>
      </div>
      {!edit ? <button className="btn ghost sm" style={{ justifySelf: 'start' }} onClick={() => setEdit({ className: s.className, gender: s.gender, birthDate: s.birthDate || '', disability: s.disability })}>Okul kaydını düzenle</button>
        : <div className="card soft"><div className="form cols">
          <label>Sınıf<input value={edit.className} onChange={e => setEdit({ ...edit, className: e.target.value })} /></label>
          <label>Cinsiyet<Select<Gender | ''> value={edit.gender || ''} onChange={v => setEdit({ ...edit, gender: v || null })} options={[{ value: '', label: 'Belirtilmemiş' }, { value: 'kiz', label: 'Kız' }, { value: 'erkek', label: 'Erkek' }]} /></label>
          <label>Doğum tarihi<input type="date" value={edit.birthDate} onChange={e => setEdit({ ...edit, birthDate: e.target.value })} /></label>
          <label className="check"><input type="checkbox" checked={edit.disability} onChange={e => setEdit({ ...edit, disability: e.target.checked })} /><span><b>Engelli öğrenci</b><span className="hint" style={{ display: 'block' }}>Destek programı kriteri için. Bağışçıya kimlik gösterilmez.</span></span></label>
        </div>
          <ErrorBox error={act.error} />
          <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost sm" onClick={() => setEdit(null)}>Vazgeç</button><button className="btn primary sm" disabled={act.busy} onClick={save}>Kaydet</button></div>
        </div>}

      <h3 className="sec-title">Sağlık ve veli kısıtları</h3>
      <AllergyChips allergies={s.allergies} none={s.formCompleted ? 'Bilinen alerji yok' : 'Veli formu henüz doldurulmadı'} />
      {!!s.diets.length && <p className="small" style={{ margin: 0 }}>Beslenme: {s.diets.map(dietLabel).join(', ')}</p>}
      <p className="small" style={{ margin: 0 }}>Günlük harcama limiti: <b>{s.dailyLimit === null ? 'yok' : tl(s.dailyLimit)}</b> · Kapalı kategoriler: <b>{s.blockedCategories.join(', ') || 'yok'}</b></p>
      {s.notes && <p className="notice small" style={{ margin: 0 }}>Veli notu: {s.notes}</p>}

      <h3 className="sec-title">Kantinde neleri alabilir?</h3>
      {GROUP_ORDER.filter(g => p.data!.groups[g.flag].length).map(g => <div key={g.flag} className={`can-group ${g.flag}`}>
        <div className="spread"><b>{g.title} <span className="muted">({p.data!.groups[g.flag].length})</span></b><span className="badge">{FLAG_LABELS[g.flag]}</span></div>
        {g.hint && <span className="hint">{g.hint}</span>}
        <div className="can-items">{p.data!.groups[g.flag].map(x => <span key={x.name} title={x.reasons.join(' · ')} className="prod-cell sm"><ProductIcon icon={x.icon} size={24} />{x.name}</span>)}</div>
      </div>)}
      <p className="small muted" style={{ margin: 0 }}>Öğrencinin aldığı ürünler ve harcama geçmişi yalnızca velisine, öğrencinin kendisine ve sistem yöneticisine açıktır.</p>
    </>}
  </Drawer>;
}

function AddStudent({ ctx, onClose, onDone }: { ctx: Ctx; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ number: '', firstName: '', lastName: '', className: '', gender: '' as Gender | '', birthDate: '', guardianEmail: '' });
  const act = useAction();
  return <Modal title="Öğrenci ekle" onClose={onClose}>
    <div className="form cols">
      <label>Ad<input value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} /></label>
      <label>Soyad<input value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} /></label>
      <label>Okul numarası<input value={f.number} onChange={e => setF({ ...f, number: e.target.value.replace(/\D/g, '') })} inputMode="numeric" /></label>
      <label>Sınıf<input value={f.className} onChange={e => setF({ ...f, className: e.target.value })} placeholder="ör. 6-B" /></label>
      <label>Cinsiyet<Select<Gender | ''> value={f.gender} onChange={v => setF({ ...f, gender: v })} options={[{ value: '', label: 'Belirtilmemiş' }, { value: 'kiz', label: 'Kız' }, { value: 'erkek', label: 'Erkek' }]} /></label>
      <label>Doğum tarihi<input type="date" value={f.birthDate} onChange={e => setF({ ...f, birthDate: e.target.value })} /></label>
      <label className="wide">Veli e-postası (okul kaydındaki)<input type="email" value={f.guardianEmail} onChange={e => setF({ ...f, guardianEmail: e.target.value })} placeholder="veli@ornek.com" />
        <span className="hint">Veli bu e-postayla kayıt olup çocuğunu eklerse onay beklemeden bağlanır. Boş bırakılırsa veli isteği size onaya düşer.</span></label>
    </div>
    <p className="small muted" style={{ margin: 0 }}>Toplu aktarım (e-Okul listesinden CSV) sonraki fazda eklenecek.</p>
    <ErrorBox error={act.error} />
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={onClose}>Vazgeç</button>
      <button className="btn primary" disabled={act.busy} onClick={() => act.run('add', () => send<Student>('/students', { ...f, gender: f.gender || null, schoolId: ctx.schoolId })).then(r => { if (r) { toast(`${r.firstName} ${r.lastName} eklendi`); onDone(); } })}>Ekle</button></div>
  </Modal>;
}
