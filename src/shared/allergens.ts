/**
 * Türk Gıda Kodeksi Gıda Etiketleme ve Tüketiciyi Bilgilendirme Yönetmeliği'ndeki
 * 14 alerjen grubu. Kimlikler kalıcıdır (veritabanında bu kodlar saklanır).
 */
export const ALLERGENS = [
  { id: 'gluten', label: 'Gluten', hint: 'Buğday, arpa, çavdar, yulaf' },
  { id: 'yer_fistigi', label: 'Yer fıstığı', hint: 'Fıstık ezmesi dahil' },
  { id: 'sert_kabuklu', label: 'Sert kabuklu meyveler', hint: 'Fındık, ceviz, badem, antep fıstığı' },
  { id: 'sut', label: 'Süt ve laktoz', hint: 'Peynir, yoğurt, ayran' },
  { id: 'yumurta', label: 'Yumurta', hint: '' },
  { id: 'susam', label: 'Susam', hint: 'Simit, tahin' },
  { id: 'soya', label: 'Soya', hint: '' },
  { id: 'balik', label: 'Balık', hint: '' },
  { id: 'kabuklu_deniz', label: 'Kabuklular', hint: 'Karides, yengeç' },
  { id: 'yumusakca', label: 'Yumuşakçalar', hint: 'Midye, kalamar' },
  { id: 'kereviz', label: 'Kereviz', hint: '' },
  { id: 'hardal', label: 'Hardal', hint: '' },
  { id: 'sulfit', label: 'Sülfit', hint: 'Kuru meyve, bazı içecekler' },
  { id: 'aci_bakla', label: 'Acı bakla (lupin)', hint: '' },
] as const;

export type AllergenId = (typeof ALLERGENS)[number]['id'];
export const ALLERGEN_IDS = ALLERGENS.map(a => a.id) as AllergenId[];
export const allergenLabel = (id: string) => ALLERGENS.find(a => a.id === id)?.label ?? id;

export const SEVERITIES = [
  { id: 'hayati', label: 'Hayati', hint: 'Anafilaksi riski — kesinlikle satılmaz' },
  { id: 'ciddi', label: 'Ciddi', hint: 'Satış engellenir; yalnızca gerekçeyle geçilebilir' },
  { id: 'hafif', label: 'Hafif / hassasiyet', hint: 'Kantinci uyarılır' },
] as const;
export type Severity = (typeof SEVERITIES)[number]['id'];
export const severityLabel = (s: string) => SEVERITIES.find(x => x.id === s)?.label ?? s;

export const DIETS = [
  { id: 'vejetaryen', label: 'Vejetaryen' },
  { id: 'glutensiz', label: 'Glutensiz (çölyak)' },
  { id: 'laktozsuz', label: 'Laktozsuz' },
  { id: 'sekersiz', label: 'Şeker kısıtlı (diyabet vb.)' },
] as const;
export type DietId = (typeof DIETS)[number]['id'];
export const dietLabel = (id: string) => DIETS.find(d => d.id === id)?.label ?? id;
