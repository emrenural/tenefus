import type { DatabaseSync } from 'node:sqlite';
import { ALLERGEN_IDS, DIETS, allergenLabel, type AllergenId } from '../shared/allergens.ts';
import { checkProduct } from '../shared/allergy.ts';
import {
  DEFAULT_PREFS, NOTIFY_EVENTS, ageOf, tl,
  type Allergy, type AuditEntry, type CashierStudent, type Channel, type Criteria, type Gender, type LedgerEntry, type LineFlag, type Notification, type NotifyEvent,
  type NotifyPrefs, type Overview, type PayMethod, type Product, type Program, type Role, type Sale, type SaleLine, type School, type Session, type StaffUser,
  type StockKind, type StockMovement, type Student,
} from '../shared/types.ts';
import { dayOf, hashSecret, hourOf, nextCounter, now, openDb, token, tx, uid, verifySecret } from './db.ts';
import { seedIfEmpty } from './seed.ts';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}
const fail = (status: number, code: string, message: string, details?: unknown): never => { throw new ApiError(status, code, message, details); };

type Row = Record<string, any>;
const json = <T>(s: string): T => JSON.parse(s) as T;
const STAFF: Role[] = ['admin', 'okul', 'kantinci'];
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
/** Bağışçıya küçük gruplar gösterilmez: 3'ten az kişi kimliği tahmin ettirebilir. */
const K_ANON = 3;
/** SQLite "Ç, Ş, İ" harflerini sona atar; okul adları Türkçe alfabeye göre sıralanır. */
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'tr');

export interface FormInput {
  allergies: Allergy[]; diets: string[]; notes: string; emergencyName: string; emergencyPhone: string;
  photo?: string | null; pin?: string; dailyLimit: number | null; blockedCategories: string[]; prefs: NotifyPrefs;
  consents: { kvkk: boolean; saglik: boolean; fotograf: boolean; bildirim: boolean };
}
export interface ProgramInput { title: string; message: string; schoolId: string | null; criteria: Criteria; amount: number; maxStudents: number }

export class Store {
  db: DatabaseSync;
  constructor(path?: string, opts: { seed?: boolean } = {}) {
    this.db = openDb(path);
    if (opts.seed !== false && seedIfEmpty(this.db)) this.seedPrograms();
  }

  one<T = Row>(sql: string, ...args: any[]) { return this.db.prepare(sql).get(...args) as T | undefined; }
  all<T = Row>(sql: string, ...args: any[]) { return this.db.prepare(sql).all(...args) as T[]; }
  run(sql: string, ...args: any[]) { return this.db.prepare(sql).run(...args); }

  // ───────────────────────── İşlem kaydı ─────────────────────────
  audit(s: Session | null, action: string, entity: string, entityId: string, detail: Record<string, unknown> = {}, schoolId?: string | null) {
    this.run('INSERT INTO audit(at, actor_id, actor_name, role, school_id, action, entity, entity_id, detail) VALUES(?,?,?,?,?,?,?,?,?)',
      now(), s?.subjectId ?? null, s?.name ?? 'Sistem', s?.role ?? 'sistem', schoolId === undefined ? s?.schoolId ?? null : schoolId, action, entity, entityId, JSON.stringify(detail));
  }

  // ───────────────────────── Oturum ─────────────────────────
  private newSession(body: Omit<Session, 'id' | 'csrfToken'>): Session {
    const s: Session = { ...body, id: token(), csrfToken: token() };
    this.run('INSERT INTO sessions VALUES(?,?,?)', s.id, JSON.stringify(s), now());
    return s;
  }
  session(id?: string | null): Session | null {
    if (!id) return null;
    const row = this.one<{ body: string }>('SELECT body FROM sessions WHERE id = ?', id);
    return row ? json<Session>(row.body) : null;
  }
  logout(id: string) { this.run('DELETE FROM sessions WHERE id = ?', id); }

  login(username: string, password: string): Session {
    const u = this.one('SELECT * FROM users WHERE username = ?', String(username || '').trim());
    if (!u || !u.active || !verifySecret(String(password || ''), u.salt, u.hash)) fail(401, 'GIRIS_HATALI', 'Kullanıcı adı veya şifre hatalı.');
    const s = this.newSession({ kind: 'user', role: u!.role, name: u!.name, subjectId: u!.id, schoolId: u!.school_id });
    this.audit(s, 'oturum.giris', 'kullanici', u!.id);
    return s;
  }

  register(name: string, email: string, password: string, role: 'veli' | 'bagisci' = 'veli'): Session {
    if (this.one('SELECT id FROM users WHERE username = ?', email)) fail(409, 'EPOSTA_KAYITLI', 'Bu e-posta ile kayıtlı bir hesap var. Giriş yapın.');
    const id = uid(), { salt, hash } = hashSecret(password);
    this.run('INSERT INTO users(id, role, school_id, name, username, salt, hash, active, created_at) VALUES(?,?,?,?,?,?,?,1,?)', id, role, null, name, email, salt, hash, now());
    const s = this.newSession({ kind: 'user', role, name, subjectId: id, schoolId: null });
    this.audit(s, `${role}.kayit`, 'kullanici', id);
    return s;
  }

  /** Öğrencinin kendi cihazından girişi: okul kodu + okul numarası + velinin belirlediği PIN. */
  studentLogin(schoolCode: string, number: string, pin: string): Session {
    const st = this.one(`SELECT s.* FROM students s JOIN schools sc ON sc.id = s.school_id WHERE sc.code = ? AND s.number = ? AND s.active = 1`, String(schoolCode || '').trim().toUpperCase(), String(number || '').trim());
    if (!st || !st.pin_hash || !verifySecret(String(pin || ''), st.pin_salt, st.pin_hash)) fail(401, 'GIRIS_HATALI', 'Okul kodu, numara veya PIN hatalı. PIN\'i velin belirler.');
    const s = this.newSession({ kind: 'student', role: 'ogrenci', name: `${st!.first_name} ${st!.last_name}`, subjectId: st!.id, schoolId: st!.school_id });
    this.audit(s, 'ogrenci.giris', 'ogrenci', st!.id);
    return s;
  }

  // ───────────────────────── Yetki ─────────────────────────
  need(s: Session | null, roles: (Role | 'ogrenci')[]): Session {
    if (!s) return fail(401, 'OTURUM_GEREKLI', 'Devam etmek için giriş yapın.');
    if (!roles.includes(s.role)) fail(403, 'YETKI_YOK', 'Bu işlem için yetkiniz yok.');
    return s;
  }
  /** Personelin çalıştığı okul. Sistem yöneticisi istediği okulu seçebilir; diğer personel kendi okuluna kilitlidir. */
  scope(s: Session, requested?: string | null): string {
    if (s.role === 'admin') {
      const id = requested || (this.one<{ id: string }>('SELECT id FROM schools ORDER BY name LIMIT 1')?.id ?? '');
      if (!this.one('SELECT id FROM schools WHERE id = ?', id)) fail(404, 'OKUL_YOK', 'Okul bulunamadı.');
      return id;
    }
    if (!s.schoolId) return fail(403, 'YETKI_YOK', 'Bu hesap bir okula bağlı değil.');
    if (requested && requested !== s.schoolId) fail(403, 'YETKI_YOK', 'Yalnızca kendi okulunuzun verilerini görebilirsiniz.');
    return s.schoolId;
  }
  private parentOf(s: Session, studentId: string) {
    if (!this.one('SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', studentId, s.subjectId)) fail(404, 'OGRENCI_YOK', 'Öğrenci bulunamadı.');
  }

