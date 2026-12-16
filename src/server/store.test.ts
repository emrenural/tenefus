import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, ApiError, type FormInput } from './store.ts';
import { createApp } from './app.ts';
import { DEMO_PASSWORD, DEMO_PIN } from './seed.ts';
import { DEFAULT_PREFS, type Session } from '../shared/types.ts';

const fresh = () => new Store(':memory:');
const err = (fn: () => unknown, code: string) => assert.throws(fn, (e: unknown) => e instanceof ApiError && e.code === code);
const product = (st: Store, s: Session, name: string) => st.products(s).find(p => p.name === name)!;
const login = (st: Store, u: string) => st.login(u, DEMO_PASSWORD);
const baseForm = (over: Partial<FormInput> = {}): FormInput => ({
  allergies: [], diets: [], notes: '', emergencyName: 'x', emergencyPhone: '1', dailyLimit: null, blockedCategories: [],
  prefs: DEFAULT_PREFS, consents: { kvkk: true, saglik: true, fotograf: false, bildirim: true }, ...over,
});

test('hayati alerji hiçbir koşulda satılamaz, girişim kayda geçer ve veliye bildirilir', () => {
  const st = fresh(); const k = login(st, 'kantin.cinar');
  const elif = st.cashierLookup(k, '1001');
  const pb = product(st, k, 'Fıstık ezmeli sandviç');
  err(() => st.checkout(k, { studentId: elif.id, items: [{ productId: pb.id, qty: 1 }], overrideReason: 'veli izin verdi', acknowledgeWarnings: true }), 'ALERJI_YASAK');
  assert.ok(st.auditLog(login(st, 'okul.cinar')).some(a => a.action === 'alerji.engellendi'));
  const ayse = login(st, 'ayse@ornek.com');
  assert.ok(st.myNotifications(ayse).some(n => n.event === 'alerji_engel'));
});

test('ciddi alerji gerekçe ister, uyarılar onay ister; satış bakiyeden ve stoktan düşer', () => {
  const st = fresh(); const k = login(st, 'kantin.cinar');
  const s = st.cashierLookup(k, '1003'); // gluten: ciddi
  err(() => st.checkout(k, { studentId: s.id, items: [{ productId: product(st, k, 'Kaşarlı tost').id, qty: 1 }], acknowledgeWarnings: true }), 'ALERJI_ENGEL');
  err(() => st.checkout(k, { studentId: s.id, items: [{ productId: product(st, k, 'Patlamış mısır').id, qty: 1 }] }), 'UYARI_ONAY');
  const elma = product(st, k, 'Elma');
  const bal = st.balance(s.id);
  st.checkout(k, { studentId: s.id, items: [{ productId: elma.id, qty: 2 }] });
  assert.equal(st.balance(s.id), bal - elma.price * 2);
  assert.equal(product(st, k, 'Elma').stock, elma.stock! - 2);
});

test('bakiye yetmezse hata tutar söylemez; nakit ödeme bakiyeden düşmez', () => {
  const st = fresh(); const k = login(st, 'kantin.cinar');
  const s = st.cashierLookup(k, '1014'); // formu yok, harçlık yüklenmemiş
  const ihlamur = product(st, k, 'Ihlamur');
  try { st.checkout(k, { studentId: s.id, items: [{ productId: ihlamur.id, qty: 20 }] }); assert.fail('satış olmamalıydı'); }
  catch (e) { assert.ok(e instanceof ApiError); assert.equal(e.code, 'BAKIYE_YETERSIZ'); assert.ok(!/₺|\d/.test(e.message)); }
  const bal = st.balance(s.id);
  const sale = st.checkout(k, { studentId: s.id, items: [{ productId: ihlamur.id, qty: 20 }], method: 'nakit' });
  assert.equal(sale.method, 'nakit');
  assert.equal(st.balance(s.id), bal);
});

