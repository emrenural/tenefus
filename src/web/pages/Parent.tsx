import { useState, type FormEvent } from 'react';
import { Banknote, Bell, ChevronLeft, ClipboardList, Clock, HandHeart, LogOut, Plus, Wallet, CircleExclamationPoint } from 'lucide-react';
import { dietLabel } from '../../shared/allergens.ts';
import { CHANNEL_LABELS, LEDGER_LABELS, tl, type LedgerEntry, type Notification, type Sale, type Session, type Student } from '../../shared/types.ts';
import { get, logout, send } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { toast } from '../toast.tsx';
import { AllergyChips, Avatar, Brand, DemoPill, Empty, ErrorBox, Loading, Modal, date, dateTime, time, useAction, useLoad } from '../ui.tsx';

type Child = Student & { relation: string; today: Sale[]; spentToday: number; balance: number };

export function ParentShell({ session, children, home = '/veli', extra }: { session: Session; children: React.ReactNode; home?: string; extra?: React.ReactNode }) {
  return <>
    <header className="top">
      <Link to={home}><Brand /></Link>
      <nav>
        {extra}
        <span className="small muted">{session.name}</span>
        <button className="icon-btn" aria-label="Çıkış" title="Çıkış" onClick={() => logout().then(() => navigate('/'))}><LogOut size={18} /></button>
      </nav>
    </header>
    <main className="page narrow">{children}</main>
    <footer className="foot">Demo · ödemeler simüle edilir, gerçek tahsilat yapılmaz</footer>
  </>;
}

interface Mine { children: Child[]; pending: { name: string; school: string }[]; unread: number }

export function ParentHome({ session }: { session: Session }) {
  const kids = useLoad(() => get<Mine>('/parent/children'), []);
  const [topup, setTopup] = useState<Child | null>(null);
  const [bell, setBell] = useState(false);
  const unread = kids.data?.unread ?? 0;
  const bellBtn = <button className="icon-btn bell" aria-label={`Bildirimler${unread ? `, ${unread} okunmamış` : ''}`} title="Bildirimler" onClick={() => setBell(true)}><Bell size={18} />{unread > 0 && <span className="dot">{unread > 99 ? '99+' : unread}</span>}</button>;
  return <ParentShell session={session} extra={bellBtn}>
    <div className="spread"><h1>Merhaba, {session.name.split(' ')[0]}</h1><Link className="btn soft sm" to="/veli/ekle"><Plus size={16} /> Çocuk ekle</Link></div>
    <p className="muted">Bugün {date(new Date().toISOString())}. Kantinde alınanlar burada anında görünür; seçtiğiniz kanallardan bildirim alırsınız.</p>
    <ErrorBox error={kids.error} onRetry={kids.refresh} />
    {kids.data?.pending.map(p => <div key={p.name} className="notice" style={{ marginBottom: 12 }}><Clock size={16} style={{ verticalAlign: -3 }} /> <b>{p.name}</b> ({p.school}) için isteğiniz okul yönetiminin onayında. Onaylanınca burada görünecek.</div>)}
    {!kids.data ? <Loading /> : !kids.data.children.length ? <Empty><div>Henüz hesabınıza bağlı öğrenci yok. <Link to="/veli/ekle">Okulu ve numarayı seçerek ekleyin</Link>.</div></Empty> :
      <div className="stack">
        {kids.data.children.map(k => <article key={k.id} className="card">
          <div className="kid">
            <Avatar seed={k.avatarSeed} photo={k.photo} size={84} label={`${k.firstName} ${k.lastName}`} />
            <div>
              <h2>{k.firstName} {k.lastName}</h2>
              <div className="muted small">{k.schoolName} · {k.className} · No {k.number}</div>
              <div className="row" style={{ marginTop: 6 }}><AllergyChips allergies={k.allergies} none="Alerji bildirilmedi" /></div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="small muted">Bakiye</div>
              <div className="money">{tl(k.balance)}</div>
            </div>
          </div>
          {!k.formCompleted && <div className="warn-box" style={{ marginTop: 14 }}><CircleExclamationPoint size={18} style={{ verticalAlign: -3 }} /> <b>Dönem başı formu doldurulmadı.</b> Alerji ve kısıt bilgisi girilmeden kantinci uyarı alamaz. <Link to={`/veli/cocuk/${k.id}/form`}>Formu doldur</Link></div>}
          <div className="card flat" style={{ marginTop: 14, padding: 14, background: 'var(--bg)' }}>
            <div className="spread"><b>Bugün kantinden</b><span className="tnum"><b>{tl(k.spentToday)}</b></span></div>
            {!k.today.length ? <p className="muted small" style={{ margin: '6px 0 0' }}>Bugün henüz alışveriş yok.</p> :
              <ul className="today-list">{k.today.flatMap(s => s.lines.map((l, i) => <li key={s.id + i} style={s.status === 'iade' ? { opacity: .55, textDecoration: 'line-through' } : undefined}>
                <span className="row" style={{ gap: 10 }}><span className="em">{l.emoji}</span><span>{l.qty > 1 && `${l.qty}× `}{l.name}{l.flag === 'engel' && <span className="badge allergy" style={{ marginLeft: 6 }}>Gerekçeli satış</span>}{i === 0 && s.method === 'nakit' && <span className="badge warn" style={{ marginLeft: 6 }}>Nakit</span>}</span></span>
                <span className="small muted tnum">{time(s.at)}</span>
              </li>))}</ul>}
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={() => setTopup(k)}><Wallet size={18} /> Harçlık yükle</button>
            <Link className="btn ghost" to={`/veli/cocuk/${k.id}`}>Geçmiş ve ayrıntı</Link>
            <Link className="btn ghost" to={`/veli/cocuk/${k.id}/form`}><ClipboardList size={18} /> Form</Link>
          </div>
        </article>)}
      </div>}
    {topup && <TopupModal child={topup} onClose={() => setTopup(null)} onDone={() => { setTopup(null); kids.refresh(); }} />}
    {bell && <Notifications onClose={() => { setBell(false); kids.refresh(); }} />}
  </ParentShell>;
}