  // ───────────────────────── Okullar ─────────────────────────
  schools(s: Session): School[] {
    this.need(s, STAFF);
    const rows = this.all(`SELECT sc.*, (SELECT COUNT(*) FROM students st WHERE st.school_id = sc.id AND st.active = 1) AS n FROM schools sc ${s.role === 'admin' ? '' : 'WHERE sc.id = ?'} ORDER BY sc.name`, ...(s.role === 'admin' ? [] : [s.schoolId]));
    return rows.map(r => ({ id: r.id, name: r.name, city: r.city, code: r.code, studentCount: r.n })).sort(byName);
  }
  /** Veli ve bağışçının okul seçmesi için: yalnızca ad ve şehir. */
  publicSchools(s: Session) {
    this.need(s, ['veli', 'bagisci', ...STAFF]);
    return this.all<{ id: string; name: string; city: string }>('SELECT id, name, city FROM schools').map(r => ({ id: r.id, name: r.name, city: r.city })).sort(byName);
  }
  createSchool(s: Session, b: { name: string; city: string; code: string }): School {
    this.need(s, ['admin']);
    const code = b.code.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,10}$/.test(code)) fail(400, 'KOD_GECERSIZ', 'Okul kodu 3–10 harf/rakam olmalı.');
    if (this.one('SELECT 1 FROM schools WHERE code = ?', code)) fail(409, 'KOD_KULLANILIYOR', 'Bu okul kodu kullanılıyor.');
    const id = uid();
    this.run('INSERT INTO schools VALUES(?,?,?,?,?)', id, b.name.trim(), b.city.trim(), code, now());
    this.audit(s, 'okul.olustur', 'okul', id, { ad: b.name, kod: code }, id);
    return { id, name: b.name.trim(), city: b.city.trim(), code, studentCount: 0 };
  }

  // ───────────────────────── Öğrenciler ─────────────────────────
  private allergies(studentId: string): Allergy[] {
    return this.all<Allergy>('SELECT allergen, severity FROM student_allergies WHERE student_id = ? ORDER BY CASE severity WHEN \'hayati\' THEN 0 WHEN \'ciddi\' THEN 1 ELSE 2 END', studentId)
      .map(a => ({ allergen: a.allergen, severity: a.severity }));
  }
  balance(studentId: string): number {
    return (this.one<{ b: number }>('SELECT COALESCE(SUM(amount), 0) AS b FROM ledger WHERE student_id = ?', studentId))!.b;
  }
  private cashierView(r: Row): CashierStudent {
    return {
      id: r.id, number: r.number, firstName: r.first_name, lastName: r.last_name, className: r.class_name,
      photo: r.photo, avatarSeed: r.avatar_seed, allergies: this.allergies(r.id), diets: json(r.diets), notes: r.notes,
      blockedCategories: json(r.blocked_categories), formCompleted: !!r.form_completed_at, scholarship: !!r.scholarship,
    };
  }
  private fullView(r: Row, opts: { balance?: boolean } = {}): Student {
    return {
      ...this.cashierView(r), schoolId: r.school_id, schoolName: r.school_name ?? '',
      emergencyName: r.emergency_name, emergencyPhone: r.emergency_phone, formCompletedAt: r.form_completed_at, pinSet: !!r.pin_hash,
      dailyLimit: r.daily_limit, gender: r.gender, birthDate: r.birth_date, disability: !!r.disability,
      ...(opts.balance ? { balance: this.balance(r.id) } : {}),
    };
  }
  private studentRow(id: string) {
    return this.one('SELECT s.*, sc.name AS school_name FROM students s JOIN schools sc ON sc.id = s.school_id WHERE s.id = ?', id) ?? fail(404, 'OGRENCI_YOK', 'Öğrenci bulunamadı.');
  }

  /** Okul yönetimi listesi: bakiyeler görünür (destek kararları için). Alışveriş içerikleri görünmez. */
  students(s: Session, schoolId?: string): Student[] {
    this.need(s, ['admin', 'okul']);
    const sid = this.scope(s, schoolId);
    return this.all('SELECT s.*, sc.name AS school_name FROM students s JOIN schools sc ON sc.id = s.school_id WHERE s.school_id = ? AND s.active = 1 ORDER BY s.class_name, s.number', sid)
      .map(r => this.fullView(r, { balance: true }));
  }

  /** Okul yönetiminin öğrenci kartı: kısıtlar ve kantinde neleri alıp alamayacağı. Ne aldığı (alışveriş geçmişi) dönmez. */
  studentProfile(s: Session, id: string) {
    this.need(s, ['admin', 'okul']);
    const r = this.studentRow(id);
    const sid = this.scope(s, r.school_id);
    const st = this.fullView(r, { balance: true });
    const products = this.all('SELECT * FROM products WHERE school_id = ? AND active = 1 ORDER BY category, name', sid).map(p => this.product(p));
    const groups: Record<LineFlag, { name: string; icon: string; reasons: string[] }[]> = { uygun: [], uyari: [], engel: [], kisit: [], yasak: [] };
    for (const p of products) { const c = checkProduct(p, st.allergies, st.blockedCategories); groups[c.flag].push({ name: p.name, icon: p.icon, reasons: c.reasons }); }
    const support = this.one<{ t: number }>(`SELECT COALESCE(SUM(amount),0) AS t FROM ledger WHERE student_id = ? AND kind = 'burs'`, id)!.t;
    const lastBurs = this.one<{ at: string }>(`SELECT at FROM ledger WHERE student_id = ? AND kind = 'burs' ORDER BY at DESC LIMIT 1`, id)?.at ?? null;
    return {
      student: st, groups, lastBurs, supportTotal: support,
      guardians: this.all<{ name: string; relation: string }>('SELECT u.name, g.relation FROM guardians g JOIN users u ON u.id = g.user_id WHERE g.student_id = ?', id).map(g => ({ name: g.name, relation: g.relation })),
    };
  }

  createStudent(s: Session, b: { schoolId?: string; number: string; firstName: string; lastName: string; className: string; gender?: Gender | null; birthDate?: string | null; guardianEmail?: string }): Student {
    this.need(s, ['admin', 'okul']);
    const sid = this.scope(s, b.schoolId);
    const number = b.number.trim();
    if (this.one('SELECT 1 FROM students WHERE school_id = ? AND number = ?', sid, number)) fail(409, 'NUMARA_KAYITLI', 'Bu okul numarası zaten kayıtlı.');
    const id = uid();
    this.run('INSERT INTO students(id, school_id, number, first_name, last_name, class_name, gender, birth_date, guardian_emails, avatar_seed, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      id, sid, number, b.firstName.trim(), b.lastName.trim(), b.className.trim().toUpperCase(), b.gender ?? null, b.birthDate || null,
      JSON.stringify(b.guardianEmail ? [b.guardianEmail.trim().toLowerCase()] : []), `${b.firstName}-${id.slice(0, 6)}`, now());
    this.audit(s, 'ogrenci.ekle', 'ogrenci', id, { numara: number, sinif: b.className }, sid);
    return this.fullView(this.studentRow(id), { balance: true });
  }
  /** Okul kaydındaki bilgiler: cinsiyet, doğum tarihi, engel durumu (destek programı kriterleri için). */
  updateStudent(s: Session, id: string, b: { className: string; gender: Gender | null; birthDate: string | null; disability: boolean }) {
    this.need(s, ['admin', 'okul']);
    const r = this.studentRow(id);
    const sid = this.scope(s, r.school_id);
    this.run('UPDATE students SET class_name = ?, gender = ?, birth_date = ?, disability = ? WHERE id = ?', b.className.trim().toUpperCase(), b.gender, b.birthDate || null, b.disability ? 1 : 0, id);
    this.audit(s, 'ogrenci.guncelle', 'ogrenci', id, { numara: r.number, sinif: b.className, cinsiyet: b.gender, engel: b.disability ? 'var' : 'yok' }, sid);
    return this.studentProfile(s, id);
  }

  /**
   * Burs: kantinde harcanabilir bakiyesi olan tek öğrenci grubu burslulardır. Okul yönetimi (ve sistem yöneticisi)
   * öğrenciyi burslu yapar ve bakiyesine burs yükler. Burs kaldırılırsa kalan bakiye "düzeltme" kaydıyla sıfırlanır.
   * Veliler para yükleyemez; burslu olmayan öğrenciler kantinde yalnızca nakit öder.
   */
  setScholarship(s: Session, id: string, b: { active: boolean; amount?: number | null; note?: string }) {
    this.need(s, ['admin', 'okul']);
    const r = this.studentRow(id);
    const sid = this.scope(s, r.school_id);
    const amount = b.amount ?? 0;
    const note = (b.note || '').trim().slice(0, 120) || 'Okul bursu';
    if (b.active && amount && (!Number.isInteger(amount) || amount < 1000 || amount > 500000)) fail(400, 'TUTAR_GECERSIZ', 'Burs tutarı ₺10 ile ₺5.000 arasında olmalı.');
    tx(this.db, () => {
      if (b.active) {
        if (!r.scholarship) {
          this.run('UPDATE students SET scholarship = 1 WHERE id = ?', id);
          this.audit(s, 'burs.ac', 'ogrenci', id, { numara: r.number }, sid);
        }
        if (amount) {
          this.run('INSERT INTO ledger(id, student_id, kind, amount, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?)', uid(), id, 'burs', amount, s.subjectId, s.name, note, now());
          this.audit(s, 'burs.yukle', 'ogrenci', id, { numara: r.number, tutar: amount, not: note }, sid);
          this.notify(id, 'burs', `${r.first_name} için ${tl(amount)} burs yüklendi`, `${note}. Bu tutar yalnızca kantinde, ${r.first_name}'in kendi alışverişlerinde kullanılabilir.`);
        }
      } else if (r.scholarship) {
        const left = this.balance(id);
        this.run('UPDATE students SET scholarship = 0 WHERE id = ?', id);
        if (left !== 0) this.run('INSERT INTO ledger(id, student_id, kind, amount, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?)', uid(), id, 'duzeltme', -left, s.subjectId, s.name, 'Burs sona erdi', now());
        this.audit(s, 'burs.kapat', 'ogrenci', id, { numara: r.number, kalan: left }, sid);
      }
    });
    return this.studentProfile(s, id);
  }

  /** Kasada numara ile arama. Bakiye tutarı dönmez; bkz. cashierBalance. */
  cashierLookup(s: Session, number: string, schoolId?: string): CashierStudent {
    this.need(s, STAFF);
    const sid = this.scope(s, schoolId);
    const r = this.one('SELECT * FROM students WHERE school_id = ? AND number = ? AND active = 1', sid, String(number).trim());
    if (!r) fail(404, 'OGRENCI_YOK', `${number} numaralı öğrenci bu okulda kayıtlı değil.`);
    return this.cashierView(r!);
  }
  /** Öğrenci sorduğunda bakiye gösterilir. Her görüntüleme kayda geçer. */
  cashierBalance(s: Session, studentId: string): { balance: number } {
    this.need(s, ['admin', 'kantinci']);
    const r = this.studentRow(studentId);
    this.scope(s, r.school_id);
    if (!r.scholarship) fail(409, 'BURS_YOK', 'Bu öğrencinin kantinde harcanabilir bakiyesi yok; yalnızca nakit öder.');
    this.audit(s, 'bakiye.goruntule', 'ogrenci', studentId, { numara: r.number }, r.school_id);
    return { balance: this.balance(studentId) };
  }

  // ───────────────────────── Veli ↔ öğrenci bağlantısı ─────────────────────────
  /**
   * Veli çocuğunu okul + numara + çocuğun adıyla ekler. Okul kaydındaki veli e-postası eşleşirse hemen bağlanır;
   * eşleşmezse okul yönetimine onay isteği düşer (numarayı bilen herkes çocuğun verisine erişemesin diye).
   */
  addChild(s: Session, b: { schoolId: string; number: string; firstName: string; relation: string }) {
    this.need(s, ['veli']);
    const r = this.one('SELECT * FROM students WHERE school_id = ? AND number = ? AND active = 1', b.schoolId, b.number.trim());
    const norm = (x: string) => x.trim().toLocaleLowerCase('tr');
    if (!r || norm(r.first_name) !== norm(b.firstName)) fail(404, 'ESLESME_YOK', 'Bu okulda bu numara ve adla bir öğrenci bulunamadı. Numarayı ve adı kontrol edin.');
    if (this.one('SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', r!.id, s.subjectId)) fail(409, 'ZATEN_BAGLI', 'Bu öğrenci zaten hesabınıza bağlı.');
    const email = this.one<{ username: string }>('SELECT username FROM users WHERE id = ?', s.subjectId)!.username.toLowerCase();
    const relation = b.relation.trim() || 'Veli';
    if (json<string[]>(r!.guardian_emails).map(e => e.toLowerCase()).includes(email)) {
      this.run('INSERT INTO guardians VALUES(?,?,?,?,?)', r!.id, s.subjectId, relation, JSON.stringify(DEFAULT_PREFS), now());
      this.audit(s, 'veli.cocuk_bagla', 'ogrenci', r!.id, { yakinlik: relation, yontem: 'okul kaydındaki e-posta eşleşti' }, r!.school_id);
      return { status: 'baglandi' as const, id: r!.id as string };
    }
    if (this.one(`SELECT 1 FROM guardian_requests WHERE student_id = ? AND user_id = ? AND status = 'bekliyor'`, r!.id, s.subjectId)) fail(409, 'ISTEK_VAR', 'Bu öğrenci için isteğiniz zaten okul onayında.');
    const id = uid();
    this.run('INSERT INTO guardian_requests(id, student_id, user_id, relation, created_at) VALUES(?,?,?,?,?)', id, r!.id, s.subjectId, relation, now());
    this.audit(s, 'veli.istek', 'ogrenci', r!.id, { yakinlik: relation }, r!.school_id);
    return { status: 'onay_bekliyor' as const, id: r!.id as string };
  }
  guardianRequests(s: Session, schoolId?: string) {
    this.need(s, ['admin', 'okul']);
    const sid = this.scope(s, schoolId);
    return this.all(`SELECT q.id, q.relation, q.created_at, u.name AS parent, u.username AS email, st.first_name, st.last_name, st.number, st.class_name
      FROM guardian_requests q JOIN users u ON u.id = q.user_id JOIN students st ON st.id = q.student_id WHERE st.school_id = ? AND q.status = 'bekliyor' ORDER BY q.created_at`, sid)
      .map(q => ({ id: q.id as string, relation: q.relation as string, at: q.created_at as string, parent: q.parent as string, email: q.email as string, student: `${q.first_name} ${q.last_name}`, number: q.number as string, className: q.class_name as string }));
  }
  decideRequest(s: Session, id: string, approve: boolean) {
    this.need(s, ['admin', 'okul']);
    const q = this.one(`SELECT q.*, st.school_id FROM guardian_requests q JOIN students st ON st.id = q.student_id WHERE q.id = ? AND q.status = 'bekliyor'`, id) ?? fail(404, 'ISTEK_YOK', 'İstek bulunamadı.');
    this.scope(s, q.school_id);
    tx(this.db, () => {
      this.run('UPDATE guardian_requests SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', approve ? 'onaylandi' : 'reddedildi', s.name, now(), id);
      if (approve && !this.one('SELECT 1 FROM guardians WHERE student_id = ? AND user_id = ?', q.student_id, q.user_id))
        this.run('INSERT INTO guardians VALUES(?,?,?,?,?)', q.student_id, q.user_id, q.relation, JSON.stringify(DEFAULT_PREFS), now());
      this.audit(s, approve ? 'veli.istek_onay' : 'veli.istek_red', 'ogrenci', q.student_id, { yakinlik: q.relation }, q.school_id);
    });
    return { ok: true };
  }

  // ───────────────────────── Veli ─────────────────────────
  myChildren(s: Session) {
    this.need(s, ['veli']);
    const today = dayOf();
    const children = this.all('SELECT s.*, sc.name AS school_name, g.relation FROM guardians g JOIN students s ON s.id = g.student_id JOIN schools sc ON sc.id = s.school_id WHERE g.user_id = ? ORDER BY s.first_name', s.subjectId)
      .map(r => ({ ...this.fullView(r, { balance: true }), relation: r.relation as string, today: this.salesOf(r.id, today), spentToday: this.spentOn(r.id, today) }));
    const pending = this.all(`SELECT st.first_name, st.last_name, sc.name AS school FROM guardian_requests q JOIN students st ON st.id = q.student_id JOIN schools sc ON sc.id = st.school_id
      WHERE q.user_id = ? AND q.status = 'bekliyor'`, s.subjectId).map(p => ({ name: `${p.first_name} ${p.last_name}`, school: p.school as string }));
    const unread = this.one<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0', s.subjectId)!.n;
    return { children, pending, unread };
  }
  private spentOn(studentId: string, day: string, method?: PayMethod) {
    return this.one<{ t: number }>(`SELECT COALESCE(SUM(total),0) AS t FROM sales WHERE student_id = ? AND day = ? AND status = 'tamam' ${method ? 'AND method = ?' : ''}`, studentId, day, ...(method ? [method] : []))!.t;
  }
  private prefsOf(studentId: string, userId: string): NotifyPrefs {
    const row = this.one<{ prefs: string }>('SELECT prefs FROM guardians WHERE student_id = ? AND user_id = ?', studentId, userId);
    const p = row ? json<Partial<NotifyPrefs>>(row.prefs) : {};
    return { ...DEFAULT_PREFS, ...p, events: { ...DEFAULT_PREFS.events, ...(p.events || {}) } };
  }
  childDetail(s: Session, studentId: string) {
    this.need(s, ['veli']);
    this.parentOf(s, studentId);
    const r = this.studentRow(studentId);
    const categories = this.all<{ category: string }>('SELECT DISTINCT category FROM products WHERE school_id = ? AND active = 1 ORDER BY category', r.school_id).map(c => c.category);
    return {
      student: this.fullView(r, { balance: true }),
      ledger: this.ledger(studentId, 60),
      sales: this.salesOf(studentId, null, 40),
      consents: this.all<{ kind: string; granted: number; at: string }>('SELECT kind, granted, at FROM consents WHERE student_id = ? AND user_id = ? ORDER BY at DESC', studentId, s.subjectId).map(c => ({ kind: c.kind, granted: c.granted, at: c.at })),
      guardians: this.all<{ name: string; relation: string }>('SELECT u.name, g.relation FROM guardians g JOIN users u ON u.id = g.user_id WHERE g.student_id = ?', studentId).map(g => ({ name: g.name, relation: g.relation })),
      prefs: this.prefsOf(studentId, s.subjectId), categories,
    };
  }

  /** Dönem başı formu. Sağlık verisi (alerji) ve fotoğraf için ayrı açık rıza zorunludur (KVKK özel nitelikli veri). */
  saveForm(s: Session, studentId: string, b: FormInput) {
    this.need(s, ['veli']);
    this.parentOf(s, studentId);
    if (!b.consents.kvkk) fail(400, 'RIZA_GEREKLI', 'Devam etmek için aydınlatma metnini onaylayın.');
    if (b.allergies.length && !b.consents.saglik) fail(400, 'RIZA_GEREKLI', 'Alerji bilgisi sağlık verisidir; kaydetmek için ayrıca açık rıza vermelisiniz.');
    if (b.photo && !b.consents.fotograf) fail(400, 'RIZA_GEREKLI', 'Fotoğraf yüklemek için fotoğraf iznini onaylayın.');
    if (b.photo && (!b.photo.startsWith('data:image/') || b.photo.length > 400_000)) fail(400, 'FOTO_GECERSIZ', 'Fotoğraf geçersiz ya da çok büyük.');
    if (b.pin !== undefined && b.pin !== '' && !/^\d{4,6}$/.test(b.pin)) fail(400, 'PIN_GECERSIZ', 'PIN 4–6 rakam olmalı.');
    if (b.dailyLimit !== null && (!Number.isInteger(b.dailyLimit) || b.dailyLimit < 500 || b.dailyLimit > 100000)) fail(400, 'LIMIT_GECERSIZ', 'Günlük limit ₺5 ile ₺1.000 arasında olmalı.');
    const usesPhone = b.consents.bildirim && Object.values(b.prefs.events).some(chs => chs?.some(c => c === 'sms' || c === 'arama'));
    if (usesPhone && b.prefs.phone.replace(/\D/g, '').length < 10) fail(400, 'TELEFON_GEREKLI', 'SMS ya da arama için telefon numaranızı yazın.');
    const allergies = b.allergies.filter((a, i, xs) => ALLERGEN_IDS.includes(a.allergen) && xs.findIndex(x => x.allergen === a.allergen) === i);
    const diets = b.diets.filter(d => DIETS.some(x => x.id === d));
    const r = this.studentRow(studentId);
    const cats = new Set(this.all<{ category: string }>('SELECT DISTINCT category FROM products WHERE school_id = ?', r.school_id).map(c => c.category));
    const blocked = [...new Set(b.blockedCategories.filter(c => cats.has(c)))];
    const events: NotifyPrefs['events'] = {};
    for (const e of NOTIFY_EVENTS) events[e.id] = (b.prefs.events[e.id] || []).filter((c: Channel) => (e.channels as readonly Channel[]).includes(c));
    const prefs: NotifyPrefs = { phone: b.prefs.phone.trim().slice(0, 30), lowBalance: Math.max(0, Math.min(100000, Math.round(b.prefs.lowBalance || 0))), events: b.consents.bildirim ? events : {} };
    const before = this.allergies(studentId);
    tx(this.db, () => {
      this.run('DELETE FROM student_allergies WHERE student_id = ?', studentId);
      for (const a of allergies) this.run('INSERT INTO student_allergies VALUES(?,?,?)', studentId, a.allergen, a.severity);
      this.run('UPDATE students SET diets = ?, notes = ?, emergency_name = ?, emergency_phone = ?, daily_limit = ?, blocked_categories = ?, form_completed_at = ? WHERE id = ?',
        JSON.stringify(diets), b.notes.trim().slice(0, 500), b.emergencyName.trim(), b.emergencyPhone.trim(), b.dailyLimit, JSON.stringify(blocked), now(), studentId);
      if (b.photo !== undefined) this.run('UPDATE students SET photo = ? WHERE id = ?', b.consents.fotograf ? b.photo : null, studentId);
      if (!b.consents.fotograf) this.run('UPDATE students SET photo = NULL WHERE id = ?', studentId);
      if (b.pin) { const h = hashSecret(b.pin); this.run('UPDATE students SET pin_salt = ?, pin_hash = ? WHERE id = ?', h.salt, h.hash, studentId); }
      this.run('UPDATE guardians SET prefs = ? WHERE student_id = ? AND user_id = ?', JSON.stringify(prefs), studentId, s.subjectId);
      for (const [kind, granted] of Object.entries(b.consents)) this.run('INSERT INTO consents VALUES(?,?,?,?,?,?)', uid(), studentId, s.subjectId, kind, granted ? 1 : 0, now());
      this.audit(s, 'veli.form_kaydet', 'ogrenci', studentId, {
        alerjiOnce: before.map(a => `${allergenLabel(a.allergen)}:${a.severity}`), alerjiSonra: allergies.map(a => `${allergenLabel(a.allergen)}:${a.severity}`),
        diyet: diets, kapaliKategori: blocked, gunlukLimit: b.dailyLimit === null ? 'yok' : tl(b.dailyLimit),
        fotograf: b.photo === undefined ? 'değişmedi' : b.photo ? 'yüklendi' : 'kaldırıldı', pin: b.pin ? 'değişti' : 'değişmedi',
      }, r.school_id);
    });
    return this.fullView(this.studentRow(studentId), { balance: true });
  }

  // ───────────────────────── Bildirimler ─────────────────────────
  /**
   * Velilerin tercihine göre bildirim oluşturur. DEMO: e-posta/SMS/arama gönderilmez; veli uygulama içinde görür,
   * sistem yöneticisi "giden kutusu"nda hangi kanaldan gideceğini görür.
   */
  private notify(studentId: string, event: NotifyEvent, title: string, body: string, when?: (p: NotifyPrefs) => boolean) {
    for (const g of this.all<{ user_id: string }>('SELECT user_id FROM guardians WHERE student_id = ?', studentId)) {
      const prefs = this.prefsOf(studentId, g.user_id);
      const channels = prefs.events[event] || [];
      if (!channels.length || (when && !when(prefs))) continue;
      this.run('INSERT INTO notifications VALUES(?,?,?,?,?,?,?,?,0)', uid(), g.user_id, studentId, event, JSON.stringify(channels), title, body, now());
    }
  }
  private notification(r: Row): Notification {
    return { id: r.id, studentId: r.student_id, studentName: r.student_name ?? '', event: r.event, channels: json(r.channels), title: r.title, body: r.body, at: r.at, read: !!r.read };
  }
  myNotifications(s: Session) {
    this.need(s, ['veli']);
    const rows = this.all(`SELECT n.*, st.first_name || ' ' || st.last_name AS student_name FROM notifications n JOIN students st ON st.id = n.student_id WHERE n.user_id = ? ORDER BY n.at DESC LIMIT 100`, s.subjectId);
    this.run('UPDATE notifications SET read = 1 WHERE user_id = ?', s.subjectId);
    return rows.map(r => this.notification(r));
  }
  outbox(s: Session) {
    this.need(s, ['admin']);
    return this.all(`SELECT n.*, st.first_name || ' ' || st.last_name AS student_name, u.name AS parent, u.username AS email FROM notifications n
      JOIN students st ON st.id = n.student_id JOIN users u ON u.id = n.user_id ORDER BY n.at DESC LIMIT 200`)
      .map(r => ({ ...this.notification(r), parent: r.parent as string, email: r.email as string }));
  }
  /** Gün sonu görevi (gerçekte zamanlanmış çalışır). DEMO: sistem yöneticisi elle tetikler. */
  dayEnd(s: Session) {
    this.need(s, ['admin']);
    const today = dayOf();
    let summaries = 0, idle = 0;
    for (const st of this.all('SELECT id, first_name, scholarship FROM students WHERE active = 1')) {
      const sales = this.salesOf(st.id, today).filter(x => x.status === 'tamam');
      if (sales.length) {
        const items = sales.flatMap(x => x.lines.map(l => `${l.qty > 1 ? l.qty + '× ' : ''}${l.name}`)).join(', ');
        const cash = sales.filter(x => x.method === 'nakit').reduce((t, x) => t + x.total, 0);
        this.notify(st.id, 'gun_sonu', `${st.first_name} bugün kantinden ${sales.length} alışveriş yaptı`,
          st.scholarship ? `${items}. Burs bakiyesinden ${tl(this.spentOn(st.id, today, 'bakiye'))}${cash ? `, nakit ${tl(cash)}` : ''}. Kalan burs bakiyesi ${tl(this.balance(st.id))}.` : `${items}. Nakit ${tl(cash)}.`);
        summaries++;
      } else {
        const last = this.one<{ at: string }>(`SELECT at FROM sales WHERE student_id = ? AND status = 'tamam' ORDER BY at DESC LIMIT 1`, st.id)?.at;
        if (!last || last < daysAgo(4)) { this.notify(st.id, 'hareketsiz', `${st.first_name} birkaç gündür kantinden bir şey almadı`, 'Evden beslenme getiriyorsa sorun yok. İsteklerini konuşmak isteyebilirsiniz.'); idle++; }
      }
    }
    this.audit(s, 'gun_sonu.calistir', 'sistem', today, { ozet: summaries, hareketsiz: idle }, null);
    return { summaries, idle };
  }

  // ───────────────────────── Öğrenci (kendi cihazı) ─────────────────────────
  studentMe(s: Session) {
    this.need(s, ['ogrenci']);
    const r = this.studentRow(s.subjectId);
    const today = dayOf();
    return { student: this.fullView(r), balance: this.balance(r.id), spentToday: this.spentOn(r.id, today), today: this.salesOf(r.id, today), recent: this.salesOf(r.id, null, 15) };
  }

  // ───────────────────────── Ürünler ve stok ─────────────────────────
  private product(r: Row): Product {
    return {
      id: r.id, schoolId: r.school_id, name: r.name, category: r.category, price: r.price, icon: r.icon, barcode: r.barcode,
      ingredients: r.ingredients, allergens: json(r.allergens), traces: json(r.traces), verified: !!r.verified,
      verifiedBy: r.verified_by, verifiedAt: r.verified_at, source: r.source, active: !!r.active, updatedAt: r.updated_at,
      stock: r.stock, lowAt: r.low_at,
    };
  }
  products(s: Session, schoolId?: string, includeInactive = false): Product[] {
    this.need(s, STAFF);
    const sid = this.scope(s, schoolId);
    return this.all(`SELECT * FROM products WHERE school_id = ? ${includeInactive ? '' : 'AND active = 1'} ORDER BY category, name`, sid).map(r => this.product(r));
  }
  saveProduct(s: Session, b: {
    id?: string; schoolId?: string; name: string; category: string; price: number; icon: string; barcode: string;
    ingredients: string; allergens: AllergenId[]; traces: AllergenId[]; verified: boolean; active: boolean;
    trackStock: boolean; initialStock?: number; lowAt: number;
  }): Product {
    this.need(s, ['admin', 'kantinci']);
    const sid = this.scope(s, b.schoolId);
    const clean = (xs: AllergenId[]) => [...new Set(xs.filter(x => ALLERGEN_IDS.includes(x)))];
    const allergens = clean(b.allergens), traces = clean(b.traces).filter(x => !allergens.includes(x));
    if (!Number.isInteger(b.price) || b.price < 0 || b.price > 100000) fail(400, 'FIYAT_GECERSIZ', 'Fiyat ₺0 ile ₺1.000 arasında olmalı.');
    const lowAt = Math.max(0, Math.min(1000, Math.round(b.lowAt || 0)));
    const t = now();
    if (b.id) {
      const old = this.one('SELECT * FROM products WHERE id = ? AND school_id = ?', b.id, sid) ?? fail(404, 'URUN_YOK', 'Ürün bulunamadı.');
      const contentChanged = old.ingredients !== b.ingredients.trim() || old.allergens !== JSON.stringify(allergens) || old.traces !== JSON.stringify(traces);
      // Arayüz içerik değişince onay kutusunu boşaltır; kantinci etiketle karşılaştırıp yeniden onaylar.
      const verified = b.verified;
      const fresh = contentChanged || !old.verified;
      // Stok takibi açılıyorsa 0'dan başlar (mal girişiyle doldurulur); kapatılıyorsa null olur.
      const stock = b.trackStock ? (old.stock ?? 0) : null;
      tx(this.db, () => {
        this.run(`UPDATE products SET name=?, category=?, price=?, icon=?, barcode=?, ingredients=?, allergens=?, traces=?, verified=?, verified_by=?, verified_at=?, active=?, stock=?, low_at=?, updated_at=? WHERE id=?`,
          b.name.trim(), b.category.trim(), b.price, b.icon || 'serving-food', b.barcode.trim(), b.ingredients.trim(), JSON.stringify(allergens), JSON.stringify(traces),
          verified ? 1 : 0, verified ? (fresh ? s.name : old.verified_by) : null, verified ? (fresh ? t : old.verified_at) : null, b.active ? 1 : 0, stock, lowAt, t, b.id);
        const changes: Record<string, unknown> = {};
        if (old.price !== b.price) changes.fiyat = { once: old.price, sonra: b.price };
        if (old.name !== b.name.trim()) changes.ad = { once: old.name, sonra: b.name.trim() };
        if (contentChanged) changes.icerik = { alerjenOnce: json<string[]>(old.allergens).map(allergenLabel), alerjenSonra: allergens.map(allergenLabel), eserSonra: traces.map(allergenLabel) };
        if (!!old.verified !== verified) changes.dogrulama = verified ? 'onaylandı' : 'kaldırıldı';
        if (!!old.active !== b.active) changes.durum = b.active ? 'satışa açıldı' : 'satıştan kaldırıldı';
        if ((old.stock === null) !== !b.trackStock) changes.stokTakibi = b.trackStock ? 'açıldı' : 'kapatıldı';
        this.audit(s, old.price !== b.price ? 'urun.fiyat_degisti' : 'urun.guncelle', 'urun', b.id!, { urun: b.name, ...changes }, sid);
      });
      return this.product(this.one('SELECT * FROM products WHERE id = ?', b.id)!);
    }
    const id = uid();
    const initial = b.trackStock ? Math.max(0, Math.round(b.initialStock || 0)) : null;
    tx(this.db, () => {
      this.run(`INSERT INTO products(id, school_id, name, category, price, icon, barcode, ingredients, allergens, traces, verified, verified_by, verified_at, source, stock, low_at, active, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, sid, b.name.trim(), b.category.trim(), b.price, b.icon || 'serving-food', b.barcode.trim(), b.ingredients.trim(),
        JSON.stringify(allergens), JSON.stringify(traces), b.verified ? 1 : 0, b.verified ? s.name : null, b.verified ? t : null, 'manuel', initial, lowAt, b.active ? 1 : 0, t, t);
      if (initial) this.run('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)', uid(), sid, id, 'giris', initial, initial, null, s.name, 'İlk stok', t);
      this.audit(s, 'urun.ekle', 'urun', id, { urun: b.name, fiyat: b.price, alerjen: allergens.map(allergenLabel), eser: traces.map(allergenLabel), dogrulandi: b.verified, stok: initial ?? 'takip yok' }, sid);
    });
    return this.product(this.one('SELECT * FROM products WHERE id = ?', id)!);
  }

  /** Mal girişi (+), fire (−) ya da sayım (mutlak değer). Satış ve iade stok hareketini kendisi yazar. */
  stockMove(s: Session, b: { productId: string; kind: 'giris' | 'fire' | 'sayim'; qty: number; note: string }) {
    this.need(s, ['admin', 'kantinci']);
    const p = this.one('SELECT * FROM products WHERE id = ?', b.productId) ?? fail(404, 'URUN_YOK', 'Ürün bulunamadı.');
    const sid = this.scope(s, p.school_id);
    if (p.stock === null) fail(409, 'STOK_TAKIBI_YOK', 'Bu ürün için stok takibi kapalı. Ürün düzenleme ekranından açın.');
    if (!Number.isInteger(b.qty) || b.qty < 0 || b.qty > 10000 || (b.kind !== 'sayim' && b.qty === 0)) fail(400, 'ADET_GECERSIZ', 'Geçerli bir adet girin.');
    const cur = p.stock as number;
    const after = b.kind === 'giris' ? cur + b.qty : b.kind === 'fire' ? cur - b.qty : b.qty;
    if (after < 0) fail(409, 'STOK_EKSI', `Stokta ${cur} adet var; ${b.qty} adet fire düşülemez.`);
    if (b.kind === 'fire' && b.note.trim().length < 3) fail(400, 'GEREKCE_GEREKLI', 'Fire için kısa bir açıklama yazın (ör. son kullanma tarihi geçti).');
    tx(this.db, () => {
      this.run('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?', after, now(), p.id);
      this.run('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)', uid(), sid, p.id, b.kind, after - cur, after, null, s.name, b.note.trim(), now());
      this.audit(s, `stok.${b.kind}`, 'urun', p.id, { urun: p.name, once: cur, sonra: after, not: b.note.trim() }, sid);
    });
    return this.product(this.one('SELECT * FROM products WHERE id = ?', p.id)!);
  }
  stockHistory(s: Session, schoolId?: string, productId?: string): StockMovement[] {
    this.need(s, ['admin', 'kantinci']);
    const sid = this.scope(s, schoolId);
    return this.all(`SELECT m.*, p.name, p.icon FROM stock_movements m JOIN products p ON p.id = m.product_id WHERE m.school_id = ? ${productId ? 'AND m.product_id = ?' : ''} ORDER BY m.at DESC LIMIT 150`, sid, ...(productId ? [productId] : []))
      .map(r => ({ id: r.id, productId: r.product_id, productName: r.name, icon: r.icon, kind: r.kind as StockKind, delta: r.delta, after: r.after, actorName: r.actor_name, note: r.note, at: r.at }));
  }

  // ───────────────────────── Satış ─────────────────────────
  private salesOf(studentId: string, day: string | null, limit = 50): Sale[] {
    const rows = day
      ? this.all('SELECT * FROM sales WHERE student_id = ? AND day = ? ORDER BY at DESC', studentId, day)
      : this.all('SELECT * FROM sales WHERE student_id = ? ORDER BY at DESC LIMIT ?', studentId, limit);
    return rows.map(r => this.sale(r));
  }
  /** `hideCashStudent`: kantinci nakit satışta kimin aldığını görmez (yalnızca sistem yöneticisi, öğrenci ve veli görür). */
  private sale(r: Row, hideCashStudent = false): Sale {
    const hidden = hideCashStudent && r.method === 'nakit';
    const st = hidden ? null : this.one('SELECT first_name, last_name, number, class_name FROM students WHERE id = ?', r.student_id)!;
    const lines = this.all('SELECT * FROM sale_lines WHERE sale_id = ?', r.id).map((l): SaleLine => ({
      productId: l.product_id, name: l.name, icon: l.icon, unitPrice: l.unit_price, qty: l.qty, flag: l.flag, reasons: json(l.reasons),
    }));
    return {
      id: r.id, code: r.code, schoolId: r.school_id, studentId: hidden ? null : r.student_id,
      studentName: st ? `${st.first_name} ${st.last_name}` : 'Öğrenci bilgisi gizli', studentNumber: st?.number ?? '', className: st?.class_name ?? '',
      cashierName: r.cashier_name, total: r.total, at: r.at, status: r.status, overrideReason: r.override_reason, method: r.method, lines,
    };
  }

  /**
   * Satışı tamamlar. Alerji ve veli kısıtı kararı sunucuda yeniden hesaplanır; istemcinin gördüğüne güvenilmez.
   * Hayati alerji ve veli kısıtı hiçbir koşulda geçmez; ciddi alerji gerekçe ister; uyarılar açık onay ister.
   * Nakit ödemede bakiyeden düşülmez ama satış ve alerji kontrolü aynen kayda geçer.
   */
  checkout(s: Session, b: { schoolId?: string; studentId: string; items: { productId: string; qty: number }[]; method?: PayMethod; overrideReason?: string; acknowledgeWarnings?: boolean }): Sale {
    this.need(s, ['admin', 'kantinci']);
    const sid = this.scope(s, b.schoolId);
    // Varsayılan nakit: kantinde bakiyeden yalnızca burslu öğrenci harcayabilir.
    const method: PayMethod = b.method === 'bakiye' ? 'bakiye' : 'nakit';
    const st = this.studentRow(b.studentId);
    if (st.school_id !== sid) fail(403, 'YETKI_YOK', 'Öğrenci bu okulda kayıtlı değil.');
    if (!b.items.length) fail(400, 'SEPET_BOS', 'Sepet boş.');
    const allergies = this.allergies(st.id), blocked = json<string[]>(st.blocked_categories);
    const merged = new Map<string, number>();
    for (const it of b.items) {
      if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 20) fail(400, 'ADET_GECERSIZ', 'Adet 1–20 arasında olmalı.');
      merged.set(it.productId, (merged.get(it.productId) || 0) + it.qty);
    }
    const lines: SaleLine[] = [];
    const stockOf = new Map<string, number | null>();
    for (const [productId, qty] of merged) {
      const p = this.one('SELECT * FROM products WHERE id = ? AND school_id = ? AND active = 1', productId, sid);
      if (!p) fail(409, 'URUN_YOK', 'Sepetteki bir ürün artık satışta değil. Sepeti yenileyin.');
      if (p!.stock !== null && p!.stock < qty) fail(409, 'STOK_YETERSIZ', `${p!.name}: stokta ${p!.stock} adet var.`);
      stockOf.set(productId, p!.stock);
      const prod = this.product(p!);
      const c = checkProduct(prod, allergies, blocked);
      lines.push({ productId, name: prod.name, icon: prod.icon, unitPrice: prod.price, qty, flag: c.flag, reasons: c.reasons });
    }
    const of = (f: LineFlag) => lines.filter(l => l.flag === f);
    const name = `${st.first_name} ${st.last_name}`;
    if (of('yasak').length) {
      this.audit(s, 'alerji.engellendi', 'ogrenci', st.id, { seviye: 'hayati', urunler: of('yasak').map(l => l.name), numara: st.number }, sid);
      this.notify(st.id, 'alerji_engel', `${st.first_name} için kantinde alerji uyarısı`, `${of('yasak').map(l => l.name).join(', ')} satın alınmak istendi; hayati alerji nedeniyle kasa satışı durdurdu.`);
      fail(409, 'ALERJI_YASAK', `${name} için hayati alerji riski: ${of('yasak').map(l => l.name).join(', ')}. Bu ürün satılamaz.`, { lines });
    }
    if (of('kisit').length) {
      this.audit(s, 'kisit.engellendi', 'ogrenci', st.id, { urunler: of('kisit').map(l => l.name), numara: st.number }, sid);
      this.notify(st.id, 'kisit', `${st.first_name} kapattığınız bir ürünü almak istedi`, `${of('kisit').map(l => l.name).join(', ')} — kısıtınız nedeniyle satılmadı.`);
      fail(409, 'VELI_KISIT', `Veli bu ürünlerin satışını kapattı: ${of('kisit').map(l => l.name).join(', ')}.`, { lines });
    }
    const reason = (b.overrideReason || '').trim();
    if (of('engel').length && reason.length < 5) {
      this.audit(s, 'alerji.engellendi', 'ogrenci', st.id, { seviye: 'ciddi', urunler: of('engel').map(l => l.name), numara: st.number }, sid);
      fail(409, 'ALERJI_ENGEL', `Ciddi alerji: ${of('engel').map(l => l.name).join(', ')}. Satmak için gerekçe yazmalısınız.`, { lines });
    }
    if (of('uyari').length && !b.acknowledgeWarnings) fail(409, 'UYARI_ONAY', 'Uyarılı ürünler var. Öğrenciye sorup onaylayın.', { lines });
    const total = lines.reduce((t, l) => t + l.unitPrice * l.qty, 0);
    const balanceBefore = this.balance(st.id);
    if (method === 'bakiye') {
      if (!st.scholarship) fail(409, 'BURS_YOK', 'Bu öğrencinin kantinde harcanabilir bakiyesi yok; yalnızca nakit alınabilir.');
      // Tutarlar hata mesajında yer almaz; kantinci öğrenciye sessizce iletir.
      if (st.daily_limit !== null && this.spentOn(st.id, dayOf(), 'bakiye') + total > st.daily_limit) {
        this.audit(s, 'kisit.limit', 'ogrenci', st.id, { numara: st.number }, sid);
        this.notify(st.id, 'kisit', `${st.first_name} günlük limitine ulaştı`, 'Belirlediğiniz günlük harcama limiti nedeniyle bakiyeden alışveriş yapılamadı.');
        fail(409, 'GUNLUK_LIMIT', 'Velinin belirlediği günlük limit bu alışverişe izin vermiyor. Öğrenciye sessizce bildirin.');
      }
      if (balanceBefore < total) fail(409, 'BAKIYE_YETERSIZ', 'Burs bakiyesi bu alışveriş için yeterli değil. Öğrenciye sessizce bildirin; nakit ödeyebilir ya da daha küçük bir seçim yapabilir.');
    }

    const id = uid(), at = now();
    tx(this.db, () => {
      const code = nextCounter(this.db, `sale:${sid}`, 1);
      this.run('INSERT INTO sales(id, code, school_id, student_id, cashier_id, cashier_name, total, method, at, day, override_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        id, code, sid, st.id, s.subjectId, s.name, total, method, at, dayOf(at), of('engel').length ? reason : null);
      for (const l of lines) {
        this.run('INSERT INTO sale_lines VALUES(?,?,?,?,?,?,?,?,?)', uid(), id, l.productId, l.name, l.icon, l.unitPrice, l.qty, l.flag, JSON.stringify(l.reasons));
        const cur = stockOf.get(l.productId);
        if (cur !== null && cur !== undefined) {
          // Koşullu düşüm: iki kasa aynı anda son ürünü satamaz.
          const r = this.run('UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?', l.qty, l.productId, l.qty);
          if (Number(r.changes) !== 1) fail(409, 'STOK_YETERSIZ', `${l.name} az önce tükendi.`);
          this.run('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)', uid(), sid, l.productId, 'satis', -l.qty, cur - l.qty, id, s.name, '', at);
        }
      }
      if (method === 'bakiye') this.run('INSERT INTO ledger(id, student_id, kind, amount, sale_id, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?,?)', uid(), st.id, 'satis', -total, id, s.subjectId, s.name, '', at);
      this.audit(s, method === 'nakit' ? 'satis.nakit' : 'satis.tamam', 'satis', id, { kod: code, numara: st.number, tutar: total, odeme: method, urunler: lines.map(l => `${l.qty}× ${l.name}`) }, sid);
      if (of('engel').length) this.audit(s, 'alerji.gerekceli_satis', 'satis', id, { gerekce: reason, urunler: of('engel').map(l => l.name), numara: st.number }, sid);
      const items = lines.map(l => `${l.qty > 1 ? l.qty + '× ' : ''}${l.name}`).join(', ');
      if (of('engel').length) this.notify(st.id, 'alerji_gerekceli', `ACİL: ${st.first_name} alerjisi olan bir ürün aldı`, `${of('engel').map(l => l.name).join(', ')} — kantinci gerekçesi: “${reason}”.`);
      this.notify(st.id, 'anlik', `${st.first_name} kantinden alışveriş yaptı`, `${items} · ${tl(total)}${method === 'nakit' ? ' (nakit)' : ''}`);
      // Burslu olmayan öğrenci zaten hep nakit öder; "nakit" bildirimi yalnızca burs bakiyesi olan öğrenci nakit ödediğinde gider.
      if (method === 'nakit' && st.scholarship) this.notify(st.id, 'nakit', `${st.first_name} nakit ödeyerek alışveriş yaptı`, `${items} · ${tl(total)}. Burs bakiyesinden düşülmedi.`);
      else if (method === 'bakiye') this.notify(st.id, 'dusuk_bakiye', `${st.first_name}'in burs bakiyesi azaldı`, `Kalan burs bakiyesi ${tl(balanceBefore - total)}.`, p => balanceBefore >= p.lowBalance && balanceBefore - total < p.lowBalance);
    });
    return this.sale(this.one('SELECT * FROM sales WHERE id = ?', id)!);
  }

  /** Kasada kilitli ürüne dokunulduğunda: karar sunucuda yeniden hesaplanır, riskliyse kayda geçer ve veli bilgilendirilir. */
  logBlockedAttempt(s: Session, studentId: string, productId: string) {
    this.need(s, ['admin', 'kantinci']);
    const st = this.studentRow(studentId);
    const sid = this.scope(s, st.school_id);
    const p = this.one('SELECT * FROM products WHERE id = ? AND school_id = ?', productId, sid) ?? fail(404, 'URUN_YOK', 'Ürün bulunamadı.');
    const c = checkProduct(this.product(p), this.allergies(studentId), json(st.blocked_categories));
    if (c.flag === 'yasak') {
      this.audit(s, 'alerji.engellendi', 'ogrenci', studentId, { seviye: 'hayati', urunler: [p.name], numara: st.number, neden: c.reasons }, sid);
      this.notify(studentId, 'alerji_engel', `${st.first_name} için kantinde alerji uyarısı`, `${p.name} satın alınmak istendi; ${c.reasons[0]?.toLocaleLowerCase('tr')}. Kasa satışı durdurdu.`);
    } else if (c.flag === 'kisit') {
      this.audit(s, 'kisit.engellendi', 'ogrenci', studentId, { urunler: [p.name], numara: st.number }, sid);
      this.notify(studentId, 'kisit', `${st.first_name} kapattığınız bir ürünü almak istedi`, `${p.name} — kısıtınız nedeniyle satılmadı.`);
    }
    return { flag: c.flag };
  }

  /** Satış listesi yalnızca kantinci ve sistem yöneticisine açıktır (okul yönetimi kantinci cirosunu görmez). */
  sales(s: Session, schoolId?: string, day?: string): Sale[] {
    this.need(s, ['admin', 'kantinci']);
    const sid = this.scope(s, schoolId);
    return this.all('SELECT * FROM sales WHERE school_id = ? AND day = ? ORDER BY at DESC', sid, day || dayOf()).map(r => this.sale(r, s.role !== 'admin'));
  }

  /** İade: kantinci yalnızca aynı gün, sistem yöneticisi her zaman. Gerekçe zorunlu; ürün geri alındıysa stoğa döner. */
  refund(s: Session, saleId: string, reason: string, restock = true): Sale {
    this.need(s, ['admin', 'kantinci']);
    const r = this.one('SELECT * FROM sales WHERE id = ?', saleId) ?? fail(404, 'SATIS_YOK', 'Satış bulunamadı.');
    this.scope(s, r.school_id);
    if (r.status !== 'tamam') fail(409, 'ZATEN_IADE', 'Bu satış zaten iade edilmiş.');
    if (s.role === 'kantinci' && r.day !== dayOf()) fail(403, 'IADE_SURESI', 'Kantinci yalnızca aynı gün iade yapabilir. Sistem yöneticisine başvurun.');
    if (reason.trim().length < 3) fail(400, 'GEREKCE_GEREKLI', 'İade gerekçesi yazın.');
    tx(this.db, () => {
      this.run(`UPDATE sales SET status = 'iade', refund_reason = ? WHERE id = ?`, reason.trim(), saleId);
      if (r.method === 'bakiye') this.run('INSERT INTO ledger(id, student_id, kind, amount, sale_id, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?,?)', uid(), r.student_id, 'iade', r.total, saleId, s.subjectId, s.name, reason.trim(), now());
      if (restock) for (const l of this.all('SELECT product_id, qty FROM sale_lines WHERE sale_id = ?', saleId)) {
        const p = this.one<{ stock: number | null }>('SELECT stock FROM products WHERE id = ?', l.product_id);
        if (p && p.stock !== null) {
          this.run('UPDATE products SET stock = stock + ? WHERE id = ?', l.qty, l.product_id);
          this.run('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)', uid(), r.school_id, l.product_id, 'iade', l.qty, p.stock + l.qty, saleId, s.name, reason.trim(), now());
        }
      }
      this.audit(s, 'satis.iade', 'satis', saleId, { kod: r.code, tutar: r.total, odeme: r.method, gerekce: reason.trim(), stogaDondu: restock }, r.school_id);
    });
    return this.sale(this.one('SELECT * FROM sales WHERE id = ?', saleId)!, s.role !== 'admin');
  }

  private ledger(studentId: string, limit: number): LedgerEntry[] {
    return this.all('SELECT * FROM ledger WHERE student_id = ? ORDER BY at DESC LIMIT ?', studentId, limit)
      .map(r => ({ id: r.id, kind: r.kind, amount: r.amount, saleId: r.sale_id, actorName: r.actor_name, note: r.note, at: r.at }));
  }

  // ───────────────────────── Panel ─────────────────────────
  overview(s: Session, schoolId?: string): Overview {
    this.need(s, STAFF);
    const sid = this.scope(s, schoolId);
    const today = dayOf();
    const t = this.one(`SELECT COUNT(*) AS n, COUNT(DISTINCT student_id) AS st FROM sales WHERE school_id = ? AND day = ? AND status = 'tamam'`, sid, today)!;
    const flagged = this.one<{ n: number }>(`SELECT COUNT(*) AS n FROM audit WHERE school_id = ? AND action = 'alerji.engellendi' AND at >= ?`, sid, daysAgo(1))!.n;
    let money: Overview['money'] = null;
    // Ciro yalnızca kantinci ve sistem yöneticisine. Okul yönetimi kantincinin kazancını görmez.
    if (s.role !== 'okul') {
      const m = this.one(`SELECT COALESCE(SUM(total),0) AS rev, COALESCE(SUM(CASE WHEN method='bakiye' THEN total END),0) AS b, COALESCE(SUM(CASE WHEN method='nakit' THEN total END),0) AS c
        FROM sales WHERE school_id = ? AND day = ? AND status = 'tamam'`, sid, today)!;
      const week: { day: string; revenue: number; sales: number }[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = dayOf(new Date(Date.now() - i * 86400000));
        const w = this.one(`SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS rev FROM sales WHERE school_id = ? AND day = ? AND status = 'tamam'`, sid, d)!;
        week.push({ day: d, revenue: w.rev, sales: w.n });
      }
      money = { revenue: m.rev, balanceRevenue: m.b, cashRevenue: m.c, week };
    }
    const hourly = Array.from({ length: 12 }, (_, i) => ({ hour: 7 + i, sales: 0 }));
    for (const r of this.all<{ at: string }>(`SELECT at FROM sales WHERE school_id = ? AND day = ? AND status = 'tamam'`, sid, today)) {
      const h = hourly.find(x => x.hour === hourOf(r.at)); if (h) h.sales++;
    }
    const top = this.all<{ name: string; icon: string; qty: number }>(`SELECT l.name, l.icon, SUM(l.qty) AS qty FROM sale_lines l JOIN sales s ON s.id = l.sale_id
      WHERE s.school_id = ? AND s.day >= ? AND s.status = 'tamam' GROUP BY l.name, l.icon ORDER BY qty DESC LIMIT 5`, sid, dayOf(new Date(Date.now() - 6 * 86400000)))
      .map(x => ({ name: x.name, icon: x.icon, qty: x.qty }));
    const stu = this.one(`SELECT COUNT(*) AS n, SUM(form_completed_at IS NOT NULL) AS f,
      (SELECT COUNT(DISTINCT a.student_id) FROM student_allergies a JOIN students x ON x.id = a.student_id WHERE x.school_id = ?) AS al
      FROM students WHERE school_id = ? AND active = 1`, sid, sid)!;
    const scholarship = this.one<{ n: number }>('SELECT COUNT(*) AS n FROM students WHERE school_id = ? AND active = 1 AND scholarship = 1', sid)!.n;
    const pendingRequests = this.one<{ n: number }>(`SELECT COUNT(*) AS n FROM guardian_requests q JOIN students st ON st.id = q.student_id WHERE st.school_id = ? AND q.status = 'bekliyor'`, sid)!.n;
    const pendingPrograms = this.one<{ n: number }>(`SELECT COUNT(*) AS n FROM programs WHERE status = 'bekliyor' AND (school_id = ? OR (school_id IS NULL AND ? = 1))`, sid, s.role === 'admin' ? 1 : 0)!.n;
    return {
      money, today: { sales: t.n, students: t.st, flagged }, hourly, top,
      students: { total: stu.n, formCompleted: stu.f ?? 0, withAllergy: stu.al, scholarship, pendingRequests },
      unverifiedProducts: this.one<{ n: number }>('SELECT COUNT(*) AS n FROM products WHERE school_id = ? AND active = 1 AND verified = 0', sid)!.n,
      lowStock: this.one<{ n: number }>('SELECT COUNT(*) AS n FROM products WHERE school_id = ? AND active = 1 AND stock IS NOT NULL AND stock <= low_at', sid)!.n,
      pendingPrograms: s.role === 'kantinci' ? 0 : pendingPrograms,
    };
  }

  /** Okul yönetimi satış/ciro ve stok kayıtlarını görmez; alerji, veli, ürün ve destek kayıtlarını görür. */
  auditLog(s: Session, schoolId?: string, limit = 200): AuditEntry[] {
    this.need(s, ['admin', 'okul']);
    const sid = this.scope(s, schoolId);
    const hideMoney = s.role === 'okul' ? `AND action NOT LIKE 'satis.%' AND action NOT LIKE 'stok.%'` : '';
    return this.all(`SELECT * FROM audit WHERE (school_id = ? OR (school_id IS NULL AND ? = 1)) ${hideMoney} ORDER BY id DESC LIMIT ?`, sid, s.role === 'admin' ? 1 : 0, limit)
      .map(r => ({ id: r.id, at: r.at, actorName: r.actor_name, role: r.role, schoolId: r.school_id, action: r.action, entity: r.entity, entityId: r.entity_id, detail: json(r.detail) }));
  }

  // ───────────────────────── Personel ─────────────────────────
  staff(s: Session, schoolId?: string): StaffUser[] {
    this.need(s, ['admin', 'okul']);
    const sid = this.scope(s, schoolId);
    return this.all(`SELECT * FROM users WHERE school_id = ? AND role IN ('okul','kantinci') ORDER BY role, name`, sid)
      .map(r => ({ id: r.id, username: r.username, name: r.name, role: r.role, schoolId: r.school_id, active: !!r.active }));
  }
  createStaff(s: Session, b: { schoolId?: string; name: string; username: string; password: string; role: 'okul' | 'kantinci' }): StaffUser {
    this.need(s, ['admin', 'okul']);
    const sid = this.scope(s, b.schoolId);
    if (!['okul', 'kantinci'].includes(b.role)) fail(400, 'ROL_GECERSIZ', 'Geçersiz rol.');
    if (this.one('SELECT 1 FROM users WHERE username = ?', b.username.trim())) fail(409, 'KULLANICI_VAR', 'Bu kullanıcı adı alınmış.');
    const id = uid(), { salt, hash } = hashSecret(b.password);
    this.run('INSERT INTO users(id, role, school_id, name, username, salt, hash, active, created_at) VALUES(?,?,?,?,?,?,?,1,?)', id, b.role, sid, b.name.trim(), b.username.trim(), salt, hash, now());
    this.audit(s, 'personel.ekle', 'kullanici', id, { ad: b.name, rol: b.role }, sid);
    return { id, username: b.username.trim(), name: b.name.trim(), role: b.role, schoolId: sid, active: true };
  }
  setStaffActive(s: Session, userId: string, active: boolean) {
    this.need(s, ['admin', 'okul']);
    const u = this.one('SELECT * FROM users WHERE id = ?', userId) ?? fail(404, 'KULLANICI_YOK', 'Kullanıcı bulunamadı.');
    this.scope(s, u.school_id);
    if (u.id === s.subjectId) fail(400, 'KENDINI_KAPATAMAZ', 'Kendi hesabınızı kapatamazsınız.');
    this.run('UPDATE users SET active = ? WHERE id = ?', active ? 1 : 0, userId);
    if (!active) for (const r of this.all<{ id: string; body: string }>('SELECT id, body FROM sessions')) if (json<Session>(r.body).subjectId === userId) this.logout(r.id);
    this.audit(s, active ? 'personel.ac' : 'personel.kapat', 'kullanici', userId, { ad: u.name }, u.school_id);
    return { ok: true };
  }

  // ───────────────────────── Destek / burs programları ─────────────────────────
  /**
   * Kriterlere uyan öğrenciler; en çok ihtiyacı olan önce (önce bursu olmayanlar ve en düşük bakiye, sonra en az kantin harcaması).
   * Kriterler VE ile birleşir. Boş kriter okulun tüm öğrencilerini kapsar.
   */
  matchStudents(c: Criteria, schoolId: string | null) {
    const rows = this.all(`SELECT s.*, (SELECT COALESCE(SUM(amount),0) FROM ledger l WHERE l.student_id = s.id) AS bal,
        (SELECT COALESCE(SUM(total),0) FROM sales x WHERE x.student_id = s.id AND x.status = 'tamam' AND x.at >= ?) AS spent14
      FROM students s WHERE s.active = 1 ${schoolId ? 'AND s.school_id = ?' : ''}`, daysAgo(14), ...(schoolId ? [schoolId] : []));
    const out = rows.filter(r => {
      if (c.gender && r.gender !== c.gender) return false;
      if (c.disability && !r.disability) return false;
      const age = ageOf(r.birth_date);
      if ((c.ageMin ?? null) !== null && (age === null || age < c.ageMin!)) return false;
      if ((c.ageMax ?? null) !== null && (age === null || age > c.ageMax!)) return false;
      if (c.noScholarship && r.scholarship) return false;
      if ((c.balanceBelow ?? null) !== null && r.bal >= c.balanceBelow!) return false;
      if (c.lowSpendDays && (c.lowSpendMax ?? null) !== null) {
        const spent = this.one<{ t: number }>(`SELECT COALESCE(SUM(total),0) AS t FROM sales WHERE student_id = ? AND status = 'tamam' AND at >= ?`, r.id, daysAgo(c.lowSpendDays))!.t;
        if (spent >= c.lowSpendMax!) return false;
      }
      return true;
    });
    return out.sort((a, b) => a.scholarship - b.scholarship || a.bal - b.bal || a.spent14 - b.spent14);
  }
  private cleanCriteria(c: Criteria): Criteria {
    const n = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Math.round(v)) : null);
    return {
      gender: c.gender === 'kiz' || c.gender === 'erkek' ? c.gender : null, disability: !!c.disability,
      ageMin: n(c.ageMin, 25), ageMax: n(c.ageMax, 25), noScholarship: !!c.noScholarship,
      lowSpendDays: n(c.lowSpendDays, 365) || null, lowSpendMax: n(c.lowSpendMax, 1000000), balanceBelow: n(c.balanceBelow, 1000000),
    };
  }
  /** Eşleşen öğrenci sayısı. Bağışçıya 3'ten az eşleşme sayı olarak gösterilmez (kimlik tahminini önlemek için). */
  previewProgram(s: Session, b: { criteria: Criteria; schoolId: string | null }) {
    this.need(s, ['bagisci', 'admin', 'okul']);
    const schoolId = s.role === 'okul' ? this.scope(s, b.schoolId) : b.schoolId;
    const n = this.matchStudents(this.cleanCriteria(b.criteria), schoolId).length;
    return { count: s.role === 'bagisci' && n > 0 && n < K_ANON ? null : n };
  }
  createProgram(s: Session, b: ProgramInput): Program {
    this.need(s, ['bagisci', 'admin', 'okul']);
    const schoolId = s.role === 'okul' ? this.scope(s, b.schoolId) : b.schoolId;
    if (schoolId && !this.one('SELECT 1 FROM schools WHERE id = ?', schoolId)) fail(404, 'OKUL_YOK', 'Okul bulunamadı.');
    if (!Number.isInteger(b.amount) || b.amount < 1000 || b.amount > 200000) fail(400, 'TUTAR_GECERSIZ', 'Öğrenci başına tutar ₺10 ile ₺2.000 arasında olmalı.');
    if (!Number.isInteger(b.maxStudents) || b.maxStudents < 1 || b.maxStudents > 500) fail(400, 'SAYI_GECERSIZ', 'Öğrenci sayısı 1–500 arasında olmalı.');
    const id = uid();
    this.run('INSERT INTO programs(id, donor_id, donor_name, title, message, school_id, criteria, amount, max_students, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      id, s.subjectId, s.name, b.title.trim(), b.message.trim(), schoolId, JSON.stringify(this.cleanCriteria(b.criteria)), b.amount, b.maxStudents, now());
    this.audit(s, 'destek.olustur', 'program', id, { baslik: b.title, tutar: b.amount, enFazla: b.maxStudents }, schoolId);
    return this.programView(this.one('SELECT * FROM programs WHERE id = ?', id)!, s);
  }
  private programView(r: Row, s: Session): Program & { recipients?: { name: string; className: string; school: string }[] } {
    const criteria = json<Criteria>(r.criteria);
    const donor = s.role === 'bagisci';
    const n = r.status === 'bekliyor' ? this.matchStudents(criteria, r.school_id).length : r.distributed_count;
    const mask = donor && n > 0 && n < K_ANON;
    const base: Program = {
      id: r.id, title: r.title, message: r.message, donorName: r.donor_name, schoolId: r.school_id,
      schoolName: r.school_id ? this.one<{ name: string }>('SELECT name FROM schools WHERE id = ?', r.school_id)?.name ?? '' : 'Tüm okullar',
      criteria, amount: r.amount, maxStudents: r.max_students, status: r.status, createdAt: r.created_at, decidedBy: r.decided_by, decidedAt: r.decided_at,
      distributedCount: mask ? -1 : r.distributed_count, distributedTotal: mask ? -1 : r.distributed_total,
      matchCount: r.status === 'bekliyor' ? (mask ? null : Math.min(n, r.max_students)) : null,
    };
    if (donor || r.status !== 'dagitildi') return base;
    // Kimin aldığı yalnızca okul yönetimi ve sistem yöneticisine gösterilir.
    const recipients = this.all(`SELECT st.first_name, st.last_name, st.class_name, st.school_id, sc.name AS school FROM ledger l JOIN students st ON st.id = l.student_id JOIN schools sc ON sc.id = st.school_id WHERE l.program_id = ?`, r.id)
      .filter(x => s.role === 'admin' || x.school_id === s.schoolId)
      .map(x => ({ name: `${x.first_name} ${x.last_name}`, className: x.class_name as string, school: x.school as string }));
    return { ...base, recipients };
  }
  programs(s: Session) {
    this.need(s, ['bagisci', 'admin', 'okul']);
    const rows = s.role === 'bagisci' ? this.all('SELECT * FROM programs WHERE donor_id = ? ORDER BY created_at DESC', s.subjectId)
      : s.role === 'okul' ? this.all('SELECT * FROM programs WHERE school_id = ? ORDER BY created_at DESC', s.schoolId)
      : this.all('SELECT * FROM programs ORDER BY created_at DESC');
    return rows.map(r => this.programView(r, s));
  }
  /**
   * Onay = dağıtım. Kriterlere uyan öğrenciler (en çok ihtiyacı olan önce) burslu olur ve tutar burs bakiyelerine eklenir.
   * Bağışçı kimlik görmez; kasada tutar gösterilmez. Okul yönetimi yalnızca kendi okuluna yönelik programı onaylar.
   */
  decideProgram(s: Session, id: string, approve: boolean, note = '') {
    this.need(s, ['admin', 'okul']);
    const r = this.one(`SELECT * FROM programs WHERE id = ? AND status = 'bekliyor'`, id) ?? fail(404, 'PROGRAM_YOK', 'Bekleyen program bulunamadı.');
    if (s.role === 'okul' && r.school_id !== s.schoolId) fail(403, 'YETKI_YOK', 'Tüm okullara yönelik programları sistem yöneticisi onaylar.');
    if (!approve) {
      this.run(`UPDATE programs SET status = 'reddedildi', decided_by = ?, decided_at = ? WHERE id = ?`, s.name, now(), id);
      this.audit(s, 'destek.red', 'program', id, { baslik: r.title, not: note }, r.school_id);
      return this.programView(this.one('SELECT * FROM programs WHERE id = ?', id)!, s);
    }
    const picked = this.matchStudents(json(r.criteria), r.school_id).slice(0, r.max_students);
    if (!picked.length) fail(409, 'ESLESME_YOK', 'Şu an kriterlere uyan öğrenci yok.');
    tx(this.db, () => {
      for (const st of picked) {
        this.run('UPDATE students SET scholarship = 1 WHERE id = ?', st.id);
        this.run('INSERT INTO ledger(id, student_id, kind, amount, program_id, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?,?)', uid(), st.id, 'burs', r.amount, id, s.subjectId, 'Destek programı', r.title, now());
        this.notify(st.id, 'burs', `${st.first_name} için ${tl(r.amount)} burs yüklendi`, `${r.title}${r.message ? ` — “${r.message}”` : ''}. Bu tutar yalnızca kantinde, ${st.first_name}'in kendi alışverişlerinde kullanılabilir.`);
      }
      this.run(`UPDATE programs SET status = 'dagitildi', decided_by = ?, decided_at = ?, distributed_count = ?, distributed_total = ? WHERE id = ?`, s.name, now(), picked.length, picked.length * r.amount, id);
      this.audit(s, 'destek.dagit', 'program', id, { baslik: r.title, ogrenci: picked.length, toplam: picked.length * r.amount }, r.school_id);
    });
    return this.programView(this.one('SELECT * FROM programs WHERE id = ?', id)!, s);
  }
  private seedPrograms() {
    const donor = this.one('SELECT * FROM users WHERE role = ?', 'bagisci');
    const admin = this.one('SELECT * FROM users WHERE role = ?', 'admin');
    if (!donor || !admin) return;
    const as = (u: Row): Session => ({ id: '-', kind: 'user', role: u.role, name: u.name, subjectId: u.id, schoolId: u.school_id, csrfToken: '-' });
    const p1 = this.createProgram(as(donor), { title: 'Kış dayanışması', message: 'Sıcak bir çorba, bir tost bizden.', schoolId: 'cinar', criteria: { noScholarship: true, lowSpendDays: 14, lowSpendMax: 15000 }, amount: 10000, maxStudents: 6 });
    this.decideProgram(as(admin), p1.id, true);
    this.createProgram(as(donor), { title: 'Kız öğrencilere beslenme desteği', message: '', schoolId: 'lale', criteria: { gender: 'kiz', balanceBelow: 5000 }, amount: 15000, maxStudents: 20 });
    // Örnek veli bildirimleri (demo zilinde boş görünmesin diye; dünden).
    const yday = daysAgo(1);
    for (const n of [
      { num: '1001', school: 'cinar', event: 'alerji_engel', title: 'Elif için kantinde alerji uyarısı', body: 'Fıstık ezmeli sandviç satın alınmak istendi; yer fıstığı içeriyor (hayati). Kasa satışı durdurdu.' },
      { num: '1001', school: 'cinar', event: 'gun_sonu', title: 'Elif dün kantinden 2 alışveriş yaptı', body: 'Kaşarlı tost, Ayran, Elma. Burs bakiyesinden ₺70,00.' },
      { num: '1003', school: 'cinar', event: 'gun_sonu', title: 'Nehir dün kantinden 1 alışveriş yaptı', body: 'Simit, Ayran. Nakit ₺35,00.' },
    ]) {
      const st = this.one<{ id: string }>('SELECT id FROM students WHERE school_id = ? AND number = ?', n.school, n.num);
      for (const g of st ? this.all<{ user_id: string }>('SELECT user_id FROM guardians WHERE student_id = ?', st.id) : []) {
        const chs = this.prefsOf(st!.id, g.user_id).events[n.event as NotifyEvent] || [];
        if (chs.length) this.run('INSERT INTO notifications VALUES(?,?,?,?,?,?,?,?,0)', uid(), g.user_id, st!.id, n.event, JSON.stringify(chs), n.title, n.body, yday);
      }
    }
    this.createProgram(as(donor), { title: 'Engelli öğrencilere destek', message: 'Her gün sağlıklı bir ara öğün.', schoolId: null, criteria: { disability: true }, amount: 20000, maxStudents: 10 });
  }

  // ───────────────────────── Tekrar koruması ─────────────────────────
  /** Aynı Idempotency-Key ile gelen istek (ör. ağ tekrarı) ikinci kez satış/yükleme yapmaz, ilk sonucu döndürür. */
  idem<T>(sessionId: string, key: string | undefined, fn: () => T): T {
    if (!key) return fn();
    const hit = this.one<{ body: string }>('SELECT body FROM idempotency WHERE session_id = ? AND key = ?', sessionId, key);
    if (hit) return json<T>(hit.body);
    const out = fn();
    this.run('INSERT OR IGNORE INTO idempotency VALUES(?,?,?)', sessionId, key, JSON.stringify(out));
    return out;
  }
}
