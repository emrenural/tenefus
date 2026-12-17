import type { AllergenId, Severity } from './allergens.ts';

/** Çalışma adı. İsim kesinleşince yalnızca burayı değiştirin. */
export const APP_NAME = 'Teneffüs';
export const APP_TAGLINE = 'Güvenli okul kantini';

export type Role = 'admin' | 'okul' | 'kantinci' | 'veli' | 'bagisci';
export const ROLE_LABELS: Record<Role | 'ogrenci', string> = {
  admin: 'Sistem yöneticisi', okul: 'Okul yönetimi', kantinci: 'Kantinci', veli: 'Veli', bagisci: 'Bağışçı', ogrenci: 'Öğrenci',
};

export interface Session {
  id: string;
  kind: 'user' | 'student';
  role: Role | 'ogrenci';
  name: string;
  /** user için kullanıcı, öğrenci için öğrenci kimliği */
  subjectId: string;
  schoolId: string | null;
  csrfToken: string;
}

export interface School { id: string; name: string; city: string; code: string; studentCount?: number }

export interface Allergy { allergen: AllergenId; severity: Severity }
export type Gender = 'kiz' | 'erkek';

/** Kasada görünen öğrenci kartı. Bakiye TUTARI ve günlük limit bilinçli olarak yoktur. */
export interface CashierStudent {
  id: string; number: string; firstName: string; lastName: string; className: string;
  photo: string | null; avatarSeed: string;
  allergies: Allergy[]; diets: string[]; notes: string; blockedCategories: string[];
  formCompleted: boolean;
  /** Burslu öğrencinin kantinde harcanabilir bakiyesi vardır; diğerleri yalnızca nakit öder. Tutar burada yoktur. */
  scholarship: boolean;
}

export interface Student extends CashierStudent {
  schoolId: string; schoolName: string;
  emergencyName: string; emergencyPhone: string;
  formCompletedAt: string | null; pinSet: boolean;
  /** Veli kuralı: burs bakiyesinden günlük en fazla harcama (kuruş). null = sınırsız */
  dailyLimit: number | null;
  gender: Gender | null; birthDate: string | null; disability: boolean;
  balance?: number;
}

export interface Product {
  id: string; schoolId: string; name: string; category: string; price: number; icon: string;
  barcode: string; ingredients: string; allergens: AllergenId[]; traces: AllergenId[];
  verified: boolean; verifiedBy: string | null; verifiedAt: string | null; source: 'manuel' | 'ai';
  active: boolean; updatedAt: string;
  /** null = stok takibi yapılmıyor */
  stock: number | null; lowAt: number;
}

export type StockKind = 'giris' | 'sayim' | 'fire' | 'satis' | 'iade';
export const STOCK_LABELS: Record<StockKind, string> = { giris: 'Mal girişi', sayim: 'Sayım', fire: 'Fire', satis: 'Satış', iade: 'İade' };
export interface StockMovement { id: string; productId: string; productName: string; icon: string; kind: StockKind; delta: number; after: number; actorName: string; note: string; at: string }

export type LineFlag = 'uygun' | 'uyari' | 'engel' | 'kisit' | 'yasak';
export interface SaleLine { productId: string; name: string; icon: string; unitPrice: number; qty: number; flag: LineFlag; reasons: string[] }
export type PayMethod = 'bakiye' | 'nakit';
export interface Sale {
  id: string; code: number; schoolId: string; studentId: string | null; studentName: string; studentNumber: string; className: string;
  cashierName: string; total: number; at: string; status: 'tamam' | 'iade'; overrideReason: string | null; method: PayMethod; lines: SaleLine[];
}

/** Bakiyeye yalnızca burs girer (okul bursu ya da onaylı destek programı). Veli para yüklemez. */
export type LedgerKind = 'satis' | 'iade' | 'duzeltme' | 'burs';
export const LEDGER_LABELS: Record<LedgerKind, string> = { satis: 'Kantin alışverişi', iade: 'İade', duzeltme: 'Düzeltme', burs: 'Burs / destek' };
export interface LedgerEntry { id: string; kind: LedgerKind; amount: number; saleId: string | null; actorName: string; note: string; at: string }

export interface AuditEntry { id: number; at: string; actorName: string; role: string; schoolId: string | null; action: string; entity: string; entityId: string; detail: Record<string, unknown> }

export interface StaffUser { id: string; username: string; name: string; role: Role; schoolId: string | null; active: boolean }

