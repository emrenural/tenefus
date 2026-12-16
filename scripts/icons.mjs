// Hugeicons (MIT, https://hugeicons.com) setinden yalnızca kullanılan simgeleri src/web/icons.gen.ts dosyasına çıkarır.
// Böylece uygulama internetsiz çalışır ve 6000 simgenin hepsi pakete girmez.
// Kullanım: node scripts/icons.mjs   (yeni simge eklerken aşağıdaki listelere ekleyin)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const set = JSON.parse(readFileSync(require.resolve('@iconify-json/hugeicons/icons.json'), 'utf8'));

/** Arayüz simgeleri: bileşen adı → Hugeicons adı */
export const UI = {
  Accessibility: 'wheelchair', BadgeCheck: 'checkmark-badge-01', Ban: 'unavailable', Banknote: 'money-01', Bell: 'notification-01', BellRing: 'notification-03',
  Boxes: 'warehouse', Calculator: 'cashier', Camera: 'camera-01', Check: 'tick-02', ChevronDown: 'arrow-down-01', ChevronLeft: 'arrow-left-01', ChevronRight: 'arrow-right-01',
  ArrowRight: 'arrow-right-02', ArrowUpRight: 'arrow-up-right-01', CircleCheck: 'checkmark-circle-02', CircleExclamationPoint: 'alert-circle', CircleX: 'cancel-circle',
  ClipboardCheck: 'task-done-01', ClipboardList: 'task-01', Clock: 'clock-01', Delete: 'eraser', Eye: 'view', EyeOff: 'view-off', HandHeart: 'charity',
  HeartHandshake: 'agreement-01', Info: 'information-circle', KeyRound: 'key-01', LayoutDashboard: 'dashboard-square-01', LogOut: 'logout-01', Mail: 'mail-01',
  Minus: 'minus-sign', Package: 'package', PackageMinus: 'package-remove', PackagePlus: 'package-add', PackageSearch: 'package-search', PackageX: 'package-out-of-stock',
  Pencil: 'pencil-edit-01', Plus: 'plus-sign', ReceiptText: 'invoice-01', School: 'school', ScrollText: 'license-draft', Search: 'search-01', ShieldCheck: 'security-check',
  ShieldExclamationPoint: 'alert-02', Smartphone: 'smart-phone-01', Sparkles: 'ai-magic', Trash2: 'delete-02', Undo2: 'undo-02', UserCog: 'user-settings-01',
  UserPlus: 'user-add-01', UserRound: 'user', Users: 'user-group', UsersRound: 'user-multiple', Wallet: 'wallet-01', X: 'cancel-01', Lock: 'square-lock-02',
  Tablet: 'tablet-01', Student: 'student', Database: 'database-01', ShieldUser: 'shield-user', Store: 'store-01', Github: 'github-01', Coins: 'coins-01', Chart: 'analytics-up',
};

/** Ürün simgeleri (ürün kaydındaki `icon` alanı bu adlardan biridir). */
export const FOOD = [
  'sandwich', 'bread-01', 'croissant', 'donut', 'cheese', 'fish', 'egg', 'nut', 'cookie', 'chocolate', 'candy', 'popcorn', 'wheat', 'corn',
  'cupcake-01', 'cake-slice', 'ice-cream-bowl', 'ice-cream-01', 'yogurt', 'apple', 'banana', 'orange', 'grapes', 'cherry', 'watermelon',
  'glass-water', 'milk-bottle', 'milk-carton', 'drink', 'soft-drink-01', 'tea', 'coffee-01', 'soup', 'rice-bowl-01', 'steak', 'serving-food',
];

const out = {};
for (const name of [...Object.values(UI), ...FOOD]) {
  const icon = set.icons[name];
  if (!icon) throw new Error(`Hugeicons'ta yok: ${name}`);
  out[name] = icon.body;
}
const ts = `// Bu dosya scripts/icons.mjs ile üretildi; elle düzenlemeyin.
// Simgeler: Hugeicons (MIT) — https://hugeicons.com
export const ICONS = ${JSON.stringify(out, null, 0).replace(/","/g, '",\n  "')} as const;
export type IconName = keyof typeof ICONS;
export const UI_ICONS = ${JSON.stringify(UI)} as const;
export const FOOD_ICONS = ${JSON.stringify(FOOD)} as const;
export type FoodIcon = (typeof FOOD_ICONS)[number];
`;
writeFileSync(new URL('../src/web/icons.gen.ts', import.meta.url), ts);
console.log(`${Object.keys(out).length} simge yazıldı`);
