import { useEffect, useState } from 'react';
import { Ban, Camera, ChevronLeft, Trash2 } from '../icons.tsx';
import { ALLERGENS, DIETS, SEVERITIES, type AllergenId, type Severity } from '../../shared/allergens.ts';
import { CHANNEL_LABELS, DEFAULT_PREFS, NOTIFY_EVENTS, tl, type Allergy, type Channel, type NotifyPrefs, type Session, type Student } from '../../shared/types.ts';
import { get, send } from '../api.ts';
import { Link, navigate } from '../router.tsx';
import { toast } from '../toast.tsx';
import { Avatar, ErrorBox, Loading, shrinkPhoto, useAction, useLoad } from '../ui.tsx';
import { ParentShell } from './Parent.tsx';

interface Detail { student: Student; consents: { kind: string; granted: number; at: string }[]; prefs: NotifyPrefs; categories: string[] }
const CHANNELS: Channel[] = ['eposta', 'sms', 'arama'];

/** Dönem başı formu: alerji, beslenme, acil durum, fotoğraf, öğrenci PIN'i ve KVKK onayları. */
export function ParentForm({ session, id }: { session: Session; id: string }) {
  const d = useLoad(() => get<Detail>(`/parent/children/${id}`), [id]);
  const act = useAction();
  const [allergies, setAllergies] = useState<Allergy[]>([]);
  const [diets, setDiets] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [emName, setEmName] = useState('');
  const [emPhone, setEmPhone] = useState('');
  const [photo, setPhoto] = useState<string | null | undefined>(undefined);
  const [pin, setPin] = useState('');
  const [c, setC] = useState({ kvkk: false, saglik: false, fotograf: false, bildirim: true });
  const [limitOn, setLimitOn] = useState(false);
  const [limit, setLimit] = useState('');
  const [blocked, setBlocked] = useState<string[]>([]);
  const [prefs, setPrefs] = useState<NotifyPrefs>(DEFAULT_PREFS);
  const [lowBal, setLowBal] = useState('50');

  useEffect(() => {
    const s = d.data?.student; if (!s) return;
    setLimitOn(s.dailyLimit !== null); setLimit(s.dailyLimit !== null ? String(s.dailyLimit / 100) : '100'); setBlocked(s.blockedCategories);
    setPrefs(d.data!.prefs); setLowBal(String(d.data!.prefs.lowBalance / 100));
    setAllergies(s.allergies); setDiets(s.diets); setNotes(s.notes); setEmName(s.emergencyName); setEmPhone(s.emergencyPhone);
    const last = (k: string) => !!d.data!.consents.find(x => x.kind === k)?.granted;
    setC({ kvkk: last('kvkk'), saglik: last('saglik'), fotograf: last('fotograf'), bildirim: d.data!.consents.length ? last('bildirim') : true });
  }, [d.data]);

  const sev = (a: AllergenId) => allergies.find(x => x.allergen === a)?.severity;
  const toggle = (a: AllergenId, s: Severity) => setAllergies(xs => sev(a) === s ? xs.filter(x => x.allergen !== a) : [...xs.filter(x => x.allergen !== a), { allergen: a, severity: s }]);
  const s = d.data?.student;
  const shownPhoto = photo === undefined ? s?.photo : photo;

  const has = (e: string, ch: Channel) => !!prefs.events[e as keyof NotifyPrefs['events']]?.includes(ch);
  const flip = (e: string, ch: Channel) => setPrefs(p => { const k = e as keyof NotifyPrefs['events']; const cur = p.events[k] || []; return { ...p, events: { ...p.events, [k]: cur.includes(ch) ? cur.filter(x => x !== ch) : [...cur, ch] } }; });
  const usesPhone = Object.values(prefs.events).some(chs => chs?.some(x => x !== 'eposta'));
  const limitKurus = Math.round(Number(limit.replace(',', '.')) * 100);

  const save = () => act.run('form', () => send(`/parent/children/${id}/form`, {
    allergies, diets, notes, emergencyName: emName, emergencyPhone: emPhone, consents: c,
    dailyLimit: limitOn ? limitKurus : null, blockedCategories: blocked,
    prefs: { ...prefs, lowBalance: Math.round(Number(lowBal.replace(',', '.') || 0) * 100) },
    ...(photo !== undefined ? { photo } : {}), ...(pin ? { pin } : {}),
  }, { method: 'PUT' })).then(r => { if (r) { toast('Form kaydedildi. Kantin ekranı güncellendi.'); navigate('/veli'); } });

  const missing = !c.kvkk ? 'Aydınlatma metnini onaylayın.' : allergies.length && !c.saglik ? 'Alerji bilgisi için sağlık verisi onayı gerekli.' : shownPhoto && !c.fotograf ? 'Fotoğraf için izin gerekli (ya da fotoğrafı kaldırın).' : pin && !/^\d{4,6}$/.test(pin) ? 'PIN 4–6 rakam olmalı.'
    : limitOn && !(limitKurus >= 500 && limitKurus <= 100000) ? 'Günlük limit ₺5 ile ₺1.000 arasında olmalı.'
    : c.bildirim && usesPhone && prefs.phone.replace(/\D/g, '').length < 10 ? 'SMS ya da arama için telefon numaranızı yazın.' : '';

  return <ParentShell session={session}>
    <Link to="/veli" className="btn ghost sm"><ChevronLeft size={16} /> Geri</Link>
    <ErrorBox error={d.error} onRetry={d.refresh} />
    {!s ? <Loading /> : <div className="stack" style={{ marginTop: 14 }}>
      <div>
        <h1>Dönem başı formu</h1>
        <p className="muted">{s.firstName} {s.lastName} · {s.schoolName} · {s.className}. Bu bilgiler kantin kasasında satış sırasında kullanılır. Her değişiklik kayda geçer.</p>
      </div>

      <section className="card">
        <h2>1. Fotoğraf</h2>
        <p className="small muted">Kantinci, numarayı söyleyen öğrencinin gerçekten {s.firstName} olduğunu fotoğraftan doğrular. Yüz tanıma yapılmaz; fotoğraf yalnızca kasada ve size gösterilir.</p>
        <div className="photo-pick">
          <Avatar seed={s.avatarSeed} photo={shownPhoto} size={104} />
          <div className="row">
            <label className="btn soft"><Camera size={18} /> Fotoğraf seç<input type="file" accept="image/*" className="sr" onChange={async e => { const f = e.target.files?.[0]; if (f) { setPhoto(await shrinkPhoto(f)); setC(x => ({ ...x, fotograf: true })); } }} /></label>
            {shownPhoto && <button className="btn ghost" onClick={() => setPhoto(null)}><Trash2 size={16} /> Kaldır</button>}
          </div>
        </div>
      </section>

      <section className="card">
        <h2>2. Alerjiler</h2>
        <p className="small muted">Türk Gıda Kodeksi'ndeki 14 alerjen grubu. Önem derecesini seçin: <b>Hayati</b> ürün hiç satılmaz, <b>Ciddi</b> ürün yalnızca kantinci gerekçe yazarsa satılır (size bildirilir), <b>Hafif</b> kantinci uyarılır.</p>
        <div className="allergen-grid">
          {ALLERGENS.map(a => <div key={a.id} className={`allergen ${sev(a.id) ? 'on' : ''}`}>
            <div><b>{a.label}</b>{a.hint && <div className="hint">{a.hint}</div>}</div>
            <div className="sev" role="group" aria-label={`${a.label} önem derecesi`}>
              {SEVERITIES.map(x => <button key={x.id} type="button" className={x.id} aria-pressed={sev(a.id) === x.id} title={x.hint} onClick={() => toggle(a.id, x.id)}>{x.label}</button>)}
            </div>
          </div>)}
        </div>
      </section>

      <section className="card">
        <h2>3. Beslenme ve notlar</h2>
        <div className="row">{DIETS.map(x => <label key={x.id} className="check" style={{ minHeight: 0, padding: '4px 12px 4px 0' }}>
          <input type="checkbox" checked={diets.includes(x.id)} onChange={e => setDiets(ds => e.target.checked ? [...ds, x.id] : ds.filter(d => d !== x.id))} />{x.label}</label>)}</div>
        <label className="field" style={{ marginTop: 10 }}>Kantinciye not<textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={500} placeholder="ör. Adrenalin kalemi çantasında. Okul hemşiresinde yedek var." /></label>
      </section>

      <section className="card">
        <h2>4. Harcama kuralları</h2>
        <p className="small muted">İsterseniz kantinde neyin alınabileceğini sınırlayın. Kasa bu kuralları uygular; öğrenci denerse size bildirim gelebilir (6. bölüm).</p>
        <label className="check"><input type="checkbox" checked={limitOn} onChange={e => setLimitOn(e.target.checked)} /><span><strong>Günlük harcama limiti</strong><span className="hint">Burslu öğrenci burs bakiyesinden günde en fazla bu kadar harcayabilir. Nakit alışverişi sınırlamaz.</span></span></label>
        {limitOn && <label className="field" style={{ maxWidth: 220 }}>Günlük limit (₺)<input value={limit} onChange={e => setLimit(e.target.value.replace(/[^\d,]/g, ''))} inputMode="decimal" /></label>}
        <fieldset style={{ marginTop: 10 }}><legend>Satılmasın istediğiniz kategoriler</legend>
          <div className="pick-grid">{d.data!.categories.map(cat => <button type="button" key={cat} className="pick" aria-pressed={blocked.includes(cat)} onClick={() => setBlocked(b => b.includes(cat) ? b.filter(x => x !== cat) : [...b, cat])}>{blocked.includes(cat) && <Ban size={14} style={{ verticalAlign: -2, marginRight: 4 }} />}{cat}</button>)}</div>
          <span className="hint">ör. "Paketli" ya da "Tatlı" kapatılırsa kasada bu ürünler {s.firstName} için kilitlenir.</span>
        </fieldset>
      </section>

      <section className="card">
        <h2>5. Acil durumda aranacak kişi</h2>
        <div className="form cols">
          <label>Ad soyad<input value={emName} onChange={e => setEmName(e.target.value)} /></label>
          <label>Telefon<input value={emPhone} onChange={e => setEmPhone(e.target.value)} inputMode="tel" /></label>
        </div>
      </section>

      <section className="card">
        <h2>6. Bildirim tercihleri</h2>
        <p className="small muted">Hangi durumda, hangi kanaldan haber almak istediğinizi seçin. Arama yalnızca alerji gibi acil durumlarda yapılır.</p>
        <label className="check"><input type="checkbox" checked={c.bildirim} onChange={e => setC({ ...c, bildirim: e.target.checked })} /><span><strong>Bildirim almak istiyorum</strong><span className="hint">Kapatırsanız hiçbir bildirim gönderilmez; bilgileri yine bu uygulamada görürsünüz.</span></span></label>
        {c.bildirim && <>
          <div className="form cols">
            <label>Telefon (SMS ve arama için)<input value={prefs.phone} onChange={e => setPrefs({ ...prefs, phone: e.target.value })} inputMode="tel" placeholder="05xx xxx xx xx" /></label>
            <label>Düşük burs bakiyesi eşiği (₺)<input value={lowBal} onChange={e => setLowBal(e.target.value.replace(/[^\d,]/g, ''))} inputMode="decimal" /><span className="hint">Burs bakiyesi {lowBal ? tl(Math.round(Number(lowBal.replace(',', '.')) * 100)) : '—'} altına inince haber verilir (yalnızca burslu öğrenciler).</span></label>
          </div>
          <div className="table-wrap" style={{ marginTop: 12 }}><table className="ev-table">
            <thead><tr><th>Durum</th>{CHANNELS.map(ch => <th key={ch} className="num" style={{ textAlign: 'center' }}>{CHANNEL_LABELS[ch]}</th>)}</tr></thead>
            <tbody>{NOTIFY_EVENTS.map(e => <tr key={e.id}>
              <td><b className="small">{e.label}</b>{e.hint && <div className="hint">{e.hint}</div>}</td>
              {CHANNELS.map(ch => <td key={ch} className="c">{(e.channels as readonly Channel[]).includes(ch)
                ? <input type="checkbox" aria-label={`${e.label}: ${CHANNEL_LABELS[ch]}`} checked={has(e.id, ch)} onChange={() => flip(e.id, ch)} />
                : <span className="muted" aria-hidden>—</span>}</td>)}
            </tr>)}</tbody>
          </table></div>
          <p className="hint" style={{ marginTop: 8 }}>Demo: e-posta, SMS ve arama gerçekten gönderilmez; bildirimler uygulamadaki zil simgesinde görünür.</p>
        </>}
      </section>

      <section className="card">
        <h2>7. Öğrencinin PIN'i</h2>
        <p className="small muted">{s.firstName} bu PIN ile kendi cihazından aldıklarını{s.scholarship ? ' ve burs bakiyesini' : ''} görür. Kasa ekranında bakiye tutarı gösterilmez; böylece arkadaşları göremez. {s.pinSet && 'Değiştirmek istemiyorsanız boş bırakın.'}</p>
        <label className="field" style={{ maxWidth: 220 }}>Yeni PIN (4–6 rakam)<input type="password" inputMode="numeric" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} autoComplete="new-password" /></label>
      </section>

      <section className="card">
        <h2>8. Onaylar (KVKK)</h2>
        <label className="check"><input type="checkbox" checked={c.kvkk} onChange={e => setC({ ...c, kvkk: e.target.checked })} /><span><strong>Aydınlatma metnini okudum.</strong><span className="hint">Okul numarası, sınıf ve alışveriş kayıtları kantin hizmeti için işlenir. (Demo metin.)</span></span></label>
        <label className="check"><input type="checkbox" checked={c.saglik} onChange={e => setC({ ...c, saglik: e.target.checked })} /><span><strong>Sağlık verisi için açık rıza veriyorum.</strong><span className="hint">Alerji bilgisi özel nitelikli kişisel veridir. Kantinci yalnızca alerjen adını ve önemini görür.</span></span></label>
        <label className="check"><input type="checkbox" checked={c.fotograf} onChange={e => setC({ ...c, fotograf: e.target.checked })} /><span><strong>Fotoğraf için izin veriyorum.</strong><span className="hint">Yalnızca kasada kimlik doğrulama için gösterilir. İzni kaldırırsanız fotoğraf silinir.</span></span></label>
      </section>

      <ErrorBox error={act.error} />
      {missing && <p className="warn-box small" role="status">{missing}</p>}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Link className="btn ghost" to="/veli">Vazgeç</Link>
        <button className="btn primary lg" disabled={act.busy || !!missing} onClick={save}>{act.busy ? 'Kaydediliyor…' : 'Formu kaydet'}</button>
      </div>
    </div>}
  </ParentShell>;
}