function Notifications({ onClose }: { onClose: () => void }) {
  const list = useLoad(() => send<Notification[]>('/parent/notifications'), []);
  return <Modal title="Bildirimler" onClose={onClose}>
    <p className="small muted" style={{ margin: 0 }}>Demo: e-posta, SMS ve arama gerçekten gönderilmez; burada ve sistem yöneticisinin giden kutusunda görünür. Kanalları her çocuğun formundan değiştirebilirsiniz.</p>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !list.data.length ? <Empty>Bildirim yok.</Empty> :
      <div className="stack" style={{ maxHeight: '55vh', overflowY: 'auto', gap: 8 }}>{list.data.map(n => <div key={n.id} className={`notif ${n.event} ${n.read ? '' : 'unread'}`}>
        <b>{n.title}</b><span className="small">{n.body}</span>
        <span className="small muted">{dateTime(n.at)} · {n.channels.map(c => CHANNEL_LABELS[c]).join(', ')}</span>
      </div>)}</div>}
    <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn primary" onClick={onClose}>Kapat</button></div>
  </Modal>;
}

export function TopupModal({ child, onClose, onDone }: { child: { id: string; firstName: string }; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(10000);
  const [custom, setCustom] = useState('');
  const act = useAction();
  const value = custom ? Math.round(Number(custom.replace(',', '.')) * 100) : amount;
  const pay = () => act.run('topup:' + child.id + value, key => send(`/parent/children/${child.id}/topup`, { amount: value }, { key })).then(r => { if (r) { toast(`${tl(value)} yüklendi`); onDone(); } });
  return <Modal title={`${child.firstName} için harçlık`} onClose={onClose}>
    <div className="amounts">{[5000, 10000, 20000, 50000].map(a => <button key={a} aria-pressed={!custom && amount === a} onClick={() => { setAmount(a); setCustom(''); }}>{tl(a)}</button>)}</div>
    <label className="field">Başka tutar (₺)<input inputMode="decimal" value={custom} onChange={e => setCustom(e.target.value.replace(/[^\d,.]/g, ''))} placeholder="ör. 75" /></label>
    <div className="notice small"><b>Demo ödeme.</b> Gerçek kart bilgisi istenmez, tahsilat yapılmaz. Gerçek kullanımda lisanslı bir ödeme kuruluşu üzerinden alınır.</div>
    <ErrorBox error={act.error} />
    <div className="row" style={{ justifyContent: 'flex-end' }}>
      <button className="btn ghost" onClick={onClose}>Vazgeç</button>
      <button className="btn primary" disabled={act.busy || !(value >= 1000)} onClick={pay}>{act.busy ? 'İşleniyor…' : `${Number.isFinite(value) ? tl(value) : ''} yükle`}</button>
    </div>
  </Modal>;
}

interface Detail { student: Student & { balance: number }; ledger: LedgerEntry[]; sales: Sale[]; consents: { kind: string; granted: number; at: string }[]; guardians: { name: string; relation: string }[] }

export function ChildPage({ session, id }: { session: Session; id: string }) {
  const d = useLoad(() => get<Detail>(`/parent/children/${id}`), [id]);
  const [topup, setTopup] = useState(false);
  const [tab, setTab] = useState<'alis' | 'hareket'>('alis');
  const s = d.data?.student;
  return <ParentShell session={session}>
    <Link to="/veli" className="btn ghost sm"><ChevronLeft size={16} /> Çocuklarım</Link>
    <ErrorBox error={d.error} onRetry={d.refresh} />
    {!s ? <Loading /> : <>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="kid">
          <Avatar seed={s.avatarSeed} photo={s.photo} size={84} />
          <div><h1 style={{ margin: 0 }}>{s.firstName} {s.lastName}</h1><div className="muted">{s.schoolName} · {s.className} · No {s.number}</div></div>
          <div style={{ textAlign: 'right' }}><div className="small muted">Bakiye</div><div className="money">{tl(s.balance)}</div><button className="btn primary sm" style={{ marginTop: 6 }} onClick={() => setTopup(true)}>Yükle</button></div>
        </div>
      </div>
      <div className="grid2">
        <div className="card">
          <div className="card-head"><h2>Sağlık ve kısıtlar</h2><Link className="btn soft sm" to={`/veli/cocuk/${id}/form`}>Düzenle</Link></div>
          <AllergyChips allergies={s.allergies} none="Alerji bildirilmedi" />
          {s.diets.length > 0 && <p style={{ marginTop: 10 }}><b>Beslenme:</b> {s.diets.map(dietLabel).join(', ')}</p>}
          {s.notes && <p className="small"><b>Not:</b> {s.notes}</p>}
          <p className="small"><b>Günlük limit:</b> {s.dailyLimit === null ? 'yok' : tl(s.dailyLimit)} · <b>Kapalı kategoriler:</b> {s.blockedCategories.join(', ') || 'yok'}</p>
          <p className="small muted">Acil durumda: {s.emergencyName || '—'} {s.emergencyPhone && `· ${s.emergencyPhone}`}</p>
        </div>
        <div className="card">
          <h2>Öğrenci cihazı</h2>
          <p className="small muted">{s.firstName}, okul kodu + numara + PIN ile bakiyesini yalnızca kendi telefonundan görür. Kasa ekranında bakiye görünmez.</p>
          <span className={`badge ${s.pinSet ? 'ok' : 'warn'}`}>{s.pinSet ? 'PIN belirlendi' : 'PIN belirlenmedi'}</span>
          <p className="small muted" style={{ marginTop: 10 }}>Bağlı veliler: {d.data!.guardians.map(g => `${g.name} (${g.relation})`).join(', ')}</p>
        </div>
      </div>
      <div className="card">
        <div className="tabs"><button className={`chip ${tab === 'alis' ? 'on' : ''}`} onClick={() => setTab('alis')}>Alışverişler</button><button className={`chip ${tab === 'hareket' ? 'on' : ''}`} onClick={() => setTab('hareket')}>Hesap hareketleri</button></div>
        {tab === 'alis' ? (!d.data!.sales.length ? <Empty>Henüz alışveriş yok.</Empty> :
          <ul className="today-list">{d.data!.sales.map(x => <li key={x.id}>
            <span><b>{x.lines.map(l => `${l.emoji} ${l.qty > 1 ? l.qty + '× ' : ''}${l.name}`).join(', ')}</b><br /><span className="small muted">{dateTime(x.at)} · {x.cashierName}</span>
              {x.method === 'nakit' && <span className="badge warn" style={{ marginLeft: 6 }}><Banknote size={12} /> Nakit · bakiyeden düşülmedi</span>}
              {x.status === 'iade' && <span className="badge muted" style={{ marginLeft: 6 }}>İade edildi</span>}</span>
            <span className="tnum"><b>{tl(x.total)}</b></span></li>)}</ul>)
        : <ul className="today-list">{d.data!.ledger.map(l => <li key={l.id}>
            <span><b>{l.kind === 'burs' && <HandHeart size={14} style={{ verticalAlign: -2, marginRight: 4 }} />}{LEDGER_LABELS[l.kind]}</b><br /><span className="small muted">{dateTime(l.at)} · {l.actorName}{l.note && ` · ${l.note}`}</span></span>
            <span className="tnum" style={{ color: l.amount > 0 ? 'var(--ok)' : undefined }}><b>{l.amount > 0 ? '+' : ''}{tl(l.amount)}</b></span></li>)}</ul>}
      </div>
    </>}
    {topup && s && <TopupModal child={s} onClose={() => setTopup(false)} onDone={() => { setTopup(false); d.refresh(); }} />}
  </ParentShell>;
}

export function AddChild({ session }: { session: Session }) {
  const schools = useLoad(() => get<{ id: string; name: string; city: string }[]>('/public/schools'), []);
  const [f, setF] = useState({ schoolId: '', number: '', firstName: '', relation: 'Anne' });
  const [pending, setPending] = useState<string | null>(null);
  const act = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    act.run('add', () => send<{ id: string; status: 'baglandi' | 'onay_bekliyor' }>('/parent/children', f)).then(r => {
      if (!r) return;
      if (r.status === 'baglandi') { toast('Öğrenci hesabınıza bağlandı'); navigate(`/veli/cocuk/${r.id}/form`); }
      else setPending(f.firstName);
    });
  };
  return <ParentShell session={session}>
    <Link to="/veli" className="btn ghost sm"><ChevronLeft size={16} /> Geri</Link>
    <div className="card" style={{ marginTop: 14 }}>
      <h1>Çocuğunu ekle</h1>
      {pending ? <div className="stack">
        <div className="notice"><Clock size={18} style={{ verticalAlign: -3 }} /> <b>İsteğin okul yönetimine iletildi.</b> E-posta adresin okul kaydındaki veli adresiyle eşleşmediği için {pending} hesabına okul onayından sonra bağlanacak. Bu, numarayı bilen başka birinin çocuğunun bilgilerine erişmesini önler.</div>
        <div className="row"><Link className="btn primary" to="/veli">Ana sayfaya dön</Link><button className="btn ghost" onClick={() => { setPending(null); setF({ ...f, number: '', firstName: '' }); }}>Başka çocuk ekle</button></div>
      </div> : <>
        <p className="muted">Okulu seç, çocuğunun okul numarasını ve adını yaz. E-posta adresin okulun kayıtlarındaki veli adresiyle eşleşirse hemen bağlanır; eşleşmezse okul yönetimi onaylar. Farklı okullardaki çocuklarını aynı hesaba ekleyebilirsin.</p>
        <ErrorBox error={act.error} />
        <form className="form cols" onSubmit={submit}>
          <label className="wide">Okul<select value={f.schoolId} onChange={e => setF({ ...f, schoolId: e.target.value })} required>
            <option value="">Okul seçin</option>{(schools.data || []).map(s => <option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}</select></label>
          <label>Okul numarası<input value={f.number} onChange={e => setF({ ...f, number: e.target.value.replace(/\D/g, '') })} inputMode="numeric" required /></label>
          <label>Çocuğunun adı<input value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} autoComplete="off" required /></label>
          <label>Yakınlık<select value={f.relation} onChange={e => setF({ ...f, relation: e.target.value })}>{['Anne', 'Baba', 'Vasi', 'Diğer'].map(r => <option key={r}>{r}</option>)}</select></label>
          <div className="wide"><button className="btn primary" disabled={act.busy || !f.schoolId}>Ekle</button></div>
        </form>
        <p className="small muted" style={{ marginTop: 12 }}>Demo ipucu: mehmet@ornek.com ile Çınar Ortaokulu · 1005 · Defne hemen bağlanır (okul kaydında e-postası var). Başka bir öğrenci okul onayına düşer.</p>
      </>}
    </div>
  </ParentShell>;
}