/* ───────────── Veli bildirim tercihleri ───────────── */
export type Channel = 'eposta' | 'sms' | 'arama';
export const CHANNEL_LABELS: Record<Channel, string> = { eposta: 'E-posta', sms: 'SMS', arama: 'Telefonla ara' };
export const NOTIFY_EVENTS = [
  { id: 'gun_sonu', label: 'Gün sonu alışveriş özeti', hint: 'Her gün okul bitiminde', channels: ['eposta', 'sms'] },
  { id: 'anlik', label: 'Her alışverişte', hint: 'Alışveriş yapıldığı anda', channels: ['eposta', 'sms'] },
  { id: 'dusuk_bakiye', label: 'Burs bakiyesi azaldığında', hint: 'Yalnızca burslu öğrenciler; belirlediğiniz tutarın altına inince', channels: ['eposta', 'sms'] },
  { id: 'alerji_engel', label: 'Alerjen içeren ürün almaya çalıştığında', hint: 'Kasa ürünü durdurdu', channels: ['eposta', 'sms', 'arama'] },
  { id: 'alerji_gerekceli', label: 'Ciddi alerjiye rağmen gerekçeli satış yapıldığında', hint: 'Acil durum', channels: ['eposta', 'sms', 'arama'] },
  { id: 'kisit', label: 'Kısıtınız ya da burs günlük limiti nedeniyle alışveriş yapamadığında', hint: '', channels: ['eposta', 'sms'] },
  { id: 'nakit', label: 'Burslu öğrenci nakit ödediğinde', hint: 'Burs bakiyesi varken nakit ödenirse', channels: ['eposta', 'sms'] },
  { id: 'burs', label: 'Burs yüklendiğinde', hint: 'Okul bursu ya da onaylı destek programı', channels: ['eposta', 'sms'] },
  { id: 'hareketsiz', label: '3 okul günü boyunca kantinden hiçbir şey almadığında', hint: 'Yemek yiyip yemediğini merak ediyorsanız', channels: ['eposta', 'sms'] },
] as const satisfies readonly { id: string; label: string; hint: string; channels: readonly Channel[] }[];
export type NotifyEvent = (typeof NOTIFY_EVENTS)[number]['id'];
export interface NotifyPrefs { phone: string; lowBalance: number; events: Partial<Record<NotifyEvent, Channel[]>> }
export const DEFAULT_PREFS: NotifyPrefs = {
  phone: '', lowBalance: 5000,
  events: { gun_sonu: ['eposta'], dusuk_bakiye: ['eposta'], alerji_engel: ['sms'], alerji_gerekceli: ['sms', 'arama'], kisit: [], nakit: ['eposta'], burs: ['eposta'], anlik: [], hareketsiz: [] },
};
export interface Notification { id: string; studentId: string; studentName: string; event: NotifyEvent; channels: Channel[]; title: string; body: string; at: string; read: boolean }

/* ───────────── Destek / burs programları ───────────── */
export interface Criteria {
  gender?: Gender | null;
  disability?: boolean;
  ageMin?: number | null; ageMax?: number | null;
  /** Yalnızca henüz bursu olmayan öğrenciler */
  noScholarship?: boolean;
  /** Son `lowSpendDays` günde toplam harcaması `lowSpendMax` kuruşun altında */
  lowSpendDays?: number | null; lowSpendMax?: number | null;
  /** Şu anki bakiyesi bu tutarın altında */
  balanceBelow?: number | null;
}
export type ProgramStatus = 'bekliyor' | 'dagitildi' | 'reddedildi';
export interface Program {
  id: string; title: string; message: string; donorName: string; schoolId: string | null; schoolName: string;
  criteria: Criteria; amount: number; maxStudents: number; status: ProgramStatus; createdAt: string;
  decidedBy: string | null; decidedAt: string | null; distributedCount: number; distributedTotal: number;
  /** Bağışçıya kişi bilgisi gösterilmez; 3'ten az eşleşmede sayı da gizlenir. */
  matchCount: number | null;
}

export interface Overview {
  /** Ciro ve tutarlar yalnızca kantinci ve sistem yöneticisine gelir; okul yönetimine gelmez. */
  money: { revenue: number; balanceRevenue: number; cashRevenue: number; week: { day: string; revenue: number; sales: number }[] } | null;
  today: { sales: number; students: number; flagged: number };
  hourly: { hour: number; sales: number }[];
  top: { name: string; icon: string; qty: number }[];
  students: { total: number; formCompleted: number; withAllergy: number; scholarship: number; pendingRequests: number };
  unverifiedProducts: number; lowStock: number; pendingPrograms: number;
}

export interface ErrorBody { code: string; message: string; details?: unknown }

/** Kuruş → "₺12,50" */
export const tl = (kurus: number) => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(kurus / 100);
export const ageOf = (birthDate: string | null, at = new Date()) => {
  if (!birthDate) return null;
  const b = new Date(birthDate + 'T00:00:00');
  let a = at.getFullYear() - b.getFullYear();
  if (at.getMonth() < b.getMonth() || (at.getMonth() === b.getMonth() && at.getDate() < b.getDate())) a--;
  return a;
};
