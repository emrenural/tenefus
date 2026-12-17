import { useState, type FormEvent } from 'react';
import { ROLE_LABELS, type Role } from '../../shared/types.ts';
import { canResetDemo, get, login, register, studentLogin } from '../api.ts';
import { ResetDemo } from '../ResetDemo.tsx';
import { homeFor } from '../App.tsx';
import { Link, navigate, replaceUrl, searchParams } from '../router.tsx';
import { Brand, DemoPill, ErrorBox, useAction, useLoad } from '../ui.tsx';

type Tab = 'veli' | 'ogrenci' | 'bagisci' | 'personel';
const TABS: Record<Tab, string> = { veli: 'Veli', ogrenci: 'Öğrenci', bagisci: 'Bağışçı', personel: 'Personel' };
interface Demo { password: string; pin: string; accounts: { username: string; name: string; role: Role }[]; students: { schoolCode: string; number: string }[] }

export function Login() {
  const initial = (searchParams().get('rol') as Tab) || 'veli';
  const [tab, setTab] = useState<Tab>(initial in TABS ? initial : 'veli');
  const [mode, setMode] = useState<'giris' | 'kayit'>('giris');
  const demo = useLoad(() => get<Demo>('/demo'), []);
  const act = useAction();
  const [f, setF] = useState({ username: '', password: '', name: '', schoolCode: '', number: '', pin: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));

  const go = (e?: FormEvent) => {
    e?.preventDefault();
    act.run('login', async () => {
      const s = tab === 'ogrenci' ? await studentLogin(f.schoolCode, f.number, f.pin)
        : (tab === 'veli' || tab === 'bagisci') && mode === 'kayit' ? await register(f.name, f.username, f.password, tab)
        : await login(f.username, f.password);
      navigate(homeFor(s), true);
    });
  };
  const accounts = (demo.data?.accounts || []).filter(a => (tab === 'veli' || tab === 'bagisci' ? a.role === tab : a.role !== 'veli' && a.role !== 'bagisci'));
  const email = tab === 'veli' || tab === 'bagisci';

  return <>
    <header className="top"><Link to="/"><Brand /></Link><nav><DemoPill>Yerel demo</DemoPill></nav></header>
    <main className="page">
      <div className="auth">
        <div className="seg" role="group" aria-label="Kim olarak giriyorsun?">
          {(Object.keys(TABS) as Tab[]).map(t => <button key={t} aria-pressed={tab === t} onClick={() => { setTab(t); setMode('giris'); act.setError(null); replaceUrl(`/giris?rol=${t}`); }}>{TABS[t]}</button>)}
        </div>
        <div className="card">
          <h1>{email ? `${TABS[tab]} ${mode === 'giris' ? 'girişi' : 'hesabı oluştur'}` : tab === 'ogrenci' ? 'Öğrenci girişi' : 'Personel girişi'}</h1>
          {tab === 'bagisci' && <p className="muted">Kişi, dernek ya da şirket olarak belirli öğrenci gruplarına kantin desteği verin. Öğrenci kimlikleri size gösterilmez.</p>}
          {tab === 'ogrenci' && <p className="muted">Kantinde aldıklarını ve bursun varsa burs bakiyeni yalnızca bu cihazda, PIN'inle görürsün. PIN'i velin dönem başı formunda belirler.</p>}
          {tab === 'personel' && <p className="muted">Kantinci, okul yönetimi ve sistem yöneticisi.</p>}
          <ErrorBox error={act.error} />
          <form className="form" onSubmit={go}>
            {tab === 'ogrenci' ? <>
              <label>Okul kodu<input value={f.schoolCode} onChange={set('schoolCode')} autoCapitalize="characters" placeholder="ör. CINAR" required /></label>
              <label>Okul numaran<input value={f.number} onChange={set('number')} inputMode="numeric" required /></label>
              <label>PIN<input type="password" value={f.pin} onChange={set('pin')} inputMode="numeric" maxLength={6} autoComplete="off" required /></label>
            </> : <>
              {email && mode === 'kayit' && <label>{tab === 'bagisci' ? 'Ad soyad ya da kurum adı' : 'Ad soyad'}<input value={f.name} onChange={set('name')} autoComplete="name" required /></label>}
              <label>{email ? 'E-posta' : 'Kullanıcı adı'}<input value={f.username} onChange={set('username')} autoComplete="username" type={email ? 'email' : 'text'} required /></label>
              <label>Şifre<input type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'kayit' ? 'new-password' : 'current-password'} required />{mode === 'kayit' && <span className="hint">En az 8 karakter.</span>}</label>
            </>}
            <button className="btn primary block lg" disabled={act.busy}>{act.busy ? 'Bekleyin…' : email && mode === 'kayit' ? 'Hesap oluştur' : 'Giriş yap'}</button>
          </form>
          {email && <p className="small" style={{ marginTop: 12, textAlign: 'center' }}>
            {mode === 'giris' ? <>Hesabın yok mu? <button className="btn soft sm" onClick={() => setMode('kayit')}>Kayıt ol</button></> : <>Zaten hesabın var mı? <button className="btn soft sm" onClick={() => setMode('giris')}>Giriş yap</button></>}
          </p>}
        </div>

        {demo.data && mode === 'giris' && <div className="card flat" style={{ marginTop: 16 }}>
          <h3>Demo hesapları</h3>
          {tab === 'ogrenci'
            ? <><p className="small muted">PIN: <b>{demo.data.pin}</b></p>
              <div className="demo-list">{demo.data.students.map(s => <button key={s.schoolCode + s.number} onClick={() => setF(x => ({ ...x, schoolCode: s.schoolCode, number: s.number, pin: demo.data!.pin }))}>
                <span><b>{s.schoolCode}</b> · No {s.number}</span><span className="badge">Doldur</span></button>)}</div></>
            : <><p className="small muted">Şifre: <b>{demo.data.password}</b></p>
              <div className="demo-list">{accounts.map(a => <button key={a.username} onClick={() => setF(x => ({ ...x, username: a.username, password: demo.data!.password }))}>
                <span><b>{a.name}</b><br /><span className="small muted">{a.username}</span></span><span className="badge">{ROLE_LABELS[a.role]}</span></button>)}</div></>}
        </div>}
        {canResetDemo() && <ResetDemo />}
      </div>
    </main>
  </>;
}
