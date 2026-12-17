import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { SCHEMA } from './db-shared.ts';

export { uid, token, now, dayOf, hourOf, tx, nextCounter, SCHEMA } from './db-shared.ts';

export function hashSecret(secret: string) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(secret, salt, 32).toString('hex') };
}
export function verifySecret(secret: string, salt: string, hash: string) {
  const a = scryptSync(secret, salt, 32), b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function openDb(path = process.env.KANTIN_DB_PATH || '.data/kantin-v4.sqlite') {
  if (path !== ':memory:') mkdirSync(path.substring(0, path.lastIndexOf('/')) || '.', { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  db.exec(SCHEMA);
  return db;
}
