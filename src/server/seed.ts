import type { DatabaseSync } from 'node:sqlite';
import type { AllergenId } from '../shared/allergens.ts';
import { checkProduct } from '../shared/allergy.ts';
import { DEFAULT_PREFS, type Allergy, type Gender } from '../shared/types.ts';
import { dayOf, hashSecret, nextCounter, now, tx, uid } from './db.ts';

export const DEMO_PASSWORD = 'demo1234';
export const DEMO_PIN = '1234';

/** Örnek hesaplar. Giriş ekranında listelenir; gerçek kullanıma uygun değildir. */
export const DEMO_ACCOUNTS = [
  { username: 'admin', name: 'Sistem Yöneticisi', role: 'admin', school: null },
  { username: 'okul.cinar', name: 'Zeynep Arslan (Müdür Yrd.)', role: 'okul', school: 'cinar' },
  { username: 'kantin.cinar', name: 'Hasan Usta', role: 'kantinci', school: 'cinar' },
  { username: 'okul.lale', name: 'Murat Kaya (Rehber Öğrt.)', role: 'okul', school: 'lale' },
  { username: 'kantin.lale', name: 'Fatma Abla', role: 'kantinci', school: 'lale' },
  { username: 'ayse@ornek.com', name: 'Ayşe Yılmaz', role: 'veli', school: null },
  { username: 'mehmet@ornek.com', name: 'Mehmet Demir', role: 'veli', school: null },
  { username: 'bagis@ornek.com', name: 'Umut Dayanışma Derneği (demo)', role: 'bagisci', school: null },
] as const;

const SCHOOLS = [
  { id: 'cinar', name: 'Çınar Ortaokulu', city: 'İstanbul · Kadıköy', code: 'CINAR' },
  { id: 'lale', name: 'Lale Anadolu Lisesi', city: 'Ankara · Çankaya', code: 'LALE' },
];

// [ad, kategori, fiyat(kuruş), simge (Hugeicons adı), içindekiler, alerjenler, eser, doğrulandı, stok]
type P = [string, string, number, string, string, AllergenId[], AllergenId[], boolean, number | null];
const CATALOG: P[] = [
  ['Kaşarlı tost', 'Sıcak', 4500, 'sandwich', 'Ekmek (buğday unu), kaşar peyniri, tereyağı', ['gluten', 'sut'], [], true, 40],
  ['Karışık tost', 'Sıcak', 5500, 'bread-01', 'Ekmek (buğday unu), kaşar peyniri, dana sucuk', ['gluten', 'sut'], ['hardal'], true, 30],
  ['Peynirli poğaça', 'Unlu mamul', 2500, 'croissant', 'Buğday unu, beyaz peynir, yumurta, süt, ayçiçek yağı', ['gluten', 'sut', 'yumurta'], ['susam'], true, 35],
  ['Simit', 'Unlu mamul', 2000, 'donut', 'Buğday unu, susam, pekmez, su, tuz', ['gluten', 'susam'], [], true, 40],
  ['Fıstık ezmeli sandviç', 'Soğuk', 5000, 'nut', 'Tam buğday ekmeği, fıstık ezmesi, muz', ['gluten', 'yer_fistigi'], ['sert_kabuklu'], true, 15],
  ['Ton balıklı sandviç', 'Soğuk', 6000, 'fish', 'Ekmek (buğday unu), ton balığı, mısır, mayonez (yumurta, hardal)', ['gluten', 'balik', 'yumurta', 'hardal'], [], true, 15],
  ['Peynirli sandviç', 'Soğuk', 4500, 'cheese', 'Ekmek (buğday unu), beyaz peynir, domates, salatalık', ['gluten', 'sut'], [], true, 25],
  ['Glutensiz kek', 'Tatlı', 3500, 'cupcake-01', 'Pirinç unu, yumurta, şeker, ayçiçek yağı, kakao', ['yumurta'], [], true, 20],
  ['Sütlü puding', 'Tatlı', 3000, 'ice-cream-bowl', 'Süt, şeker, mısır nişastası, vanilya', ['sut'], [], true, 20],
  ['Çikolatalı gofret', 'Paketli', 2000, 'chocolate', 'Şeker, buğday unu, bitkisel yağ, kakao, süt tozu, soya lesitini', ['gluten', 'sut', 'soya'], ['yer_fistigi', 'sert_kabuklu'], true, 60],
  ['Fındıklı bar', 'Paketli', 3000, 'cookie', 'Fındık, yulaf, bal, kuru üzüm', ['sert_kabuklu', 'gluten'], ['yer_fistigi', 'susam'], true, 30],
  ['Kuru meyve karışımı', 'Paketli', 3500, 'grapes', 'Kuru kayısı, kuru üzüm, kuru incir', ['sulfit'], ['sert_kabuklu', 'yer_fistigi'], true, 25],
  ['Susamlı çubuk kraker', 'Paketli', 1500, 'wheat', 'Buğday unu, susam, bitkisel yağ, tuz', ['gluten', 'susam'], [], false, 50],
  ['Patlamış mısır', 'Paketli', 1500, 'popcorn', 'Mısır, ayçiçek yağı, tuz', [], [], false, 40],
  ['Elma', 'Meyve', 1000, 'apple', 'Elma', [], [], true, 60],
  ['Muz', 'Meyve', 1500, 'banana', 'Muz', [], [], true, 40],
  ['Mandalina', 'Meyve', 1000, 'orange', 'Mandalina', [], [], true, 60],
  ['Haşlanmış yumurta', 'Soğuk', 1200, 'egg', 'Yumurta', ['yumurta'], [], true, 30],
  ['Su (0,5 L)', 'İçecek', 800, 'glass-water', 'İçme suyu', [], [], true, null],
  ['Ayran', 'İçecek', 1500, 'milk-bottle', 'Yoğurt (süt), su, tuz', ['sut'], [], true, 50],
  ['Kefir', 'İçecek', 2500, 'milk-carton', 'Fermente süt, kefir kültürü', ['sut'], [], true, 20],
  ['Taze portakal suyu', 'İçecek', 3000, 'drink', 'Portakal', [], [], true, 20],
  ['Ihlamur', 'İçecek', 1000, 'tea', 'Ihlamur, su', [], [], true, null],
  ['Meyveli yoğurt', 'Tatlı', 2500, 'yogurt', 'Yoğurt (süt), çilek, şeker', ['sut'], [], false, 20],
];