test('nakit alışverişi yalnızca sistem yöneticisi, veli ve öğrenci görür', () => {
  const st = fresh(); const k = login(st, 'kantin.cinar');
  const nehir = st.cashierLookup(k, '1003');
  const sale = st.checkout(k, { studentId: nehir.id, items: [{ productId: product(st, k, 'Elma').id, qty: 1 }], method: 'nakit' });
  const kSale = st.sales(k).find(x => x.id === sale.id)!;
  assert.equal(kSale.studentId, null);
  assert.equal(kSale.studentNumber, '');
  assert.equal(st.sales(login(st, 'admin'), 'cinar').find(x => x.id === sale.id)!.studentId, nehir.id);
  err(() => st.sales(login(st, 'okul.cinar')), 'YETKI_YOK');
  const mehmet = login(st, 'mehmet@ornek.com');
  assert.ok(st.childDetail(mehmet, nehir.id).sales.some(x => x.id === sale.id && x.method === 'nakit'));
  const me = st.studentMe(st.studentLogin('CINAR', '1003', DEMO_PIN));
  assert.ok(me.today.some(x => x.id === sale.id));
});

test('okul yönetimi ciroyu ve satış kayıtlarını görmez; bakiyeleri ve kısıtları görür', () => {
  const st = fresh();
  const o = login(st, 'okul.cinar');
  assert.equal(st.overview(o).money, null);
  assert.ok(st.overview(login(st, 'kantin.cinar')).money!.week.length === 7);
  assert.ok(!st.auditLog(o).some(a => a.action.startsWith('satis.')));
  const list = st.students(o);
  assert.ok(list.every(s => typeof s.balance === 'number'));
  const elif = list.find(s => s.number === '1001')!;
  const prof = st.studentProfile(o, elif.id) as unknown as Record<string, unknown> & ReturnType<Store['studentProfile']>;
  assert.ok(prof.groups.yasak.some(p => p.name === 'Fıstık ezmeli sandviç'));
  assert.ok(prof.groups.kisit.some(p => p.name === 'Patlamış mısır'));
  assert.equal('sales' in prof, false);
});

test('stok: tükenen ürün satılmaz, mal girişi/fire/sayım ve iade stoğu günceller', () => {
  const st = fresh(); const k = login(st, 'kantin.cinar');
  const s = st.cashierLookup(k, '1002');
  const kefir = product(st, k, 'Kefir');
  assert.equal(kefir.stock, 0);
  err(() => st.checkout(k, { studentId: s.id, items: [{ productId: kefir.id, qty: 1 }] }), 'STOK_YETERSIZ');
  st.stockMove(k, { productId: kefir.id, kind: 'giris', qty: 12, note: 'Tedarikçi' });
  err(() => st.stockMove(k, { productId: kefir.id, kind: 'fire', qty: 2, note: '' }), 'GEREKCE_GEREKLI');
  st.stockMove(k, { productId: kefir.id, kind: 'fire', qty: 2, note: 'SKT geçti' });
  const sale = st.checkout(k, { studentId: s.id, items: [{ productId: kefir.id, qty: 3 }] });
  assert.equal(product(st, k, 'Kefir').stock, 7);
  st.refund(k, sale.id, 'yanlış ürün', true);
  assert.equal(product(st, k, 'Kefir').stock, 10);
  st.stockMove(k, { productId: kefir.id, kind: 'sayim', qty: 4, note: '' });
  assert.equal(product(st, k, 'Kefir').stock, 4);
  assert.deepEqual(st.stockHistory(k, undefined, kefir.id).slice(0, 4).map(m => m.kind), ['sayim', 'iade', 'satis', 'fire']);
});

test('veli kısıtı: kapatılan kategori satılmaz, günlük limit bakiyeden harcamayı sınırlar', () => {
  const st = fresh(); const k = login(st, 'kantin.cinar');
  const elif = st.cashierLookup(k, '1001'); // Paketli kapalı, günlük limit ₺100
  err(() => st.checkout(k, { studentId: elif.id, items: [{ productId: product(st, k, 'Patlamış mısır').id, qty: 1 }], acknowledgeWarnings: true }), 'VELI_KISIT');
  err(() => st.checkout(k, { studentId: elif.id, items: [{ productId: product(st, k, 'Kaşarlı tost').id, qty: 3 }] }), 'GUNLUK_LIMIT');
});

