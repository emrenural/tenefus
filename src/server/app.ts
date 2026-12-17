import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { ALLERGEN_IDS, type AllergenId } from '../shared/allergens.ts';
import { NOTIFY_EVENTS, type NotifyEvent, type Session } from '../shared/types.ts';
import { ApiError, Store } from './store.ts';
import { uid } from './db.ts';
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_PIN } from './seed.ts';

const COOKIE = 'kantin_session';
const ORIGINS = ['http://127.0.0.1:5180', 'http://localhost:5180', 'http://127.0.0.1:8790', 'http://localhost:8790'];

const allergen = z.enum(ALLERGEN_IDS as [AllergenId, ...AllergenId[]]);
const channel = z.enum(['eposta', 'sms', 'arama']);
const kurus = z.number().int().min(0).max(10_000_000);
const days = z.number().int().min(0).max(365);
const criteria = z.object({
  gender: z.enum(['kiz', 'erkek']).nullable().optional(), disability: z.boolean().optional(),
  ageMin: z.number().int().min(0).max(25).nullable().optional(), ageMax: z.number().int().min(0).max(25).nullable().optional(),
  noScholarship: z.boolean().optional(), lowSpendDays: days.nullable().optional(), lowSpendMax: kurus.nullable().optional(), balanceBelow: kurus.nullable().optional(),
});
const S = {
  login: z.object({ username: z.string().min(1).max(120), password: z.string().min(1).max(200) }),
  studentLogin: z.object({ schoolCode: z.string().min(2).max(12), number: z.string().min(1).max(12), pin: z.string().min(4).max(6) }),
  register: z.object({ name: z.string().trim().min(3).max(80), email: z.email().max(120), password: z.string().min(8, 'Şifre en az 8 karakter olmalı.').max(200), role: z.enum(['veli', 'bagisci']).optional() }),
  addChild: z.object({ schoolId: z.string().min(1), number: z.string().trim().min(1).max(12), firstName: z.string().trim().min(2, 'Çocuğunuzun adını yazın.').max(40), relation: z.string().max(30) }),
  form: z.object({
    allergies: z.array(z.object({ allergen, severity: z.enum(['hayati', 'ciddi', 'hafif']) })).max(14),
    diets: z.array(z.string().max(30)).max(10), notes: z.string().max(500),
    emergencyName: z.string().max(80), emergencyPhone: z.string().max(30),
    photo: z.string().max(400_000).nullable().optional(), pin: z.string().max(6).optional(),
    dailyLimit: z.number().int().nullable(), blockedCategories: z.array(z.string().max(40)).max(30),
    prefs: z.object({
      phone: z.string().max(30), lowBalance: kurus,
      events: z.partialRecord(z.enum(NOTIFY_EVENTS.map(e => e.id) as [NotifyEvent, ...NotifyEvent[]]), z.array(channel).max(3)),
    }),
    consents: z.object({ kvkk: z.boolean(), saglik: z.boolean(), fotograf: z.boolean(), bildirim: z.boolean() }),
  }),
  scholarship: z.object({ active: z.boolean(), amount: z.number().int().nullable().optional(), note: z.string().max(120).optional() }),
  product: z.object({
    id: z.string().optional(), schoolId: z.string().optional(), name: z.string().trim().min(2).max(80), category: z.string().trim().min(2).max(40),
    price: z.number().int(), icon: z.string().max(40), barcode: z.string().max(32), ingredients: z.string().max(1000),
    allergens: z.array(allergen).max(14), traces: z.array(allergen).max(14), verified: z.boolean(), active: z.boolean(),
    trackStock: z.boolean(), initialStock: z.number().int().min(0).max(10000).optional(), lowAt: z.number().int().min(0).max(1000),
  }),
  stock: z.object({ productId: z.string(), kind: z.enum(['giris', 'fire', 'sayim']), qty: z.number().int(), note: z.string().max(200) }),
  checkout: z.object({
    schoolId: z.string().optional(), studentId: z.string(), items: z.array(z.object({ productId: z.string(), qty: z.number().int() })).min(1).max(30),
    method: z.enum(['bakiye', 'nakit']).optional(), overrideReason: z.string().max(300).optional(), acknowledgeWarnings: z.boolean().optional(),
  }),
  refund: z.object({ reason: z.string().max(300), restock: z.boolean().optional() }),
  student: z.object({
    schoolId: z.string().optional(), number: z.string().trim().regex(/^\d{1,8}$/, 'Okul numarası rakamlardan oluşmalı.'), firstName: z.string().trim().min(2).max(40), lastName: z.string().trim().min(2).max(40),
    className: z.string().trim().min(1).max(10), gender: z.enum(['kiz', 'erkek']).nullable().optional(), birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().or(z.literal('')),
    guardianEmail: z.email().optional().or(z.literal('')),
  }),
  studentEdit: z.object({ className: z.string().trim().min(1).max(10), gender: z.enum(['kiz', 'erkek']).nullable(), birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), disability: z.boolean() }),
  school: z.object({ name: z.string().trim().min(3).max(80), city: z.string().trim().min(2).max(60), code: z.string().trim().min(3).max(10) }),
  staff: z.object({ schoolId: z.string().optional(), name: z.string().trim().min(3).max(80), username: z.string().trim().min(3).max(60), password: z.string().min(8).max(200), role: z.enum(['okul', 'kantinci']) }),
  active: z.object({ active: z.boolean() }),
  decide: z.object({ approve: z.boolean(), note: z.string().max(300).optional() }),
  preview: z.object({ criteria, schoolId: z.string().nullable() }),
  program: z.object({
    title: z.string().trim().min(3, 'Programa bir ad verin.').max(80), message: z.string().max(300), schoolId: z.string().nullable(), criteria,
    amount: z.number().int(), maxStudents: z.number().int(),
  }),
};