/** Kardeşler aynı soyadını taşır; velilere bağlı öğrenciler sabit tanımlanır. */
type S = { first: string; last: string; g: Gender; allergies?: Allergy[]; diets?: string[]; notes?: string; disability?: boolean; parent?: [string, string]; emails?: string[]; support?: boolean; /** okul bursu alan öğrenci (support da burslu başlar) */ burs?: boolean; noForm?: boolean; rules?: { limit?: number; blocked?: string[] } };
const STUDENTS: Record<string, S[]> = {
  cinar: [
    { first: 'Elif', last: 'Yılmaz', g: 'kiz', allergies: [{ allergen: 'yer_fistigi', severity: 'hayati' }, { allergen: 'sert_kabuklu', severity: 'ciddi' }], notes: 'Adrenalin oto-enjektörü çantasında, okul hemşiresinde yedek var.', parent: ['ayse@ornek.com', 'Anne'], rules: { limit: 10000, blocked: ['Paketli'] }, burs: true },
    { first: 'Yusuf', last: 'Aksoy', g: 'erkek' },
    { first: 'Nehir', last: 'Demir', g: 'kiz', allergies: [{ allergen: 'gluten', severity: 'ciddi' }], diets: ['glutensiz'], parent: ['mehmet@ornek.com', 'Baba'] },
    { first: 'Kerem', last: 'Demir', g: 'erkek', allergies: [{ allergen: 'sut', severity: 'hafif' }], parent: ['mehmet@ornek.com', 'Baba'] },
    { first: 'Defne', last: 'Demir', g: 'kiz', emails: ['mehmet@ornek.com'] }, // okul kaydında var; veli "Çocuk ekle" ile kendisi bağlar
    { first: 'Ali', last: 'Öztürk', g: 'erkek', diets: ['vejetaryen'] },
    { first: 'Duru', last: 'Kurt', g: 'kiz' },
    { first: 'Aras', last: 'Kaya', g: 'erkek', allergies: [{ allergen: 'yumurta', severity: 'ciddi' }, { allergen: 'susam', severity: 'hafif' }] },
    { first: 'Ecrin', last: 'Şahin', g: 'kiz' },
    { first: 'Emir', last: 'Çelik', g: 'erkek', disability: true },
    { first: 'Asel', last: 'Doğan', g: 'kiz', support: true },
    { first: 'Ömer', last: 'Aydın', g: 'erkek', support: true },
    { first: 'Lina', last: 'Koç', g: 'kiz', support: true, disability: true },
    { first: 'Mert', last: 'Arslan', g: 'erkek', noForm: true },
    { first: 'Ada', last: 'Aksoy', g: 'kiz', noForm: true },
    { first: 'Can', last: 'Kurt', g: 'erkek', noForm: true },
  ],
  lale: [
    { first: 'Zeynep', last: 'Öztürk', g: 'kiz' },
    { first: 'Can', last: 'Yılmaz', g: 'erkek', allergies: [{ allergen: 'balik', severity: 'ciddi' }], parent: ['ayse@ornek.com', 'Anne'] },
    { first: 'Deniz', last: 'Kara', g: 'kiz', allergies: [{ allergen: 'gluten', severity: 'hayati' }], diets: ['glutensiz'] },
    { first: 'Ahmet', last: 'Şen', g: 'erkek' },
    { first: 'Selin', last: 'Uçar', g: 'kiz', diets: ['sekersiz'] },
    { first: 'Baran', last: 'Yıldız', g: 'erkek' },
    { first: 'Ela', last: 'Güneş', g: 'kiz', disability: true },
    { first: 'Burak', last: 'Polat', g: 'erkek', allergies: [{ allergen: 'sut', severity: 'ciddi' }] },
    { first: 'İrem', last: 'Taş', g: 'kiz', support: true },
    { first: 'Yiğit', last: 'Erdem', g: 'erkek' },
    { first: 'Melis', last: 'Avcı', g: 'kiz', support: true },
    { first: 'Efe', last: 'Tekin', g: 'erkek', support: true },
    { first: 'Nisa', last: 'Bulut', g: 'kiz' },
    { first: 'Kaan', last: 'Özer', g: 'erkek', noForm: true },
    { first: 'Sude', last: 'Çakır', g: 'kiz', noForm: true },
    { first: 'Arda', last: 'Ateş', g: 'erkek', noForm: true },
  ],
};
const CLASSES: Record<string, [string, number][]> = {
  cinar: [['5-A', 10], ['5-B', 10], ['6-A', 11], ['7-C', 12], ['8-A', 13]],
  lale: [['9-A', 14], ['9-C', 14], ['10-B', 15], ['11-A', 16], ['12-D', 17]],
};