test('çocuk ekleme: okul kaydındaki e-posta eşleşirse bağlanır, yoksa okul onayına düşer', () => {
  const st = fresh();
  const mehmet = login(st, 'mehmet@ornek.com');
  err(() => st.addChild(mehmet, { schoolId: 'cinar', number: '1005', firstName: 'Yanlış', relation: 'Baba' }), 'ESLESME_YOK');
  assert.equal(st.addChild(mehmet, { schoolId: 'cinar', number: '1005', firstName: 'defne', relation: 'Baba' }).status, 'baglandi');
  const ayse = login(st, 'ayse@ornek.com');
  assert.equal(st.addChild(ayse, { schoolId: 'cinar', number: '1002', firstName: 'Yusuf', relation: 'Teyze' }).status, 'onay_bekliyor');
  assert.equal(st.myChildren(ayse).children.length, 2);
  const o = login(st, 'okul.cinar');
  const req = st.guardianRequests(o)[0];
  err(() => st.decideRequest(login(st, 'okul.lale'), req.id, true), 'YETKI_YOK');
  st.decideRequest(o, req.id, true);
  assert.equal(st.myChildren(ayse).children.length, 3);
});

test('kardeşlerin soyadı veliyle aynı', () => {
  const st = fresh();
  for (const u of ['ayse@ornek.com', 'mehmet@ornek.com']) {
    const s = login(st, u);
    const last = s.name.split(' ').pop();
    assert.ok(st.myChildren(s).children.every(c => c.lastName === last));
  }
});

test('destek programı: bağışçı kimlik görmez, küçük grupta sayı gizlenir, okul onaylayınca bakiyeye eklenir', () => {
  const st = fresh();
  const donor = login(st, 'bag' + 'is@ornek.com');
  assert.equal(st.previewProgram(donor, { schoolId: 'cinar', criteria: { disability: true } }).count, null); // 2 öğrenci → gizli
  const girls = st.previewProgram(donor, { schoolId: 'cinar', criteria: { gender: 'kiz' } }).count!;
  assert.ok(girls >= 3);
  const prog = st.createProgram(donor, { title: 'Kızlara destek', message: '', schoolId: 'cinar', criteria: { gender: 'kiz' }, amount: 5000, maxStudents: 50 });
  err(() => st.decideProgram(login(st, 'okul.lale'), prog.id, true), 'YETKI_YOK');
  const o = login(st, 'okul.cinar');
  const before = st.students(o).filter(s => s.gender === 'kiz').map(s => s.balance!);
  const done = st.decideProgram(o, prog.id, true);
  assert.equal(done.distributedCount, girls);
  assert.ok(done.recipients!.length === girls);
  const after = st.students(o).filter(s => s.gender === 'kiz').map(s => s.balance!);
  assert.deepEqual(after, before.map(b => b + 5000));
  const donorView = st.programs(donor).find(p => p.id === prog.id)! as unknown as Record<string, unknown>;
  assert.equal('recipients' in donorView, false);
  // Tüm okullara yönelik programı okul yönetimi onaylayamaz
  const all = st.programs(login(st, 'admin')).find(p => p.schoolId === null && p.status === 'bekliyor')!;
  err(() => st.decideProgram(o, all.id, true), 'YETKI_YOK');
});

test('kriterler: uzun süredir harçlık yüklenmeyen ve yaş aralığı', () => {
  const st = fresh(); const a = login(st, 'admin');
  const names = (c: Parameters<Store['matchStudents']>[0]) => st.matchStudents(c, 'cinar').map(r => r.first_name as string);
  const idle = names({ noTopupDays: 14 });
  for (const n of ['Asel', 'Ömer', 'Lina', 'Mert']) assert.ok(idle.includes(n), n);
  assert.ok(!idle.includes('Elif'));
  assert.equal(st.previewProgram(a, { schoolId: 'lale', criteria: { ageMax: 12 } }).count, 0);
});

