import type { DatabaseSync } from 'node:sqlite';

/**
 * Sunucu (Node) ile tarayıcı (tek HTML sürümü) arasında ortak veritabanı parçaları.
 * Burada Node'a özgü modül kullanılmaz; şifre özeti ve veritabanını açma db.ts / db.browser.ts'tedir.
 */
export const uid = (): string => {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
/** URL'de güvenle kullanılabilen rastgele anahtar (oturum ve CSRF için). */
export const token = (bytes = 24): string => {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const now = () => new Date().toISOString();

const TZ = 'Europe/Istanbul';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
/** Okulun yerel günü (YYYY-MM-DD). Gün sonu raporu ve "bugün" filtreleri bunu kullanır. */
export const dayOf = (iso: string | Date = new Date()) => dayFmt.format(typeof iso === 'string' ? new Date(iso) : iso);
export const hourOf = (iso: string) => Number(hourFmt.format(new Date(iso)));

export const SCHEMA = `
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS schools(id TEXT PRIMARY KEY, name TEXT NOT NULL, city TEXT NOT NULL, code TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('admin','okul','kantinci','veli','bagisci')),
  school_id TEXT REFERENCES schools(id), name TEXT NOT NULL, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  salt TEXT NOT NULL, hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS students(
  id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES schools(id), number TEXT NOT NULL,
  first_name TEXT NOT NULL, last_name TEXT NOT NULL, class_name TEXT NOT NULL,
  gender TEXT CHECK(gender IN ('kiz','erkek')), birth_date TEXT, disability INTEGER NOT NULL DEFAULT 0, scholarship INTEGER NOT NULL DEFAULT 0,
  -- Okulun kayıtlarındaki veli e-postaları (e-Okul vb.). Veli bu e-postayla gelirse çocuk otomatik bağlanır.
  guardian_emails TEXT NOT NULL DEFAULT '[]',
  photo TEXT, avatar_seed TEXT NOT NULL,
  diets TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '',
  daily_limit INTEGER, blocked_categories TEXT NOT NULL DEFAULT '[]',
  emergency_name TEXT NOT NULL DEFAULT '', emergency_phone TEXT NOT NULL DEFAULT '',
  pin_salt TEXT, pin_hash TEXT, form_completed_at TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL,
  UNIQUE(school_id, number));
CREATE TABLE IF NOT EXISTS guardians(student_id TEXT NOT NULL REFERENCES students(id), user_id TEXT NOT NULL REFERENCES users(id), relation TEXT NOT NULL,
  prefs TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, PRIMARY KEY(student_id, user_id));
CREATE TABLE IF NOT EXISTS guardian_requests(id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id), user_id TEXT NOT NULL REFERENCES users(id),
  relation TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'bekliyor', created_at TEXT NOT NULL, decided_by TEXT, decided_at TEXT);
CREATE TABLE IF NOT EXISTS student_allergies(student_id TEXT NOT NULL REFERENCES students(id), allergen TEXT NOT NULL, severity TEXT NOT NULL CHECK(severity IN ('hayati','ciddi','hafif')), PRIMARY KEY(student_id, allergen));
CREATE TABLE IF NOT EXISTS consents(id TEXT PRIMARY KEY, student_id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, granted INTEGER NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products(
  id TEXT PRIMARY KEY, school_id TEXT NOT NULL REFERENCES schools(id), name TEXT NOT NULL, category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK(price >= 0), icon TEXT NOT NULL DEFAULT 'serving-food', barcode TEXT NOT NULL DEFAULT '',
  ingredients TEXT NOT NULL DEFAULT '', allergens TEXT NOT NULL DEFAULT '[]', traces TEXT NOT NULL DEFAULT '[]',
  verified INTEGER NOT NULL DEFAULT 0, verified_by TEXT, verified_at TEXT, source TEXT NOT NULL DEFAULT 'manuel',
  stock INTEGER CHECK(stock IS NULL OR stock >= 0), low_at INTEGER NOT NULL DEFAULT 5,
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stock_movements(id TEXT PRIMARY KEY, school_id TEXT NOT NULL, product_id TEXT NOT NULL REFERENCES products(id), kind TEXT NOT NULL,
  delta INTEGER NOT NULL, after INTEGER NOT NULL, sale_id TEXT, actor_name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS stock_school ON stock_movements(school_id, at);
CREATE TABLE IF NOT EXISTS sales(
  id TEXT PRIMARY KEY, code INTEGER NOT NULL, school_id TEXT NOT NULL REFERENCES schools(id), student_id TEXT NOT NULL REFERENCES students(id),
  cashier_id TEXT NOT NULL, cashier_name TEXT NOT NULL, total INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'bakiye' CHECK(method IN ('bakiye','nakit')),
  at TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'tamam', override_reason TEXT, refund_reason TEXT);
CREATE INDEX IF NOT EXISTS sales_school_day ON sales(school_id, day);
CREATE INDEX IF NOT EXISTS sales_student ON sales(student_id, at);
CREATE TABLE IF NOT EXISTS sale_lines(id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id), product_id TEXT NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL, unit_price INTEGER NOT NULL, qty INTEGER NOT NULL, flag TEXT NOT NULL, reasons TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS ledger(id TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES students(id), kind TEXT NOT NULL, amount INTEGER NOT NULL, sale_id TEXT, program_id TEXT, actor_id TEXT, actor_name TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ledger_student ON ledger(student_id, at);
CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, student_id TEXT NOT NULL, event TEXT NOT NULL, channels TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS notif_user ON notifications(user_id, at);
CREATE TABLE IF NOT EXISTS programs(id TEXT PRIMARY KEY, donor_id TEXT NOT NULL, donor_name TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL DEFAULT '', school_id TEXT,
  criteria TEXT NOT NULL, amount INTEGER NOT NULL, max_students INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'bekliyor', created_at TEXT NOT NULL,
  decided_by TEXT, decided_at TEXT, distributed_count INTEGER NOT NULL DEFAULT 0, distributed_total INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor_id TEXT, actor_name TEXT NOT NULL, role TEXT NOT NULL, school_id TEXT, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '{}');
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS idempotency(session_id TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(session_id, key));
CREATE TABLE IF NOT EXISTS counters(name TEXT PRIMARY KEY, value INTEGER NOT NULL);
`;

/** Birden çok adımı tek seferde yazar; hata olursa hiçbiri kalmaz. */
export function tx<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function nextCounter(db: DatabaseSync, name: string, start = 1) {
  db.prepare('INSERT INTO counters(name, value) VALUES(?, ?) ON CONFLICT(name) DO UPDATE SET value = value + 1').run(name, start);
  return (db.prepare('SELECT value FROM counters WHERE name = ?').get(name) as { value: number }).value;
}