/** Tekrarlanabilir rastgele sayı (her kurulumda aynı demo verisi). */
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

export function seedIfEmpty(db: DatabaseSync): boolean {
  if ((db.prepare('SELECT COUNT(*) AS n FROM schools').get() as { n: number }).n > 0) return false;
  tx(db, () => seed(db));
  return true;
}

function seed(db: DatabaseSync) {
  const r = rng(42);
  const t0 = now();
  const ago = (days: number, h = 8) => { const d = new Date(); d.setDate(d.getDate() - days); d.setHours(h, 0, 0, 0); return d; };
  for (const s of SCHOOLS) db.prepare('INSERT INTO schools VALUES(?,?,?,?,?)').run(s.id, s.name, s.city, s.code, t0);

  const users: Record<string, string> = {};
  for (const a of DEMO_ACCOUNTS) {
    const { salt, hash } = hashSecret(DEMO_PASSWORD);
    const id = uid(); users[a.username] = id;
    db.prepare('INSERT INTO users(id, role, school_id, name, username, salt, hash, active, created_at) VALUES(?,?,?,?,?,?,?,1,?)').run(id, a.role, a.school, a.name, a.username, salt, hash, t0);
  }

  for (const s of SCHOOLS) {
    const kantinci = DEMO_ACCOUNTS.find(a => a.role === 'kantinci' && a.school === s.id)!;
    const products: { id: string; price: number; name: string; icon: string; category: string; allergens: AllergenId[]; traces: AllergenId[]; verified: boolean; stock: number | null }[] = [];
    for (const [name, category, price, icon, ingredients, allergens, traces, verified, stock] of CATALOG) {
      const id = uid();
      db.prepare(`INSERT INTO products(id, school_id, name, category, price, icon, ingredients, allergens, traces, verified, verified_by, verified_at, source, stock, low_at, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, s.id, name, category, price, icon, ingredients, JSON.stringify(allergens), JSON.stringify(traces),
        verified ? 1 : 0, verified ? kantinci.name : null, verified ? t0 : null, verified ? 'manuel' : 'ai', stock, 5, t0, t0);
      if (stock !== null) db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid(), s.id, id, 'giris', stock, stock, null, kantinci.name, 'Dönem başı mal girişi', ago(7, 7).toISOString());
      products.push({ id, price, name, icon, category, allergens, traces, verified, stock });
    }

    const students: { id: string; number: string; allergies: Allergy[]; blocked: string[]; spec: S }[] = [];
    STUDENTS[s.id].forEach((spec, i) => {
      const id = uid();
      const [cls, age] = CLASSES[s.id][i % 5];
      const birth = `${2026 - age - (r() < 0.5 ? 1 : 0)}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 27)).padStart(2, '0')}`;
      const filled = !spec.noForm;
      const pin = filled ? hashSecret(DEMO_PIN) : null;
      const emails = spec.emails ?? (spec.parent ? [spec.parent[0]] : []);
      db.prepare(`INSERT INTO students(id, school_id, number, first_name, last_name, class_name, gender, birth_date, disability, guardian_emails, avatar_seed,
          diets, notes, daily_limit, blocked_categories, emergency_name, emergency_phone, pin_salt, pin_hash, form_completed_at, created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, s.id, String(1001 + i), spec.first, spec.last, cls, spec.g, birth, spec.disability ? 1 : 0, JSON.stringify(emails),
        `${spec.first}-${spec.last}-${i}`, JSON.stringify(spec.diets ?? []), spec.notes ?? '', spec.rules?.limit ?? null, JSON.stringify(spec.rules?.blocked ?? []),
        filled ? `${spec.last} ailesi` : '', filled ? `0532 000 ${String(10 + i).padStart(2, '0')} ${String(20 + i).padStart(2, '0')}` : '',
        pin?.salt ?? null, pin?.hash ?? null, filled ? t0 : null, t0);
      for (const a of spec.allergies ?? []) db.prepare('INSERT INTO student_allergies VALUES(?,?,?)').run(id, a.allergen, a.severity);
      if (spec.parent) {
        const prefs = { ...DEFAULT_PREFS, phone: spec.parent[0].startsWith('ayse') ? '0532 111 22 33' : '0533 444 55 66' };
        db.prepare('INSERT INTO guardians VALUES(?,?,?,?,?)').run(id, users[spec.parent[0]], spec.parent[1], JSON.stringify(prefs), t0);
        for (const kind of ['kvkk', 'saglik', 'fotograf', 'bildirim']) db.prepare('INSERT INTO consents VALUES(?,?,?,?,1,?)').run(uid(), id, users[spec.parent[0]], kind, t0);
      }
      students.push({ id, number: String(1001 + i), allergies: spec.allergies ?? [], blocked: spec.rules?.blocked ?? [], spec });
    });

    // Bakiye yalnızca burslu öğrencilerde var: okul yönetimi ayın başında burs yükledi. Diğer öğrenciler kantinde nakit öder.
    const okul = DEMO_ACCOUNTS.find(a => a.role === 'okul' && a.school === s.id)!;
    const balances = new Map<string, number>();
    for (const st of students) {
      if (!st.spec.support && !st.spec.burs) { balances.set(st.id, 0); continue; }
      const amount = st.spec.burs ? 30000 : 40000;
      db.prepare('UPDATE students SET scholarship = 1 WHERE id = ?').run(st.id);
      db.prepare('INSERT INTO ledger(id, student_id, kind, amount, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?)').run(uid(), st.id, 'burs', amount, users[okul.username], okul.name, 'Okul bursu', ago(20).toISOString());
      db.prepare('INSERT INTO audit(at, actor_id, actor_name, role, school_id, action, entity, entity_id, detail) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(ago(20).toISOString(), users[okul.username], okul.name, 'okul', s.id, 'burs.yukle', 'ogrenci', st.id, JSON.stringify({ numara: st.number, tutar: amount, not: 'Okul bursu' }));
      balances.set(st.id, amount);
    }
    const stock = new Map(products.map(p => [p.id, p.stock]));
    for (let d = 6; d >= 0; d--) {
      const day = ago(d);
      if (day.getDay() === 0 || day.getDay() === 6) continue; // hafta sonu kantin kapalı
      const nowHour = new Date().getHours();
      for (const st of students) {
        if (r() < (st.spec.support ? 0.8 : 0.35)) continue;
        const hour = [10, 10, 11, 12, 12, 12, 13, 14][Math.floor(r() * 8)];
        if (d === 0 && hour > nowHour) continue;
        const at = new Date(day); at.setHours(hour, Math.floor(r() * 50), Math.floor(r() * 59), 0);
        const ok = products.filter(p => checkProduct(p, st.allergies, st.blocked).flag === 'uygun' && (stock.get(p.id) ?? 99) > 3);
        const lines: { p: typeof products[number]; qty: number }[] = [];
        for (let k = 0, n = st.spec.support ? 1 : 1 + Math.floor(r() * 3); k < n; k++) {
          const p = ok[Math.floor(r() * ok.length)];
          const ex = lines.find(l => l.p.id === p.id); if (ex) ex.qty++; else lines.push({ p, qty: 1 });
        }
        const total = lines.reduce((t, l) => t + l.p.price * l.qty, 0);
        const method = balances.get(st.id)! > 0 && r() < 0.85 ? 'bakiye' : 'nakit';
        if (method === 'bakiye' && total > (balances.get(st.id) || 0)) continue;
        if (method === 'bakiye') balances.set(st.id, balances.get(st.id)! - total);
        const saleId = uid(), iso = at.toISOString();
        const code = nextCounter(db, `sale:${s.id}`, 1);
        db.prepare('INSERT INTO sales(id, code, school_id, student_id, cashier_id, cashier_name, total, method, at, day) VALUES(?,?,?,?,?,?,?,?,?,?)').run(saleId, code, s.id, st.id, users[kantinci.username], kantinci.name, total, method, iso, dayOf(iso));
        for (const l of lines) {
          db.prepare('INSERT INTO sale_lines VALUES(?,?,?,?,?,?,?,?,?)').run(uid(), saleId, l.p.id, l.p.name, l.p.icon, l.p.price, l.qty, 'uygun', '[]');
          const cur = stock.get(l.p.id);
          if (cur !== null && cur !== undefined) { stock.set(l.p.id, cur - l.qty); db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid(), s.id, l.p.id, 'satis', -l.qty, cur - l.qty, saleId, kantinci.name, '', iso); }
        }
        if (method === 'bakiye') db.prepare('INSERT INTO ledger(id, student_id, kind, amount, sale_id, actor_id, actor_name, note, at) VALUES(?,?,?,?,?,?,?,?,?)').run(uid(), st.id, 'satis', -total, saleId, users[kantinci.username], kantinci.name, '', iso);
      }
    }
    // Demo için: biri tükenmiş, biri azalmış ürün.
    const setStock = (name: string, value: number) => {
      const p = products.find(x => x.name === name)!; const cur = stock.get(p.id)!;
      db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?,?,?,?)').run(uid(), s.id, p.id, 'sayim', value - cur, value, null, kantinci.name, 'Gün sonu sayımı', ago(1, 16).toISOString());
      stock.set(p.id, value);
    };
    setStock('Kefir', 0); setStock('Simit', 3);
    for (const [id, v] of stock) if (v !== null) db.prepare('UPDATE products SET stock = ? WHERE id = ?').run(v, id);
  }
  db.prepare('INSERT INTO audit(at, actor_id, actor_name, role, school_id, action, entity, entity_id, detail) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(t0, null, 'Sistem', 'admin', null, 'demo.kurulum', 'sistem', '-', JSON.stringify({ okul: SCHOOLS.length, not: 'Örnek veri yüklendi' }));
}
