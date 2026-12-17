import type { DatabaseSync } from 'node:sqlite';
import initSqlJs, { type Database, type SqlJsStatic, type SqlValue } from 'sql.js';
import { SCHEMA } from './db-shared.ts';

export { uid, token, now, dayOf, hourOf, tx, nextCounter, SCHEMA } from './db-shared.ts';

/**
 * Tek HTML sürümünün veritabanı: SQLite'ın tarayıcıda çalışan hâli (sql.js).
 * Sunucudaki node:sqlite ile aynı tabloları ve sorguları kullanır; veri tarayıcıda saklanır
 * (önce localStorage, sığmazsa IndexedDB). Kurulum ya da sunucu gerekmez.
 */

// ───────────── Şifre/PIN özeti: tarayıcıda eşzamanlı çalışan tuzlu, yinelemeli SHA-256 ─────────────
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
function sha256(data: Uint8Array): Uint8Array {
  const len = data.length, bitLen = len * 8, total = ((len + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(total); m.set(data); m[len] = 0x80;
  const dv = new DataView(m.buffer); dv.setUint32(total - 4, bitLen >>> 0); dv.setUint32(total - 8, Math.floor(bitLen / 2 ** 32));
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const r = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const out = new Uint8Array(32); const ov = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]);
  return out;
}
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('');
const enc = new TextEncoder();
function derive(secret: string, salt: string) {
  const s = enc.encode(salt + ':' + secret);
  let h = sha256(s);
  for (let i = 0; i < 2000; i++) { const buf = new Uint8Array(h.length + s.length); buf.set(h); buf.set(s, h.length); h = sha256(buf); }
  return hex(h);
}
export function hashSecret(secret: string) {
  const salt = hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: derive(secret, salt) };
}
export function verifySecret(secret: string, salt: string, hash: string) {
  const a = derive(secret, salt);
  let diff = a.length ^ hash.length;
  for (let i = 0; i < a.length && i < hash.length; i++) diff |= a.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}
/** Testler için: SHA-256 doğru mu? */
export const sha256Hex = (s: string) => hex(sha256(enc.encode(s)));

// ───────────── node:sqlite ile aynı biçimde çalışan küçük uyarlayıcı ─────────────
type Arg = SqlValue | boolean | undefined;
const norm = (args: Arg[]): SqlValue[] => args.map(a => (a === undefined ? null : typeof a === 'boolean' ? (a ? 1 : 0) : a));
let dirty = false;

function wrap(db: Database) {
  const prepare = (sql: string) => ({
    get(...args: Arg[]) {
      const st = db.prepare(sql);
      try { st.bind(norm(args)); return st.step() ? st.getAsObject() : undefined; } finally { st.free(); }
    },
    all(...args: Arg[]) {
      const st = db.prepare(sql); const out: Record<string, SqlValue>[] = [];
      try { st.bind(norm(args)); while (st.step()) out.push(st.getAsObject()); return out; } finally { st.free(); }
    },
    run(...args: Arg[]) {
      db.run(sql, norm(args)); dirty = true;
      return { changes: db.getRowsModified(), lastInsertRowid: 0 };
    },
  });
  return { prepare, exec(sql: string) { db.exec(sql); if (!/^\s*(select|pragma)/i.test(sql)) dirty = true; } };
}

// ───────────── Saklama ─────────────
const KEY = 'tenefus-veritabani-v1';
const IDB = 'tenefus';
let SQL: SqlJsStatic | null = null;
let saved: Uint8Array | null = null;
let live: Database | null = null;

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return resolve(undefined);
    const open = indexedDB.open(IDB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('db');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const t = open.result.transaction('db', mode); const req = fn(t.objectStore('db'));
      t.oncomplete = () => { open.result.close(); resolve(req.result as T); };
      t.onerror = () => { open.result.close(); reject(t.error); };
    };
  });
}
const toB64 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** sql.js'i yükler ve kayıtlı veritabanını okur. openDb'den önce bir kez çağrılır. */
export async function initBrowserDb() {
  // Paket CommonJS biçiminde; bazı paketleyiciler işlevi `default` altında verir.
  const m = initSqlJs as unknown as typeof initSqlJs & { default?: { Module?: typeof initSqlJs }; Module?: typeof initSqlJs };
  const init = [m, m.default, m.default?.Module, m.Module].find(f => typeof f === 'function') as typeof initSqlJs;
  SQL = await init();
  saved = null;
  try {
    const ls = localStorage.getItem(KEY);
    if (ls) saved = fromB64(ls);
    else if (localStorage.getItem(KEY + ':yer') === 'idb') saved = (await idb<Uint8Array>('readonly', s => s.get(KEY))) ?? null;
  } catch { saved = null; }
}

export function openDb(_path?: string): DatabaseSync {
  if (!SQL) throw new Error('initBrowserDb çağrılmadı');
  try { live = saved ? new SQL.Database(saved) : new SQL.Database(); live.exec('SELECT count(*) FROM sqlite_master'); }
  catch { live = new SQL.Database(); } // bozuk kayıt: temiz başla
  live.exec(SCHEMA);
  dirty = !saved;
  return wrap(live) as unknown as DatabaseSync;
}

/** Son istekte bir şey değiştiyse veritabanını tarayıcıya yazar. */
export async function persist() {
  if (!dirty || !live) return;
  dirty = false;
  const bytes = live.export();
  live.exec('PRAGMA foreign_keys=ON;'); // export bağlantıyı yeniden açar; ayarı tazele
  try {
    localStorage.setItem(KEY, toB64(bytes)); localStorage.removeItem(KEY + ':yer');
  } catch {
    try { localStorage.removeItem(KEY); await idb('readwrite', s => s.put(bytes, KEY)); localStorage.setItem(KEY + ':yer', 'idb'); }
    catch (e) { console.warn('Veri kaydedilemedi', e); }
  }
}

/** Demo verisini siler; sayfa yenilenince örnek veriler baştan kurulur. */
export async function wipe() {
  live = null; dirty = false;
  try { localStorage.removeItem(KEY); localStorage.removeItem(KEY + ':yer'); } catch { /* */ }
  try { await idb('readwrite', s => s.delete(KEY)); } catch { /* */ }
}
