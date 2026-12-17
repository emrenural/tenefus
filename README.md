# Teneffüs — Güvenli okul kantini (çalışma adı)

Velilerin alerji ve kısıt bilgisini girdiği, kantincinin tabletten öğrenci numarasıyla satış yaptığı, alerji riskli ürünün kasada anında durdurulduğu ve velinin gün içindeki alışverişi gördüğü okul kantini sistemi. Stok takibi, velinin seçtiği kanaldan bildirim ve bağışçıların kriterle destek programı da var.

**Ödeme modeli:** Öğrenciler kantinde nakit öder. Veliler para yükleyemez. Kantinde harcanabilir bakiyesi yalnızca **burslu** öğrencilerin vardır: okul yönetimi öğrenciyi burslu yapıp burs yükler (Öğrenciler → öğrenci kartı → Burs), ya da bağışçının onaylanan destek programı eşleşen öğrencileri burslu yapar. **Yerel demo:** ödemeler, yapay zekâ, e-posta/SMS/arama simüle edilir.

> İsim kesinleşince `src/shared/types.ts` içindeki `APP_NAME` ve `index.html` başlığını değiştirmek yeterli.

## Kurulumsuz açma (tek HTML dosyası)

Depodaki `Teneffus.html` dosyasını indirip çift tıklamanız yeterli; Node.js ya da başka bir kurulum gerekmez, internet de gerekmez. Sunucu kodunun aynısı tarayıcının içinde çalışır (SQLite yerine sql.js); veriler o tarayıcıda saklanır. Giriş sayfasındaki **Demo verisini sıfırla** ile örnek verilere dönülür.

Dosyayı yeniden üretmek için: `pnpm build:html` (kök dizindeki `Teneffus.html` güncellenir)

## Sunucuyla açma

