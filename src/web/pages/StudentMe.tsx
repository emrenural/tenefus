import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, LogOut, ProductIcon } from '../icons.tsx';
import { tl, type Sale, type Session, type Student } from '../../shared/types.ts';
import { get, logout } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { AllergyChips, Avatar, Brand, Empty, ErrorBox, Loading, dateTime, time, useLoad } from '../ui.tsx';

interface Me { student: Student; balance: number; spentToday: number; today: Sale[]; recent: Sale[] }

/**
 * Öğrencinin kendi cihazındaki ekranı. Burslu öğrencinin bakiyesi varsayılan olarak bulanık; dokununca açılır,
 * uygulama arka plana geçince ya da 15 sn sonra kendiliğinden gizlenir (omuz üstünden bakılmasın).
 */
export function StudentMe({ session }: { session: Session }) {
  const me = useLoad(() => get<Me>('/student/me'), []);
  const [show, setShow] = useState(false);
  const [covered, setCovered] = useState(false);
  useEffect(() => { if (!show) return; const t = setTimeout(() => setShow(false), 15000); return () => clearTimeout(t); }, [show]);
  useEffect(() => {
    const v = () => { if (document.visibilityState === 'hidden') { setShow(false); setCovered(true); } };
    document.addEventListener('visibilitychange', v); return () => document.removeEventListener('visibilitychange', v);
  }, []);
  const m = me.data;
  return <>
    <header className="top">
      <Link to="/ogrenci"><Brand small /></Link>
      <nav><button className="icon-btn" aria-label="Çıkış" onClick={() => logout().then(() => navigate('/'))}><LogOut size={18} /></button></nav>
    </header>
    <main className="page narrow">
      <ErrorBox error={me.error} onRetry={me.refresh} />
      {!m ? <Loading /> : <div className="stack">
        <section className="me-card">
          <div className="row"><Avatar seed={m.student.avatarSeed} photo={m.student.photo} size={64} /><div><h1 style={{ margin: 0 }}>Selam {m.student.firstName}!</h1><span className="muted">{m.student.schoolName} · {m.student.className}</span></div></div>
          {!m.student.scholarship ? <div className="me-balance">
            <span className="small muted">Kantinde ödeme</span>
            <div className="money" style={{ fontSize: '1.6rem' }}>Nakit</div>
            <span className="small muted">Bugün harcadığım: {tl(m.spentToday)}</span>
          </div> : <div className="me-balance">
            <div className="spread"><span className="small muted">Burs bakiyem</span>
              <button className="btn soft sm" onClick={() => setShow(x => !x)} aria-pressed={show}>{show ? <><EyeOff size={16} /> Gizle</> : <><Eye size={16} /> Göster</>}</button></div>
            <div className={`money ${show ? '' : 'hidden'}`} aria-live="polite">{show ? tl(m.balance) : '₺•••,••'}</div>
            <span className="small muted">Bugün harcadığım: {show ? tl(m.spentToday) : '•••'}</span>
          </div>}
          <p className="small" style={{ margin: 0 }}><Lock size={14} style={{ verticalAlign: -2 }} /> {m.student.scholarship
            ? 'Burs bakiyen yalnızca bu ekranda görünür ve yalnızca kantinde harcanır. Kasada arkadaşların göremez; istersen kantinciye sessizce sorabilirsin.'
            : 'Kantinde nakit ödüyorsun. Burs alırsan burs bakiyen burada görünür.'}</p>
        </section>
        <section className="card">
          <h2>Alerjilerim</h2>
          <AllergyChips allergies={m.student.allergies} none="Bildirilmiş alerjin yok" />
          <p className="small muted" style={{ marginTop: 8 }}>Kantinde riskli bir ürün seçersen kasa uyarır. Bu bilgileri velin günceller.</p>
        </section>
        <section className="card">
          <h2>Bugün aldıklarım</h2>
          {!m.today.length ? <Empty>Bugün henüz bir şey almadın.</Empty> :
            <ul className="today-list">{m.today.flatMap(s => s.lines.map((l, i) => <li key={s.id + i}><span className="row"><ProductIcon icon={l.icon} size={34} />{l.qty > 1 && `${l.qty}× `}{l.name}</span><span className="small muted">{time(s.at)}</span></li>))}</ul>}
        </section>
        <section className="card">
          <h2>Son alışverişler</h2>
          <ul className="today-list">{m.recent.map(s => <li key={s.id}><span className="row" style={{ gap: 6 }}>{s.lines.map((l, i) => <ProductIcon key={i} icon={l.icon} size={28} />)} <span className="small muted">{dateTime(s.at)}</span></span><span className="tnum">{s.method === 'nakit' && <span className="badge muted" style={{ marginRight: 6 }}>Nakit</span>}{show ? tl(s.total) : '•••'}</span></li>)}</ul>
        </section>
      </div>}
    </main>
    {covered && <div className="privacy-cover" onClick={() => setCovered(false)}><div><Brand /><p style={{ marginTop: 12 }}>Ekran gizlendi. Devam etmek için dokun.</p></div></div>}
  </>;
}
