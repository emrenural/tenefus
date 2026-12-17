import type { ErrorBody, Session } from '../shared/types.ts';

export class ClientError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

let current: Session | null | undefined;
const listeners = new Set<(s: Session | null) => void>();
export function onSession(fn: (s: Session | null) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function setSession(s: Session | null) { current = s; for (const fn of listeners) fn(s); }

/** İsteği kim karşılar: normalde sunucu; tek HTML sürümünde tarayıcının içinde çalışan aynı uygulama. */
type Transport = (path: string, init: RequestInit) => Promise<Response>;
let transport: Transport = (path, init) => fetch(`/api/v1${path}`, { credentials: 'same-origin', ...init });
let resetFn: (() => Promise<void>) | null = null;
export function setInBrowserServer(t: Transport, reset: () => Promise<void>) { transport = t; resetFn = reset; }
/** Tek HTML sürümünde demo verisi tarayıcıda durur ve baştan kurulabilir. */
export const canResetDemo = () => resetFn !== null;
export const resetDemo = () => resetFn?.();

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await transport(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) } });
  } catch {
    throw new ClientError(0, 'AG_HATASI', 'Sunucuya ulaşılamadı. Bağlantıyı kontrol edin.');
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* boş */ }
  if (!res.ok) {
    const e = (body || {}) as Partial<ErrorBody>;
    if (res.status === 401 && current) setSession(null);
    throw new ClientError(res.status, e.code || 'HTTP_' + res.status, e.message || 'İstek başarısız.', e.details);
  }
  return body as T;
}

export const get = <T>(path: string) => request<T>(path);

/** Yazma işlemi: CSRF belirteci + tekrar koruma anahtarı ile gönderilir. */
export function send<T>(path: string, body: unknown = {}, opts: { method?: 'POST' | 'PUT'; key?: string } = {}) {
  return request<T>(path, {
    method: opts.method || 'POST', body: JSON.stringify(body),
    headers: { 'X-CSRF-Token': current?.csrfToken || '', ...(opts.key ? { 'Idempotency-Key': opts.key } : {}) },
  });
}

export async function loadSession() { const s = await get<Session | null>('/auth/session'); setSession(s); return s; }
export async function login(username: string, password: string) { const s = await request<Session>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }); setSession(s); return s; }
export async function studentLogin(schoolCode: string, number: string, pin: string) { const s = await request<Session>('/auth/student', { method: 'POST', body: JSON.stringify({ schoolCode, number, pin }) }); setSession(s); return s; }
export async function register(name: string, email: string, password: string, role: 'veli' | 'bagisci' = 'veli') { const s = await request<Session>('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password, role }) }); setSession(s); return s; }
export async function logout() { await request('/auth/session', { method: 'DELETE' }); setSession(null); }
