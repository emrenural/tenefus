import { useState } from 'react';
import { Plus } from '../../icons.tsx';
import { ROLE_LABELS, type School, type StaffUser } from '../../../shared/types.ts';
import { get, send } from '../../api.ts';
import { toast } from '../../toast.tsx';
import { Empty, ErrorBox, Loading, Modal, useAction, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';
import { Select } from '../../Select.tsx';

export function Staff({ ctx }: { ctx: Ctx }) {
  const list = useLoad(() => get<StaffUser[]>(`/staff?${ctx.q}`), [ctx.schoolId]);
  const [adding, setAdding] = useState(false);
  const act = useAction();
  const toggle = (u: StaffUser) => act.run('t' + u.id, () => send(`/staff/${u.id}/active`, { active: !u.active })).then(r => { if (r) { toast(u.active ? 'Hesap kapatıldı' : 'Hesap açıldı'); list.refresh(); } });
  return <>
    <div className="spread"><p className="muted" style={{ margin: 0 }}>Kantinci yalnızca kasa, ürün ve satışları görür; burslu öğrencilerin bakiye tutarını ve sağlık ayrıntısını göremez.</p>
      <button className="btn primary" onClick={() => setAdding(true)}><Plus size={18} /> Personel ekle</button></div>
    <ErrorBox error={list.error || act.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !list.data.length ? <Empty>Personel yok.</Empty> :
      <div className="table-wrap"><table>
        <thead><tr><th>Ad</th><th>Kullanıcı adı</th><th>Rol</th><th>Durum</th><th /></tr></thead>
        <tbody>{list.data.map(u => <tr key={u.id}><td><b>{u.name}</b></td><td>{u.username}</td><td>{ROLE_LABELS[u.role]}</td>
          <td>{u.active ? <span className="badge ok">Aktif</span> : <span className="badge muted">Kapalı</span>}</td>
          <td className="num">{u.id !== ctx.session.subjectId && <button className="btn ghost sm" disabled={act.busy} onClick={() => toggle(u)}>{u.active ? 'Kapat' : 'Aç'}</button>}</td></tr>)}</tbody>
      </table></div>}
    {adding && <AddStaff ctx={ctx} onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.refresh(); }} />}
  </>;
}

function AddStaff({ ctx, onClose, onDone }: { ctx: Ctx; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', username: '', password: '', role: 'kantinci' as 'kantinci' | 'okul' });
  const act = useAction();
  return <Modal title="Personel ekle" onClose={onClose}>
    <div className="form">
      <label>Ad soyad<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Kullanıcı adı<input value={f.username} onChange={e => setF({ ...f, username: e.target.value })} autoComplete="off" /></label>
      <label>Geçici şifre<input type="password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="new-password" /><span className="hint">En az 8 karakter.</span></label>
      <label>Rol<Select<'kantinci' | 'okul'> value={f.role} onChange={v => setF({ ...f, role: v })} options={[
        { value: 'kantinci', label: 'Kantinci', hint: 'Kasa, ürünler, stok ve satışlar' },
        { value: 'okul', label: 'Okul yönetimi', hint: 'Öğrenciler, destek, personel ve işlem kaydı · ciro görmez' }]} /></label>
    </div>
    <ErrorBox error={act.error} />
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn ghost" onClick={onClose}>Vazgeç</button>
      <button className="btn primary" disabled={act.busy} onClick={() => act.run('add', () => send('/staff', { ...f, schoolId: ctx.schoolId })).then(r => { if (r) { toast('Personel eklendi'); onDone(); } })}>Ekle</button></div>
  </Modal>;
}

export function Schools({ onChange }: { ctx: Ctx; onChange: () => void }) {
  const list = useLoad(() => get<School[]>('/schools'), []);
  const [f, setF] = useState({ name: '', city: '', code: '' });
  const act = useAction();
  return <div className="grid2">
    <div className="card">
      <h2>Okullar</h2>
      <ErrorBox error={list.error} onRetry={list.refresh} />
      {!list.data ? <Loading /> : <ul className="today-list">{list.data.map(s => <li key={s.id}><span><b>{s.name}</b><br /><span className="small muted">{s.city}</span></span><span className="row"><span className="badge">Kod: {s.code}</span><span className="small muted">{s.studentCount} öğrenci</span></span></li>)}</ul>}
    </div>
    <div className="card">
      <h2>Yeni okul</h2>
      <p className="small muted">Okul kodu, velinin çocuğunu eklerken ve öğrencinin kendi cihazından girerken kullanılır.</p>
      <div className="form">
        <label>Okul adı<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label>İl · ilçe<input value={f.city} onChange={e => setF({ ...f, city: e.target.value })} /></label>
        <label>Okul kodu<input value={f.code} onChange={e => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} maxLength={10} /></label>
      </div>
      <ErrorBox error={act.error} />
      <button className="btn primary" style={{ marginTop: 12 }} disabled={act.busy} onClick={() => act.run('s', () => send('/schools', f)).then(r => { if (r) { toast('Okul eklendi'); setF({ name: '', city: '', code: '' }); list.refresh(); onChange(); } })}>Okulu ekle</button>
    </div>
  </div>;
}