/**
 * `headerSession`: tek HTML sürümünde uygulama tarayıcının içinde çalışır ve çerez kullanamaz.
 * O zaman oturum anahtarı `X-Session` başlığıyla gelir, `X-Set-Session` başlığıyla döner. Sunucu sürümü çerez kullanır.
 */
export function createApp(store: Store, opts: { headerSession?: boolean } = {}) {
  const app = new Hono();
  const sid = (c: Context) => (opts.headerSession ? c.req.header('X-Session') || undefined : undefined)
    ?? c.req.header('Cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const current = (c: Context) => store.session(sid(c));
  const setCookie = (c: Context, s: Session | null) => {
    if (opts.headerSession) c.header('X-Set-Session', s ? s.id : '');
    c.header('Set-Cookie', s ? `${COOKIE}=${s.id}; HttpOnly; SameSite=Lax; Path=/` : `${COOKIE}=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/`);
  };
  const parse = async <T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> => {
    let body: unknown;
    try { body = await c.req.json(); } catch { throw new ApiError(400, 'GECERSIZ_ISTEK', 'İstek içeriği okunamadı.'); }
    const r = schema.safeParse(body);
    if (!r.success) throw new ApiError(400, 'GECERSIZ_ALAN', r.error.issues[0]?.message || 'Form alanları geçersiz.', r.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })));
    return r.data;
  };
  /** Oturum gerektiren yazma işlemleri: oturum + kaynak + CSRF kontrolü. */
  const guard = (c: Context): Session => {
    const s = current(c);
    if (!s) throw new ApiError(401, 'OTURUM_GEREKLI', 'Devam etmek için giriş yapın.');
    const origin = c.req.header('Origin');
    if (origin && !ORIGINS.includes(origin)) throw new ApiError(403, 'KAYNAK_REDDEDILDI', 'İstek kaynağı geçersiz.');
    if (c.req.header('X-CSRF-Token') !== s.csrfToken) throw new ApiError(403, 'CSRF', 'Oturum doğrulaması geçersiz. Sayfayı yenileyin.');
    return s;
  };
  const q = (c: Context, k: string) => c.req.query(k) || undefined;
  const p = (c: Context) => c.req.param('id')!;
  const me = (c: Context) => current(c)!;

  app.onError((e, c) => {
    if (e instanceof ApiError) return c.json({ code: e.code, message: e.message, details: e.details }, e.status as 400);
    console.error(e);
    return c.json({ code: 'SUNUCU_HATASI', message: 'Beklenmeyen bir sunucu hatası oluştu.', requestId: uid() }, 500);
  });

  const api = new Hono();
  api.get('/health', c => c.json({ ok: true, demo: true }));
  api.get('/demo', c => c.json({ password: DEMO_PASSWORD, pin: DEMO_PIN, accounts: DEMO_ACCOUNTS.map(a => ({ username: a.username, name: a.name, role: a.role })), students: [{ schoolCode: 'CINAR', number: '1001' }, { schoolCode: 'LALE', number: '1002' }] }));

  // Oturum
  api.get('/auth/session', c => c.json(current(c)));
  api.post('/auth/login', async c => { const b = await parse(c, S.login); const s = store.login(b.username, b.password); setCookie(c, s); return c.json(s); });
  api.post('/auth/student', async c => { const b = await parse(c, S.studentLogin); const s = store.studentLogin(b.schoolCode, b.number, b.pin); setCookie(c, s); return c.json(s); });
  api.post('/auth/register', async c => { const b = await parse(c, S.register); const s = store.register(b.name, b.email, b.password, b.role); setCookie(c, s); return c.json(s); });
  api.delete('/auth/session', c => { const id = sid(c); if (id) store.logout(id); setCookie(c, null); return c.json({ ok: true }); });

  // Veli
  api.get('/public/schools', c => c.json(store.publicSchools(me(c))));
  api.get('/parent/children', c => c.json(store.myChildren(me(c))));
  api.get('/parent/children/:id', c => c.json(store.childDetail(me(c), p(c))));
  api.post('/parent/children', async c => { const s = guard(c); return c.json(store.addChild(s, await parse(c, S.addChild))); });
  api.put('/parent/children/:id/form', async c => { const s = guard(c); return c.json(store.saveForm(s, p(c), await parse(c, S.form))); });
  // Okundu işaretlediği için GET değil POST.
  api.post('/parent/notifications', c => { const s = guard(c); return c.json(store.myNotifications(s)); });

  // Öğrenci (kendi cihazı)
  api.get('/student/me', c => c.json(store.studentMe(me(c))));

  // Personel
  api.get('/schools', c => c.json(store.schools(me(c))));
  api.post('/schools', async c => { const s = guard(c); return c.json(store.createSchool(s, await parse(c, S.school))); });
  api.get('/overview', c => c.json(store.overview(me(c), q(c, 'schoolId'))));
  api.get('/students', c => c.json(store.students(me(c), q(c, 'schoolId'))));
  api.post('/students', async c => { const s = guard(c); const b = await parse(c, S.student); return c.json(store.createStudent(s, { ...b, birthDate: b.birthDate || null, guardianEmail: b.guardianEmail || undefined })); });
  api.get('/students/:id', c => c.json(store.studentProfile(me(c), p(c))));
  api.put('/students/:id', async c => { const s = guard(c); return c.json(store.updateStudent(s, p(c), await parse(c, S.studentEdit))); });
  // Burs: öğrenciyi burslu yap / burs yükle / bursu sonlandır (okul yönetimi ve sistem yöneticisi).
  api.post('/students/:id/scholarship', async c => { const s = guard(c); const b = await parse(c, S.scholarship); return c.json(store.idem(s.id, c.req.header('Idempotency-Key'), () => store.setScholarship(s, p(c), b))); });
  api.get('/guardian-requests', c => c.json(store.guardianRequests(me(c), q(c, 'schoolId'))));
  api.post('/guardian-requests/:id', async c => { const s = guard(c); const b = await parse(c, S.decide); return c.json(store.decideRequest(s, p(c), b.approve)); });
  api.get('/cashier/lookup', c => c.json(store.cashierLookup(me(c), q(c, 'number') || '', q(c, 'schoolId'))));
  // Bakiye GET ile değil POST ile istenir: her görüntüleme kayda geçen bir eylemdir.
  api.post('/cashier/students/:id/balance', c => { const s = guard(c); return c.json(store.cashierBalance(s, p(c))); });
  api.post('/cashier/blocked', async c => { const s = guard(c); const b = await parse(c, z.object({ studentId: z.string(), productId: z.string() })); return c.json(store.logBlockedAttempt(s, b.studentId, b.productId)); });
  api.get('/products', c => c.json(store.products(me(c), q(c, 'schoolId'), q(c, 'all') === '1')));
  api.post('/products', async c => { const s = guard(c); return c.json(store.saveProduct(s, await parse(c, S.product))); });
  api.post('/stock', async c => { const s = guard(c); return c.json(store.stockMove(s, await parse(c, S.stock))); });
  api.get('/stock', c => c.json(store.stockHistory(me(c), q(c, 'schoolId'), q(c, 'productId'))));
  api.post('/sales', async c => { const s = guard(c); const b = await parse(c, S.checkout); return c.json(store.idem(s.id, c.req.header('Idempotency-Key'), () => store.checkout(s, b))); });
  api.get('/sales', c => c.json(store.sales(me(c), q(c, 'schoolId'), q(c, 'day'))));
  api.post('/sales/:id/refund', async c => { const s = guard(c); const b = await parse(c, S.refund); return c.json(store.refund(s, p(c), b.reason, b.restock ?? true)); });
  api.get('/audit', c => c.json(store.auditLog(me(c), q(c, 'schoolId'))));
  api.get('/staff', c => c.json(store.staff(me(c), q(c, 'schoolId'))));
  api.post('/staff', async c => { const s = guard(c); return c.json(store.createStaff(s, await parse(c, S.staff))); });
  api.post('/staff/:id/active', async c => { const s = guard(c); const b = await parse(c, S.active); return c.json(store.setStaffActive(s, p(c), b.active)); });
  api.get('/outbox', c => c.json(store.outbox(me(c))));
  api.post('/day-end', c => { const s = guard(c); return c.json(store.dayEnd(s)); });

  // Destek / burs programları (bağışçı, okul yönetimi, sistem yöneticisi)
  api.get('/programs', c => c.json(store.programs(me(c))));
  api.post('/programs/preview', async c => { const s = guard(c); return c.json(store.previewProgram(s, await parse(c, S.preview))); });
  api.post('/programs', async c => { const s = guard(c); return c.json(store.createProgram(s, await parse(c, S.program))); });
  api.post('/programs/:id/decide', async c => { const s = guard(c); const b = await parse(c, S.decide); return c.json(store.decideProgram(s, p(c), b.approve, b.note)); });

  app.route('/api/v1', api);
  return app;
}