test('bildirim tercihi: SMS için telefon şart; anlık alışveriş bildirimi seçilen kanalla düşer', () => {
  const st = fresh();
  const mehmet = login(st, 'mehmet@ornek.com');
  const kerem = st.myChildren(mehmet).children.find(c => c.firstName === 'Kerem')!;
  const prefs = { phone: '', lowBalance: 5000, events: { anlik: ['sms' as const] } };
  err(() => st.saveForm(mehmet, kerem.id, baseForm({ prefs })), 'TELEFON_GEREKLI');
  st.saveForm(mehmet, kerem.id, baseForm({ prefs: { ...prefs, phone: '0533 444 55 66' }, allergies: [{ allergen: 'sut', severity: 'hafif' }] }));
  const k = login(st, 'kantin.cinar');
  st.checkout(k, { studentId: kerem.id, items: [{ productId: product(st, k, 'Elma').id, qty: 1 }] });
  const n = st.myNotifications(mehmet).find(x => x.event === 'anlik')!;
  assert.deepEqual(n.channels, ['sms']);
});

test('alerji kaydetmek için sağlık verisi rızası zorunlu', () => {
  const st = fresh(); const ayse = login(st, 'ayse@ornek.com');
  const kid = st.myChildren(ayse).children[0];
  const consents = { kvkk: true, saglik: false, fotograf: false, bildirim: true };
  err(() => st.saveForm(ayse, kid.id, baseForm({ consents, allergies: [{ allergen: 'susam', severity: 'hafif' }] })), 'RIZA_GEREKLI');
});

test('okullar ve veliler birbirinin verisini göremez', () => {
  const st = fresh(); const k = login(st, 'kantin.lale');
  err(() => st.products(k, 'cinar'), 'YETKI_YOK');
  const cinarStudent = st.cashierLookup(login(st, 'kantin.cinar'), '1004');
  err(() => st.cashierBalance(k, cinarStudent.id), 'YETKI_YOK');
  err(() => st.childDetail(login(st, 'mehmet@ornek.com'), st.myChildren(login(st, 'ayse@ornek.com')).children[0].id), 'OGRENCI_YOK');
  err(() => st.cashierBalance(login(st, 'okul.cinar'), cinarStudent.id), 'YETKI_YOK');
});

test('öğrenci kendi cihazından PIN ile girer; işlem kaydı değiştirilemez', () => {
  const st = fresh();
  err(() => st.studentLogin('CINAR', '1001', '0000'), 'GIRIS_HATALI');
  const s = st.studentLogin('cinar', '1001', DEMO_PIN);
  assert.equal(st.studentMe(s).student.number, '1001');
  err(() => st.products(s), 'YETKI_YOK');
  assert.throws(() => st.db.exec('UPDATE audit SET action = 1'));
  assert.throws(() => st.db.exec('DELETE FROM audit'));
});

test('HTTP: CSRF olmadan satış yapılamaz; aynı Idempotency-Key iki kez satış yapmaz', async () => {
  const st = fresh(); const app = createApp(st);
  const res = await app.request('/api/v1/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'kantin.cinar', password: DEMO_PASSWORD }) });
  const sess = await res.json() as { csrfToken: string };
  const cookie = res.headers.get('Set-Cookie')!.split(';')[0];
  const lookup = await (await app.request('/api/v1/cashier/lookup?number=1007', { headers: { Cookie: cookie } })).json() as { id: string };
  const prods = await (await app.request('/api/v1/products', { headers: { Cookie: cookie } })).json() as { id: string; name: string }[];
  const body = JSON.stringify({ studentId: lookup.id, items: [{ productId: prods.find(p => p.name === 'Elma')!.id, qty: 1 }] });
  assert.equal((await app.request('/api/v1/sales', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body })).status, 403);
  const before = st.balance(lookup.id);
  const h = { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': sess.csrfToken, 'Idempotency-Key': 'abc' };
  const a = await (await app.request('/api/v1/sales', { method: 'POST', headers: h, body })).json() as { id: string };
  const b = await (await app.request('/api/v1/sales', { method: 'POST', headers: h, body })).json() as { id: string };
  assert.equal(a.id, b.id);
  assert.equal(before - st.balance(lookup.id), 1000);
});
