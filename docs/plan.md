# Yol haritası

Kararlar (16 Aralık 2026): pastel mavi tema, isim sonra belirlenecek, yerel demo (anahtarlar simüle), birden çok okul, öğrenci bakiyesi yalnızca kendi cihazında ya da kantinciye sorarak görülür (akran zorbalığını önlemek için). TÜBİTAK programı henüz belli değil.

## ✅ Faz 0 — İskelet
- TypeScript, React 19, Vite, Hono, node:sqlite; pastel mavi tasarım sistemi (kırmızı yalnızca alerji için)
- Çok okullu veri modeli, demo verisi (2 okul, 32 öğrenci, 24 ürün, 7 günlük geçmiş)

## ✅ Faz 1 — MVP
- Kasa: numara → fotoğraf/avatar + alerji şeridi → ürün seçimi → anında alerji kontrolü → satış; gizli bakiye; iade
- Veli: kayıt, davet koduyla çocuk bağlama (farklı okullar), dönem başı formu (14 alerjen + önem, beslenme, acil kişi, fotoğraf, PIN, KVKK onayları), harçlık yükleme (demo), günlük ve geçmiş alışveriş
- Öğrenci: kendi cihazından PIN ile bulanık bakiye ekranı
- Personel: rol bazlı panel (sistem yöneticisi / okul yönetimi / kantinci), ürün yönetimi ve içerik doğrulama, öğrenciler ve davet kodları, personel, okullar
- Değiştirilemez işlem kaydı; çift satışa karşı tekrar koruması

## ✅ Faz 1.5 — Geri bildirim (16 Aralık 2026)
- Okul yönetimi kantincinin cirosunu ve satış/stok kayıtlarını görmez; öğrenci bakiyelerini, alabildiklerini ve kısıtlarını görür
- Stok: ürün başına adet, satışta düşüm (eşzamanlı satışa karşı koşullu), mal girişi / sayım / fire, iadede stoğa dönüş, azalan stok uyarısı
- Nakit ödeme: bakiyeden düşmez, alışveriş kaydı tutulur; kimin aldığını yalnızca sistem yöneticisi, veli ve öğrenci görür
- Davet kodu kaldırıldı: okul + numara + çocuğun adı; e-posta eşleşmezse okul onayı
- Veli formu: günlük limit, kapalı kategoriler, bildirim tercihleri (olay × e-posta/SMS/arama, düşük bakiye eşiği)
- Bağışçı rolü ve kriterli destek programı; 3'ten az eşleşmede sayı gizli; okul onayıyla dağıtım
- Gün sonu görevi ve sistem yöneticisi giden kutusu (demo); 16 sunucu testi

## Faz 2 — Yapay zekâ, e-posta, finans
- Barkod → Open Food Facts; paket etiketi fotoğrafı → Claude ile içerik/alerjen taslağı (kantinci onaylamadan kesinleşmez)
- Gerçek e-posta/SMS/arama sağlayıcısı bağlantısı (bildirim altyapısı hazır), zamanlanmış gün sonu görevi
- Gün sonu özeti (Z raporu benzeri), aylık satış/fiyat değişikliği raporu, muhasebeci için CSV/PDF

## Faz 3 — Dayanışma ve kurallar
- Askıda tost bağış havuzu; destek programı onayına rehber öğretmen rolü; gerçek bağış tahsilatı
- MEB okul kantini genelgesine uygunluk işareti, haftalık beslenme özeti
- Rehber öğretmen için gizli "destek gerekebilir" listesi

## Faz 4 — Saha
- Son kullanma tarihi takibi, tedarikçi siparişi, çevrimdışı kasa, QR/NFC kart, e-Okul listesinden CSV aktarma, ön sipariş, acil durum butonu
