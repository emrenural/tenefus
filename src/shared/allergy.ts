import { allergenLabel, type AllergenId } from './allergens.ts';
import type { Allergy, LineFlag } from './types.ts';

export interface CheckProduct { allergens: AllergenId[]; traces: AllergenId[]; verified: boolean; category?: string; name?: string }
export interface CheckResult { flag: LineFlag; reasons: string[] }

const rank: Record<LineFlag, number> = { uygun: 0, uyari: 1, engel: 2, kisit: 3, yasak: 4 };
const worse = (a: LineFlag, b: LineFlag) => (rank[a] >= rank[b] ? a : b);
export const sellable = (f: LineFlag) => f !== 'yasak' && f !== 'kisit';

/**
 * Bir ürünün bir öğrenciye satılıp satılamayacağını belirler. Kasa (anında gösterim)
 * ve sunucu (kesin karar) aynı fonksiyonu kullanır.
 *
 * - yasak : Hayati alerjen içerir ya da eser miktar riski taşır. Hiçbir koşulda satılmaz.
 * - kisit : Velinin kapattığı kategori (ör. gazlı içecek). Satılmaz; alerji değildir.
 * - engel : Ciddi alerjen içerir. Kantinci yalnızca gerekçe yazarak geçebilir; kayda geçer, veli bilgilendirilir.
 * - uyari : Hafif hassasiyet, eser miktar riski ya da içeriği henüz doğrulanmamış ürün.
 * - uygun : Bilinen bir risk yok.
 */
export function checkProduct(p: CheckProduct, allergies: Allergy[], blockedCategories: string[] = []): CheckResult {
  let flag: LineFlag = 'uygun';
  const reasons: string[] = [];
  for (const a of allergies) {
    const name = allergenLabel(a.allergen);
    if (p.allergens.includes(a.allergen)) {
      const f: LineFlag = a.severity === 'hayati' ? 'yasak' : a.severity === 'ciddi' ? 'engel' : 'uyari';
      flag = worse(flag, f);
      reasons.push(`${name} içerir (${a.severity === 'hayati' ? 'hayati alerji' : a.severity === 'ciddi' ? 'ciddi alerji' : 'hassasiyet'})`);
    } else if (p.traces.includes(a.allergen)) {
      const f: LineFlag = a.severity === 'hayati' ? 'yasak' : 'uyari';
      flag = worse(flag, f);
      reasons.push(`Eser miktarda ${name.toLocaleLowerCase('tr')} içerebilir`);
    }
  }
  if (p.category && blockedCategories.includes(p.category)) {
    flag = worse(flag, 'kisit');
    reasons.push(`Veli “${p.category}” kategorisini kapattı`);
  }
  if (!p.verified && allergies.length > 0) {
    flag = worse(flag, 'uyari');
    reasons.push('Ürün içeriği kantinci tarafından henüz doğrulanmadı');
  }
  return { flag, reasons };
}

export const FLAG_LABELS: Record<LineFlag, string> = {
  uygun: 'Uygun', uyari: 'Dikkat', engel: 'Alerji — gerekçe gerekir', kisit: 'Veli kısıtı', yasak: 'Hayati alerji — satılamaz',
};
