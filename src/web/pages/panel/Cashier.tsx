import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Ban, Banknote, Check, Delete, Eye, Minus, Plus, Search, ShieldExclamationPoint, Trash2, UserRound, Wallet, X, ProductIcon } from '../../icons.tsx';
import { checkProduct, FLAG_LABELS } from '../../../shared/allergy.ts';
import { allergenLabel, dietLabel } from '../../../shared/allergens.ts';
import { tl, type CashierStudent, type LineFlag, type PayMethod, type Product, type Sale } from '../../../shared/types.ts';
import { ClientError, get, send } from '../../api.ts';
import { toast } from '../../toast.tsx';
import { AllergyChips, Avatar, Empty, ErrorBox, Loading, useAction, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';

type Line = { product: Product; qty: number };
const maxQty = (p: Product) => Math.min(20, p.stock ?? 20);

/**
 * Kantin kasası (tablet). Akış: numara → öğrenci kartı (fotoğraf + alerji) → ürün seç → anında kontrol → satış.
 * Ödeme nakittir. Yalnızca burslu öğrencide "Burs bakiyesinden" seçeneği çıkar; bakiye tutarı ekranda durmaz,
 * öğrenci sorarsa kantinci kısa süreliğine açar (kayda geçer).
 */
export function Cashier({ ctx }: { ctx: Ctx }) {
  const products = useLoad(() => get<Product[]>(`/products?${ctx.q}`), [ctx.schoolId]);
  const [number, setNumber] = useState('');
  const [student, setStudent] = useState<CashierStudent | null>(null);
  const [cart, setCart] = useState<Line[]>([]);
  const [cat, setCat] = useState('Tümü');
  const [query, setQuery] = useState('');
  const [ack, setAck] = useState(false);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<Sale | null>(null);
  const [notEnough, setNotEnough] = useState(false);
  const [method, setMethod] = useState<PayMethod>('nakit');
  const lookup = useAction();
  const sale = useAction();
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => { setMethod('nakit'); setStudent(null); setCart([]); setNumber(''); setAck(false); setReason(''); setDone(null); setNotEnough(false); sale.setError(null); lookup.setError(null); setTimeout(() => inputRef.current?.focus(), 0); };
  useEffect(() => { if (!done) return; const t = setTimeout(reset, 6000); return () => clearTimeout(t); }, [done]); // eslint-disable-line react-hooks/exhaustive-deps

  const find = (e?: FormEvent) => {
    e?.preventDefault();
    if (!number.trim()) return;
    lookup.run('lookup', () => get<CashierStudent>(`/cashier/lookup?${ctx.q}&number=${encodeURIComponent(number.trim())}`)).then(s => {
      if (s) { setMethod('nakit'); setStudent(s); setCart([]); setAck(false); setReason(''); setDone(null); setNotEnough(false); sale.setError(null); }
    });
  };

  const flagged = useMemo(() => {
    const m = new Map<string, { flag: LineFlag; reasons: string[] }>();
    if (student) for (const p of products.data || []) m.set(p.id, checkProduct(p, student.allergies, student.blockedCategories));
    return m;
  }, [products.data, student]);

  const cats = ['Tümü', ...new Set((products.data || []).map(p => p.category))];
  const shown = (products.data || []).filter(p => (cat === 'Tümü' || p.category === cat) && p.name.toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr')));
  const add = (p: Product) => {
    if (!student) { inputRef.current?.focus(); toast('Önce öğrenci numarasını girin', 'info'); return; }
    const f = flagged.get(p.id)!;
    if (f.flag === 'yasak' || f.flag === 'kisit') {
      toast(f.flag === 'yasak' ? `${p.name}: ${student.firstName} için hayati alerji riski. Satılamaz.` : `${p.name}: veli bu kategoriyi kapattı. Satılamaz.`, 'err');
      send('/cashier/blocked', { studentId: student.id, productId: p.id }).catch(() => {}); return;
    }
    if (p.stock === 0) { toast(`${p.name} tükendi.`, 'info'); return; }
    setDone(null); setNotEnough(false);
    setCart(c => c.some(l => l.product.id === p.id) ? c.map(l => l.product.id === p.id ? { ...l, qty: Math.min(maxQty(p), l.qty + 1) } : l) : [...c, { product: p, qty: 1 }]);
  };
  const setQty = (id: string, d: number) => setCart(c => c.flatMap(l => l.product.id !== id ? [l] : l.qty + d <= 0 ? [] : [{ ...l, qty: Math.min(maxQty(l.product), l.qty + d) }]));
  const total = cart.reduce((t, l) => t + l.product.price * l.qty, 0);
  const hasWarn = cart.some(l => flagged.get(l.product.id)?.flag === 'uyari');
  const hasBlock = cart.some(l => flagged.get(l.product.id)?.flag === 'engel');
  const canPay = student && cart.length && (!hasWarn || ack) && (!hasBlock || reason.trim().length >= 5);

  const pay = () => {
    if (!student) return;
    setNotEnough(false);
    const items = cart.map(l => ({ productId: l.product.id, qty: l.qty }));
    sale.run(`sale:${student.id}:${method}:${JSON.stringify(items)}:${reason}`, key => send<Sale>('/sales', { schoolId: ctx.schoolId, studentId: student.id, items, method, acknowledgeWarnings: ack, ...(hasBlock ? { overrideReason: reason } : {}) }, { key }))
      .then(r => { if (r) { setDone(r); setCart([]); setAck(false); setReason(''); products.refresh(); } });
  };
  useEffect(() => {
    if (!(sale.error instanceof ClientError)) return;
    if (sale.error.code === 'BAKIYE_YETERSIZ') { setNotEnough(true); sale.setError(null); }
    if (sale.error.code === 'STOK_YETERSIZ') products.refresh();
  }, [sale.error]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="pos">
    <div className="pos-left">
      <form className="lookup" onSubmit={find}>
        <input ref={inputRef} autoFocus value={number} onChange={e => setNumber(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="Okul numarası" aria-label="Okul numarası" />
        <button className="btn primary lg" disabled={lookup.busy}><Search size={20} /> Bul</button>
      </form>
      <ErrorBox error={lookup.error} />

      {student ? <WhoCard student={student} onClear={reset} />
        : <div className="card"><div className="grid2" style={{ alignItems: 'center' }}>
          <div className="empty-who"><UserRound size={36} /><b>Öğrenci numarasını sorun</b><span className="small">Fotoğraf ve alerji bilgisi burada görünür. Fotoğraftaki öğrenciyle karşınızdaki aynı mı, kontrol edin.</span></div>
          <div className="keypad" aria-label="Sayı tuşları">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(n => <button key={n} type="button" onClick={() => setNumber(x => (x + n).slice(0, 8))}>{n}</button>)}
            <button type="button" onClick={() => setNumber(x => x.slice(0, -1))} aria-label="Sil"><Delete size={22} /></button>
            <button type="button" onClick={() => setNumber(x => (x + '0').slice(0, 8))}>0</button>
            <button type="button" className="go" onClick={() => find()}>Bul</button>
          </div>
        </div></div>}

      <div className="card" style={{ padding: 16 }}>
        <div className="toolbar" style={{ marginBottom: 10 }}>
          <div className="tabs" style={{ flex: '1 1 100%' }}>{cats.map(c => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}</div>
          <div className="search"><Search size={18} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Ürün ara" aria-label="Ürün ara" /></div>
        </div>
        <ErrorBox error={products.error} onRetry={products.refresh} />
        {!products.data ? <Loading /> : !shown.length ? <Empty>Ürün bulunamadı.</Empty> :
          <div className="tiles">{shown.map(p => {
            const f = student ? flagged.get(p.id)! : null;
            const inCart = cart.find(l => l.product.id === p.id)?.qty;
            const out = p.stock === 0;
            return <button key={p.id} className={`tile ${f?.flag || ''} ${out ? 'out' : ''}`} onClick={() => add(p)} aria-disabled={f?.flag === 'yasak' || f?.flag === 'kisit' || out}
              aria-label={`${p.name}, ${tl(p.price)}${f && f.flag !== 'uygun' ? `, ${FLAG_LABELS[f.flag]}` : ''}${out ? ', tükendi' : ''}`}>
              {!!inCart && <span className="qty">{inCart}</span>}
              {f && f.flag !== 'uygun' ? <span className="flag">{f.flag === 'uyari' ? <span className="badge warn">Dikkat</span> : f.flag === 'kisit' ? <span className="badge muted"><Ban size={12} /> Veli kısıtı</span> : <span className="badge allergy hayati">{f.flag === 'yasak' ? 'Satılamaz' : 'Alerji'}</span>}</span>
                : out ? <span className="flag"><span className="badge muted">Tükendi</span></span>
                : p.stock !== null && p.stock <= p.lowAt ? <span className="flag"><span className="badge warn">Son {p.stock}</span></span> : null}
              <ProductIcon icon={p.icon} size={52} className="emo" />
              <b>{p.name}</b>
              <span className="price">{tl(p.price)}</span>
              {f && f.flag !== 'uygun' && <span className="why">{f.reasons[0]}</span>}
              {!p.verified && !f && <span className="small muted">İçerik doğrulanmadı</span>}
            </button>;
          })}</div>}
      </div>
    </div>

    {cart.length > 0 && !done && <button className="pos-float" onClick={() => document.getElementById('sepet')?.scrollIntoView({ behavior: 'smooth' })}>
      Sepet · {cart.reduce((n, l) => n + l.qty, 0)} ürün <span>{tl(total)}</span></button>}
    <aside className="pos-right">
      <div className="card ticket" id="sepet">
        <div className="spread"><h2>Sepet</h2>{cart.length > 0 && <button className="btn ghost sm" onClick={() => setCart([])}><Trash2 size={16} /> Temizle</button>}</div>
        {done ? <div className="done" role="status">
          <span className="tick"><Check size={34} /></span>
          <h2>Satış tamam · #{done.code}</h2>
          <p className="muted small" style={{ margin: 0 }}>{done.studentName} · {tl(done.total)}{done.method === 'nakit' ? ' · nakit' : ''}<br />Veli bilgilendirmesine eklendi.</p>
          <button className="btn primary" onClick={reset}>Sonraki öğrenci</button>
        </div> : !cart.length ? <div className="empty-who" style={{ marginTop: 10 }}>{student ? 'Ürünlere dokunarak ekleyin.' : 'Önce öğrenciyi bulun.'}</div> : <>
          <ul className="lines">{cart.map(l => {
            const f = flagged.get(l.product.id)!;
            return <li key={l.product.id}>
              <span className="line-name"><ProductIcon icon={l.product.icon} size={34} /><span><b>{l.product.name}</b><br /><span className="small muted tnum">{tl(l.product.price)}</span></span></span>
              <span className="stepper"><button aria-label="Azalt" onClick={() => setQty(l.product.id, -1)}><Minus size={16} /></button><span>{l.qty}</span><button aria-label="Arttır" onClick={() => setQty(l.product.id, 1)}><Plus size={16} /></button></span>
              <b className="tnum">{tl(l.product.price * l.qty)}</b>
              {f.flag !== 'uygun' && <span className={`reasons ${f.flag === 'uyari' ? 'warn-box' : 'allergy-box'}`} style={{ padding: '6px 10px' }}>{f.reasons.join(' · ')}</span>}
            </li>;
          })}</ul>
          <div className="total"><span className="muted">{cart.reduce((n, l) => n + l.qty, 0)} ürün</span><strong>{tl(total)}</strong></div>
          {student?.scholarship ? <div className="seg" role="group" aria-label="Ödeme yöntemi" style={{ marginBottom: 0 }}>
            <button aria-pressed={method === 'nakit'} onClick={() => { setMethod('nakit'); setNotEnough(false); }}><Banknote size={16} style={{ verticalAlign: -3 }} /> Nakit</button>
            <button aria-pressed={method === 'bakiye'} onClick={() => { setMethod('bakiye'); setNotEnough(false); }}><Wallet size={16} style={{ verticalAlign: -3 }} /> Burs bakiyesinden</button>
          </div> : <p className="hint" style={{ margin: 0 }}><Banknote size={14} style={{ verticalAlign: -2 }} /> Ödeme nakit. Alerji kontrolü ve veli bilgilendirmesi aynen uygulanır.</p>}
          {student?.scholarship && method === 'nakit' && <p className="hint" style={{ margin: 0 }}>Nakit alındı; burs bakiyesinden düşülmez. Satış listenizde öğrencinin kimliği gizli görünür.</p>}

          {hasBlock && <div className="allergy-box">
            <b><ShieldExclamationPoint size={18} style={{ verticalAlign: -3 }} /> Ciddi alerji riski</b>
            <p className="small" style={{ margin: '4px 0 8px' }}>Bu ürünü satmak için gerekçe yazın. Gerekçe kayda geçer ve veliye bildirilir. Emin değilseniz ürünü sepetten çıkarın.</p>
            <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="ör. Veli bugün telefonla izin verdi" style={{ minHeight: 60 }} />
          </div>}
          {hasWarn && <label className="check warn-box" style={{ padding: '8px 12px' }}><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} /><span><b>Uyarıları öğrenciyle konuştum.</b><span className="hint" style={{ display: 'block' }}>Eser miktar ya da doğrulanmamış içerik.</span></span></label>}
          {notEnough && <div className="notice small" role="status"><b>Burs bakiyesi bu sepet için yetmiyor.</b> Öğrenciye sessizce söyleyin; nakit ödeyebilir ya da daha küçük bir seçim yapabilir. Tutarı yüksek sesle söylemeyin.
            <button className="btn soft sm" style={{ marginTop: 6 }} onClick={() => { setMethod('nakit'); setNotEnough(false); }}><Banknote size={14} /> Nakit öde</button></div>}
          <ErrorBox error={sale.error} />
          <button className="btn primary block lg" disabled={!canPay || sale.busy} onClick={pay}>{sale.busy ? 'İşleniyor…' : `${method === 'nakit' ? 'Nakit al' : 'Burs bakiyesinden öde'} · ${tl(total)}`}</button>
        </>}
      </div>
    </aside>
  </div>;
}

function WhoCard({ student, onClear }: { student: CashierStudent; onClear: () => void }) {
  const critical = student.allergies.filter(a => a.severity === 'hayati');
  return <div className="card" style={critical.length ? { borderColor: 'var(--allergy)', borderWidth: 2 } : undefined}>
    <div className="who">
      <Avatar seed={student.avatarSeed} photo={student.photo} size={112} label={`${student.firstName} ${student.lastName}`} />
      <div style={{ minWidth: 0 }}>
        <div className="spread" style={{ alignItems: 'flex-start' }}>
          <div><h2>{student.firstName} {student.lastName}</h2><div className="meta">{student.className} · No {student.number}</div></div>
          <button className="icon-btn" onClick={onClear} aria-label="Öğrenciyi değiştir" title="Öğrenciyi değiştir"><X size={18} /></button>
        </div>
        <AllergyChips allergies={student.allergies} />
        {student.diets.length > 0 && <div className="row" style={{ marginTop: 6 }}>{student.diets.map(d => <span key={d} className="badge">{dietLabel(d)}</span>)}</div>}
        {critical.length > 0 && <div className="who-alert" role="alert"><ShieldExclamationPoint size={20} style={{ flex: 'none' }} /> HAYATİ ALERJİ: {critical.map(c => allergenLabel(c.allergen).toLocaleUpperCase('tr')).join(', ')}. Riskli ürünler kilitlendi.</div>}
        {student.blockedCategories.length > 0 && <div className="row" style={{ marginTop: 6 }}>{student.blockedCategories.map(c => <span key={c} className="badge muted"><Ban size={12} /> {c} kapalı</span>)}</div>}
        {student.notes && <p className="small" style={{ marginTop: 8, marginBottom: 0 }}><b>Veli notu:</b> {student.notes}</p>}
        {!student.formCompleted && <p className="warn-box small" style={{ marginTop: 8, marginBottom: 0 }}>Veli dönem başı formunu doldurmadı; alerji bilgisi eksik olabilir.</p>}
      </div>
    </div>
    {student.scholarship && <BalancePeek studentId={student.id} />}
  </div>;
}

/** Öğrenci sorarsa: kısa süre gösterilir, kendiliğinden gizlenir, her açılış kayda geçer. */
function BalancePeek({ studentId }: { studentId: string }) {
  const [val, setVal] = useState<number | null>(null);
  const act = useAction();
  useEffect(() => { setVal(null); }, [studentId]);
  useEffect(() => { if (val === null) return; const t = setTimeout(() => setVal(null), 6000); return () => clearTimeout(t); }, [val]);
  return <div className="balance-peek" style={{ marginTop: 14 }}>
    <span className="small muted">Burslu öğrenci. Bakiye gizli; öğrenci sorarsa gösterin.</span>
    <span className="row">
      <span className={`val tnum ${val !== null ? 'show' : ''}`} aria-live="polite">{val !== null ? tl(val) : '₺000,00'}</span>
      <button className="btn soft sm" disabled={act.busy || val !== null} onClick={() => act.run('peek', () => send<{ balance: number }>(`/cashier/students/${studentId}/balance`)).then(r => r && setVal(r.balance))}><Eye size={16} /> Göster</button>
    </span>
  </div>;
}
