import { useState } from 'react';
import { Boxes, Calculator, HandHeart, LayoutDashboard, LogOut, Mail, Package, ReceiptText, ScrollText, School, UserCog, UsersRound, type IconComponent as LucideIcon } from '../icons.tsx';
import { ROLE_LABELS, type Role, type School as SchoolT, type Session } from '../../shared/types.ts';
import { get, logout } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { Brand, DemoPill, ErrorBox, Loading, useLoad } from '../ui.tsx';
import { Cashier } from './panel/Cashier.tsx';
import { Overview } from './panel/Overview.tsx';
import { Products } from './panel/Products.tsx';
import { Sales } from './panel/Sales.tsx';
import { Students } from './panel/Students.tsx';
import { Staff, Schools } from './panel/Staff.tsx';
import { Audit } from './panel/Audit.tsx';
import { Stock } from './panel/Stock.tsx';
import { Outbox } from './panel/Outbox.tsx';
import { SupportPanel } from './Support.tsx';
import { Select } from '../Select.tsx';

export interface Ctx { session: Session; schoolId: string; school: SchoolT; q: string }

type Id = 'genel' | 'kasa' | 'urunler' | 'stok' | 'satislar' | 'ogrenciler' | 'destek' | 'personel' | 'kayit' | 'bildirimler' | 'okullar';
/** Hangi rol hangi bölümü görür. Sunucu aynı kuralları ayrıca uygular. */
const SECTIONS: { id: Id; label: string; icon: LucideIcon; roles: Role[] }[] = [
  { id: 'genel', label: 'Genel bakış', icon: LayoutDashboard, roles: ['admin', 'okul', 'kantinci'] },
  { id: 'kasa', label: 'Kasa', icon: Calculator, roles: ['admin', 'kantinci'] },
  { id: 'urunler', label: 'Ürünler', icon: Package, roles: ['admin', 'kantinci', 'okul'] },
  { id: 'stok', label: 'Stok', icon: Boxes, roles: ['admin', 'kantinci'] },
  // Okul yönetimi satış/ciro görmez (kantincinin kazancı).
  { id: 'satislar', label: 'Satışlar', icon: ReceiptText, roles: ['admin', 'kantinci'] },
  { id: 'ogrenciler', label: 'Öğrenciler', icon: UsersRound, roles: ['admin', 'okul'] },
  { id: 'destek', label: 'Destek / burs', icon: HandHeart, roles: ['admin', 'okul'] },
  { id: 'personel', label: 'Personel', icon: UserCog, roles: ['admin', 'okul'] },
  { id: 'kayit', label: 'İşlem kaydı', icon: ScrollText, roles: ['admin', 'okul'] },
  { id: 'bildirimler', label: 'Bildirimler', icon: Mail, roles: ['admin'] },
  { id: 'okullar', label: 'Okullar', icon: School, roles: ['admin'] },
];

export function Panel({ session, section }: { session: Session; section: string }) {
  const role = session.role as Role;
  const allowed = SECTIONS.filter(s => s.roles.includes(role));
  const current = allowed.find(s => s.id === section) || allowed.find(s => s.id === (role === 'kantinci' ? 'kasa' : 'genel'))!;
  const schools = useLoad(() => get<SchoolT[]>('/schools'), []);
  const [picked, setPicked] = useState<string | null>(null);
  const schoolId = picked || session.schoolId || schools.data?.[0]?.id || '';
  const school = schools.data?.find(s => s.id === schoolId);
  const ctx: Ctx | null = school ? { session, schoolId, school, q: `schoolId=${encodeURIComponent(schoolId)}` } : null;

  return <div className="dash">
    <aside className="sidebar" aria-label="Panel menüsü">
      <Link to="/panel" className="sb-brand"><Brand /></Link>
      <nav className="sb-nav">
        {allowed.map(s => <Link key={s.id} to={`/panel/${s.id}`} className="sb-item" aria-current={current.id === s.id ? 'page' : undefined} title={s.label}>
          <s.icon size={22} aria-hidden /><span className="sb-label">{s.label}</span></Link>)}
      </nav>
      <div className="sb-foot">
        <button className="sb-item" onClick={() => logout().then(() => navigate('/'))} title="Çıkış"><LogOut size={22} aria-hidden /><span className="sb-label">Çıkış</span></button>
        <p className="sb-user"><strong>{session.name}</strong><span className="badge">{ROLE_LABELS[role]}</span></p>
      </div>
    </aside>
    <div className="dash-main">
      <header className="dash-top">
        <div><h1>{current.label}</h1><span className="sub">{school ? `${school.name} · ${school.city}` : ' '}</span></div>
        <DemoPill />
        {role === 'admin'
          ? <span className="school-pick-wrap"><Select variant="pill" ariaLabel="Okul" leading={<School size={18} />} value={schoolId} onChange={setPicked}
            options={(schools.data || []).map(s => ({ value: s.id, label: s.name, hint: `${s.city} · ${s.studentCount ?? 0} öğrenci` }))} /></span>
          : <span className="school-pick" style={{ paddingRight: 14 }}><School size={18} aria-hidden />{school?.name}</span>}
      </header>
      <div className="dash-body">
        <ErrorBox error={schools.error} onRetry={schools.refresh} />
        {!ctx ? <Loading /> : <div key={schoolId} style={{ display: 'contents' }}>
          {current.id === 'genel' && <Overview ctx={ctx} />}
          {current.id === 'kasa' && <Cashier ctx={ctx} />}
          {current.id === 'urunler' && <Products ctx={ctx} />}
          {current.id === 'stok' && <Stock ctx={ctx} />}
          {current.id === 'satislar' && <Sales ctx={ctx} />}
          {current.id === 'destek' && <SupportPanel session={session} schoolId={schoolId} />}
          {current.id === 'bildirimler' && <Outbox />}
          {current.id === 'ogrenciler' && <Students ctx={ctx} />}
          {current.id === 'personel' && <Staff ctx={ctx} />}
          {current.id === 'kayit' && <Audit ctx={ctx} />}
          {current.id === 'okullar' && <Schools ctx={ctx} onChange={schools.refresh} />}
        </div>}
      </div>
    </div>
  </div>;
}