1. [Node.js](https://nodejs.org) LTS kurun (22.19 ya da daha yeni).
2. Klasördeki başlatıcıya çift tıklayın:
   - **macOS:** `Teneffus-Mac.command` (ilk açılışta macOS uyarı verirse: sağ tık → **Aç**)
   - **Windows:** `Teneffus-Windows.bat` (SmartScreen uyarısında: **Ek bilgi** → **Yine de çalıştır**)
3. İlk açılışta paketler bir kez kurulur (internet gerekir). Sonra tarayıcı kendiliğinden `http://127.0.0.1:8790` adresini açar. Kapatmak için açılan terminal penceresini kapatın.

Başlatıcı `scripts/baslat.mjs` dosyasını çalıştırır: paketler eksikse kurar, arayüz değiştiyse yeniden derler, sunucuyu açar. Zaten çalışıyorsa yalnızca tarayıcıyı açar.

## Geliştirme

```bash
pnpm install
pnpm dev          # arayüz http://127.0.0.1:5180  ·  API http://127.0.0.1:8790
pnpm test         # sunucu kuralları testleri
pnpm typecheck
pnpm reset        # demo verisini sil (sonraki açılışta yeniden oluşur)
pnpm icons        # scripts/icons.mjs: kullanılan Hugeicons simgelerini src/web/icons.gen.ts dosyasına çıkarır
```

Node 22.19+ gerekir (yerleşik `node:sqlite`).

## Demo hesapları

Şifre: `demo1234` · Öğrenci PIN: `1234`

| Rol | Kullanıcı | Okul |
|---|---|---|
| Sistem yöneticisi | `admin` | tüm okullar |
| Okul yönetimi | `okul.cinar`, `okul.lale` | Çınar Ortaokulu, Lale Anadolu Lisesi |
| Kantinci | `kantin.cinar`, `kantin.lale` | |
| Veli | `ayse@ornek.com` (Elif ve Can Yılmaz, iki farklı okulda), `mehmet@ornek.com` (Nehir ve Kerem Demir) | |
| Bağışçı | `bagis@ornek.com` (Umut Dayanışma Derneği) | |
| Öğrenci | okul kodu `CINAR` + no `1001` (yer fıstığı: hayati) | |

Denemek için:
- **Kasa** (`kantin.cinar`): `1001` Elif — hayati yer fıstığı, "Paketli" kategorisi veli tarafından kapalı, günlük limit ₺100 · `1003` Nehir — ciddi gluten · `1014` Mert — formu yok, burslu değil → **Nakit** ile öder. `1001` Elif ve `1011` Asel burslu → **Burs bakiyesinden** ödeyebilir.
- **Stok**: Kefir tükenmiş, Simit azalmış; mal girişi / sayım / fire.
- **Çocuk ekle** (`mehmet@ornek.com`): Çınar Ortaokulu · `1005` · Defne → okul kaydındaki e-posta eşleştiği için hemen bağlanır. Eşleşmeyen istek okul yönetiminin onayına düşer (`okul.cinar` → Öğrenciler).
- **Burs** (`okul.cinar`): Öğrenciler → bir öğrenci → Burs kutusundan burslu yap ve tutar yükle ya da bursu sonlandır.
- **Destek** (`bagis@ornek.com`): kriterle program oluştur → `okul.cinar` ya da `admin` → Destek / burs → onayla.
- **Bildirimler**: `admin` → Genel bakış → Gün sonunu çalıştır → Bildirimler (giden kutusu).

## Alerji kuralları (`src/shared/allergy.ts`)

| Durum | Kasada |
|---|---|
| Hayati alerjen ya da hayati alerjide eser miktar | **Satılamaz.** Ürün kilitli, deneme kayda geçer |
| Ciddi alerjen | Engellenir; kantinci gerekçe yazarsa geçer, kayda ve veliye gider |
| Hafif hassasiyet, eser miktar, içeriği doğrulanmamış ürün | Uyarı; kantinci öğrenciyle konuştuğunu onaylar |

| Velinin kapattığı kategori | **Satılamaz** (veli kısıtı); deneme kayda geçer, veliye isteğe bağlı bildirim |

Kural hem kasada (anında gösterim) hem sunucuda (kesin karar) aynı fonksiyonla çalışır. Günlük limit yalnızca burs bakiyesinden harcamayı sınırlar.

## Kim neyi görür?

| | Sistem yön. | Okul yönetimi | Kantinci | Veli | Öğrenci | Bağışçı |
|---|---|---|---|---|---|---|
| Ciro, satış listesi, stok | ✓ | — | ✓ | — | — | — |
| Burs bakiyeleri | ✓ | ✓ | yalnızca öğrenci sorunca | kendi çocuğu | kendisi | — |
| Öğrencinin alabildikleri / kısıtları | ✓ | ✓ | kasada | kendi çocuğu | — | — |
| Nakit alışverişte kimin aldığı | ✓ | — | — (tutar ve ürün görünür) | kendi çocuğu | kendisi | — |
| Destek alan öğrenciler | ✓ | kendi okulu | — | kendi çocuğu | — | yalnızca sayı (3'ten azsa o da gizli) |

## Gizlilik kararları

- **Burs bakiyesi kasada görünmez.** Kantinci yalnızca öğrenci sorarsa birkaç saniyeliğine açar; her açılış kayda geçer. Bakiye yetmezse hata mesajında tutar yazmaz.
- Burslu öğrenci bakiyesini yalnızca kendi cihazında, velinin belirlediği PIN ile görür. Ekran varsayılan olarak bulanıktır, 15 sn sonra ya da uygulama arka plana geçince kendiliğinden gizlenir.
- Alerji sağlık verisidir (KVKK özel nitelikli veri): kaydetmek için ayrı açık rıza gerekir. Fotoğraf için ayrı izin alınır, yüz tanıma yapılmaz.
- İşlem kaydı veritabanında yalnızca eklenebilir; güncelleme ve silme tetikleyiciyle engellidir.
- Okullar birbirinin verisini göremez. Veli çocuğunu okul + numara + çocuğun adıyla ekler; e-postası okul kaydındakiyle eşleşmezse okul yönetimi onaylamadan bağlanmaz.
- Destek programları kriterle çalışır (cinsiyet, engel durumu, yaş, henüz bursu olmayanlar, düşük kantin harcaması, düşük burs bakiyesi). Dağıtım okul onayıyla yapılır; öğrenciler burslu olur, tutar burs bakiyesine eklenir.
- Bildirim kanalları (e-posta / SMS / arama) ve hangi durumda bildirim gideceği velinin formunda seçilir. Arama yalnızca alerji olaylarında sunulur.

## Yapı

```
src/shared/   alerjen listesi, alerji kuralı, türler (sunucu + arayüz ortak)
src/server/   Hono API, SQLite şeması, demo verisi, testler
src/web/      React arayüz: karşılama, giriş, veli, öğrenci, bağışçı, panel (kasa, ürünler, stok, satışlar, öğrenciler, destek, personel, işlem kaydı, bildirimler, okullar)
```

Yol haritası: [docs/plan.md](docs/plan.md)

## Görsel kaynaklar

- **Simgeler:** [Hugeicons](https://hugeicons.com) ücretsiz seti (MIT), `@iconify-json/hugeicons` paketinden. Yalnızca kullanılan simgeler `pnpm icons` ile koda gömülür; çalışırken dış sunucuya istek gitmez. Yeni simge için `scripts/icons.mjs` içindeki `UI` ya da `FOOD` listesine ekleyip komutu çalıştırın.
- **Avatarlar:** fotoğrafı olmayan öğrenciler için [DiceBear](https://www.dicebear.com) “Notionists” (Zoish, CC0 1.0), tarayıcıda üretilir.
- **Yazı tipleri:** Bricolage Grotesque ve DM Sans (SIL OFL), `@fontsource-variable` paketlerinden yerel olarak.
- **Tanıtım sayfası görseli** (`src/web/assets/landing/kasa.webp`) uygulamanın demo verisiyle alınmış gerçek ekran görüntüsüdür.
