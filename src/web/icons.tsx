import type { CSSProperties } from 'react';
import { ICONS, type IconName, type FoodIcon, FOOD_ICONS } from './icons.gen.ts';

export interface IconProps { size?: number; className?: string; style?: CSSProperties; color?: string; 'aria-hidden'?: boolean; 'aria-label'?: string; strokeWidth?: number }
export type IconComponent = (p: IconProps) => React.JSX.Element;

/** Hugeicons simgesi (MIT). Gövde, scripts/icons.mjs ile üretilmiş sabit veriden gelir. */
export function Icon({ name, size = 20, className, style, color, strokeWidth, ...aria }: IconProps & { name: IconName }) {
  const label = aria['aria-label'];
  return <svg viewBox="0 0 24 24" width={size} height={size} className={`hi ${className ?? ''}`} style={{ ...style, ...(color ? { color } : {}), ...(strokeWidth ? { ['--hi-sw' as string]: strokeWidth } : {}) }}
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
    dangerouslySetInnerHTML={{ __html: ICONS[name] }} />;
}
const mk = (name: IconName): IconComponent => (p: IconProps) => <Icon name={name} {...p} />;

// Kodda kullanılan adlar korunur; yalnızca görünüm Hugeicons'a geçer.
export const Accessibility = mk('wheelchair'), BadgeCheck = mk('checkmark-badge-01'), Ban = mk('unavailable'), Banknote = mk('money-01'),
  Bell = mk('notification-01'), BellRing = mk('notification-03'), Boxes = mk('warehouse'), Calculator = mk('cashier'), Camera = mk('camera-01'),
  Check = mk('tick-02'), ChevronDown = mk('arrow-down-01'), ChevronLeft = mk('arrow-left-01'), ChevronRight = mk('arrow-right-01'), ArrowRight = mk('arrow-right-02'),
  ArrowUpRight = mk('arrow-up-right-01'), CircleCheck = mk('checkmark-circle-02'), CircleExclamationPoint = mk('alert-circle'), CircleX = mk('cancel-circle'),
  ClipboardCheck = mk('task-done-01'), ClipboardList = mk('task-01'), Clock = mk('clock-01'), Delete = mk('eraser'), Eye = mk('view'), EyeOff = mk('view-off'),
  HandHeart = mk('charity'), HeartHandshake = mk('agreement-01'), Info = mk('information-circle'), KeyRound = mk('key-01'), LayoutDashboard = mk('dashboard-square-01'),
  LogOut = mk('logout-01'), Mail = mk('mail-01'), Minus = mk('minus-sign'), Package = mk('package'), PackageMinus = mk('package-remove'), PackagePlus = mk('package-add'),
  PackageSearch = mk('package-search'), PackageX = mk('package-out-of-stock'), Pencil = mk('pencil-edit-01'), Plus = mk('plus-sign'), ReceiptText = mk('invoice-01'),
  School = mk('school'), ScrollText = mk('license-draft'), Search = mk('search-01'), ShieldCheck = mk('security-check'), ShieldExclamationPoint = mk('alert-02'),
  Smartphone = mk('smart-phone-01'), Sparkles = mk('ai-magic'), Trash2 = mk('delete-02'), Undo2 = mk('undo-02'), UserCog = mk('user-settings-01'), UserPlus = mk('user-add-01'),
  UserRound = mk('user'), Users = mk('user-group'), UsersRound = mk('user-multiple'), Wallet = mk('wallet-01'), X = mk('cancel-01'), Lock = mk('square-lock-02'),
  Tablet = mk('tablet-01'), Student = mk('student'), Database = mk('database-01'), ShieldUser = mk('shield-user'), Store = mk('store-01'), Coins = mk('coins-01'), Chart = mk('analytics-up');

/* ───────────── Ürün simgesi ───────────── */
export { FOOD_ICONS, type FoodIcon };
const isFood = (x: string): x is FoodIcon => (FOOD_ICONS as readonly string[]).includes(x);

/** Ürün görseli: besin grubuna göre pastel zemin + koyu tonda simge. */
export function ProductIcon({ icon, size = 40, className = '' }: { icon: string; size?: number; className?: string }) {
  return <span className={`pi tone-${toneOfIcon(icon)} ${className}`} style={{ width: size, height: size }} aria-hidden>
    <Icon name={isFood(icon) ? icon : 'serving-food'} size={Math.round(size * 0.56)} />
  </span>;
}

/** Simgenin ait olduğu besin grubuna göre ton (kategori adı kantinciye bağlı olduğu için simgeden türetilir). */
const TONE: Record<string, string> = {
  apple: 'leaf', banana: 'leaf', orange: 'leaf', grapes: 'leaf', cherry: 'leaf', watermelon: 'leaf', corn: 'leaf',
  'glass-water': 'sky', 'milk-bottle': 'sky', 'milk-carton': 'sky', drink: 'sky', 'soft-drink-01': 'sky', tea: 'sky', 'coffee-01': 'sky',
  'cupcake-01': 'rose', 'cake-slice': 'rose', 'ice-cream-bowl': 'rose', 'ice-cream-01': 'rose', yogurt: 'rose', candy: 'rose',
  chocolate: 'lilac', cookie: 'lilac', popcorn: 'lilac', wheat: 'lilac', nut: 'lilac',
  croissant: 'butter', donut: 'butter', 'bread-01': 'butter',
  sandwich: 'peach', soup: 'peach', steak: 'peach', 'rice-bowl-01': 'peach', 'serving-food': 'peach',
  cheese: 'mint', fish: 'mint', egg: 'mint',
};
export const toneOfIcon = (icon: string) => TONE[icon] ?? 'sky';
