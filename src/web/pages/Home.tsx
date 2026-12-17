import type { ReactNode } from 'react';
import { APP_NAME, type Session } from '../../shared/types.ts';
import { homeFor } from '../App.tsx';
import { Link } from '../router.tsx';
import { canResetDemo } from '../api.ts';
import { ResetDemo } from '../ResetDemo.tsx';
import kasaImg from '../assets/landing/kasa.webp';
import { Brand, DemoPill } from '../ui.tsx';
import {
  ArrowRight, Banknote, Bell, ClipboardList, Database, EyeOff, HandHeart, Lock, ScrollText, ShieldCheck, ShieldExclamationPoint, ShieldUser, Smartphone, Tablet,
} from '../icons.tsx';

/** Ürün tanıtım sayfası. Görseller uygulamanın gerçek ekranlarıdır (src/web/assets/landing). Veli, okul ve bağışçı ekranlarının eski görüntüleri harçlık yüklemeyi gösterdiği için kaldırıldı.. */
export function Home({ session }: { session: Session | null }) {
  return <div className="lp">
    <header className="lp-nav">
      <div className="lp-wrap lp-nav-in">
        <Link to="/"><Brand /></Link>
        <nav aria-label="Sayfa bölümleri">
          <Jump to="nasil">Nasıl çalışır</Jump>
          <Jump to="kimler">Kimler için</Jump>
          <Jump to="gizlilik">Gizlilik</Jump>
          <Jump to="proje">Proje</Jump>
        </nav>
        {session ? <Link className="btn primary sm" to={homeFor(session)}>Panelime git</Link> : <Link className="btn primary sm" to="/giris">Demoyu aç</Link>}
      </div>
    </header>

    <main>
      <section className="lp-hero lp-wrap">
        <div className="lp-hero-copy">
          <p className="lp-eyebrow">Okul kantini için güvenli satış ve veli bilgilendirme</p>
          <h1>Alerji riski olan ürün kasada durur.</h1>
          <p className="lp-lead">Öğrenci okul numarasını söyler; kantincinin tabletinde fotoğrafı ve alerjileri belirir. Riskli ürün satılamaz, veli ne alındığını seçtiği kanaldan öğrenir. Öğrenciler nakit öder; yalnızca burslu öğrencilerin kantinde harcanabilen bir bakiyesi olur ve o da kasada kimseye görünmez.</p>
          <div className="row" style={{ marginTop: 22 }}>
            <Link className="btn primary lg" to="/giris">Demoyu dene <ArrowRight size={20} /></Link>
            <Jump className="btn ghost lg" to="nasil">Nasıl çalışır</Jump>
          </div>
          <p className="lp-note"><DemoPill>Yerel demo</DemoPill> Kurulum gerekmez, veriler bu tarayıcıda saklanır. Gerçek ödeme alınmaz; e-posta, SMS ve arama simüle edilir. Tüm öğrenci ve ürün verileri örnektir.</p>
        </div>
        <div className="lp-hero-shot">
          <figure className="frame tablet"><img src={kasaImg} alt="Kantin kasası: öğrenci kartında hayati yer fıstığı alerjisi uyarısı; riskli ürünler kilitli" width={1280} height={860} /></figure>
        </div>
      </section>

      <section className="lp-wrap lp-problems" aria-label="Çözülen sorunlar">
        {[
          ['Kantinci yüzlerce öğrencinin alerjisini ezberleyemez.', 'Teneffüs her satışta öğrencinin veli formundaki alerjileriyle ürün içeriğini karşılaştırır.'],
          ['Veli çocuğunun gün içinde ne yediğini bilmez.', 'Alınan her ürün velinin ekranına düşer; gün sonu özeti e-posta ya da SMS ile gelir.'],
          ['Burs alan öğrenci kuyrukta fark edilir.', 'Burs bakiyesi kasada gizlidir. Öğrenci yalnızca kendi telefonunda görür ya da kantinciye sessizce sorar.'],
        ].map(([q, a], i) => <div key={i} className="lp-problem"><span className="lp-num">0{i + 1}</span><h3>{q}</h3><p>{a}</p></div>)}
      </section>

      <section id="nasil" className="lp-section lp-wrap">
        <SectionHead kicker="Nasıl çalışır" title="Dört adım, her satışta aynı kontrol" />
        <ol className="lp-steps">
          <Step n={1} icon={<ClipboardList size={22} />} title="Veli formu doldurur">14 alerjen grubu ve önem derecesi, beslenme tercihi, kapatılan kategoriler, günlük harcama limiti, acil durum kişisi ve bildirim tercihleri.</Step>
          <Step n={2} icon={<Tablet size={22} />} title="Öğrenci numarasını söyler">Kantincinin ekranında fotoğrafı, sınıfı ve alerjileri görünür. Fotoğraf yalnızca göz kontrolü içindir; yüz tanıma yapılmaz.</Step>
          <Step n={3} icon={<ShieldCheck size={22} />} title="Kasa her ürünü denetler">Hayati alerjide ürün kilitlenir. Ciddi alerjide kantinci gerekçe yazmadan satamaz. Eser miktar ve doğrulanmamış içerikte uyarı çıkar.</Step>
          <Step n={4} icon={<Bell size={22} />} title="Veli bilgilenir">Seçtiği durumlarda e-posta, SMS ya da telefonla: gün sonu özeti, alerji girişimi, burs yüklenmesi ve azalan burs bakiyesi.</Step>
        </ol>

        <div className="lp-rules">
          <div>
            <h3>Alerji kuralı tek yerde yazılı, iki kez çalışır</h3>
            <p className="muted">Aynı kural kasada anında gösterim için, sunucuda ise kesin karar için çalışır. Tabletteki bir hata satışı geçirtemez.</p>
          </div>
          <table>
            <thead><tr><th>Durum</th><th>Kasada</th></tr></thead>
            <tbody>
              <tr><td>Hayati alerjen ya da hayati alerjide eser miktar</td><td><span className="badge allergy hayati"><ShieldExclamationPoint size={14} /> Satılamaz</span></td></tr>
              <tr><td>Ciddi alerjen</td><td><span className="badge allergy">Gerekçe gerekir</span></td></tr>
              <tr><td>Velinin kapattığı kategori</td><td><span className="badge muted">Veli kısıtı</span></td></tr>
              <tr><td>Hafif hassasiyet, eser miktar, doğrulanmamış içerik</td><td><span className="badge warn">Uyarı ve onay</span></td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="kimler" className="lp-section lp-wrap">
        <SectionHead kicker="Kimler için" title="Herkes yalnızca işine yarayanı görür" />
        <Feature kicker="Veli" title="Çocuğunun kantinde ne aldığını anında görür">
          <li>Farklı okullardaki çocuklarını tek hesapta toplar</li>
          <li>İstemediği kategoriyi kapatır; çocuğu burslu ise burs bakiyesine günlük limit koyar</li>
          <li>Hangi durumda hangi kanaldan haber alacağını kendisi seçer</li>
        </Feature>
        <Feature kicker="Okul yönetimi" title="Öğrencinin neleri alabileceğini görür, kantincinin cirosunu görmez" flip>
          <li>Öğrenciyi burslu yapar, burs yükler ya da bursu sonlandırır</li>
          <li>Burs bakiyeleri ve kısıtlar açık; alışveriş içeriği kapalı</li>
          <li>Veli bağlantı isteklerini ve destek programlarını onaylar</li>
        </Feature>
        <Feature kicker="Bağışçı" title="Belirli bir öğrenci grubuna, kimlik görmeden destek verir">
          <li>Kriterler: henüz bursu olmayan, az harcama yapabilen, kız/erkek, engelli, yaş aralığı</li>
          <li>Kaç öğrenciye ulaşacağını görür; 3'ten az eşleşmede sayı da gizlenir</li>
          <li>Okul onaylayınca öğrenciler burslu olur, destek burs bakiyesine eklenir</li>
        </Feature>
        <div className="lp-roles">
          <Role icon={<Tablet size={22} />} title="Kantinci">Kasa, ürün içeriği doğrulama, stok (mal girişi, sayım, fire) ve nakit satış. Burslu öğrencinin bakiyesi yalnızca öğrenci sorunca, kayda geçerek açılır.</Role>
          <Role icon={<Smartphone size={22} />} title="Öğrenci">Kendi telefonunda PIN ile aldıklarını görür. Burslu ise bakiyesi bulanık durur; 15 saniye sonra ya da uygulama arka plana geçince kendiliğinden gizlenir.</Role>
          <Role icon={<Database size={22} />} title="Sistem yöneticisi">Birden çok okul, personel, değiştirilemez işlem kaydı ve velilere giden bildirimlerin tamamı.</Role>
        </div>
      </section>

      <section id="gizlilik" className="lp-section lp-dark">
        <div className="lp-wrap">
          <SectionHead kicker="Gizlilik" title="Çocuk verisi, gereken kişiye, gereken kadar" dark />
          <div className="lp-privacy">
            <Principle icon={<EyeOff size={22} />} title="Burs bakiyesi kasada görünmez">Akran baskısının önüne geçmek için. Bakiye yetmezse kasadaki mesajda bile tutar yazmaz.</Principle>
            <Principle icon={<ShieldUser size={22} />} title="Rol bazlı görünürlük">Kurallar arayüzde değil sunucuda uygulanır. Okul yönetimi ciroyu, kantinci sağlık ayrıntısını göremez.</Principle>
            <Principle icon={<Banknote size={22} />} title="Nakit alışveriş de gizli">Her alışveriş kayda geçer. Kimin ne aldığını yalnızca veli, öğrenci ve sistem yöneticisi görür.</Principle>
            <Principle icon={<HandHeart size={22} />} title="Destek alan damgalanmaz">Bağışçı isim görmez; küçük gruplarda sayı da gizlenir. Kasada kimin burslu olduğu sorulmadıkça belli olmaz.</Principle>
            <Principle icon={<Lock size={22} />} title="KVKK'ya göre ayrı rıza">Alerji sağlık verisidir; ayrı açık rıza ister. Fotoğraf için ayrı izin alınır, yüz tanıma yapılmaz.</Principle>
            <Principle icon={<ScrollText size={22} />} title="Değiştirilemez kayıt">Satış, iade, fiyat değişikliği, burs ve bakiye görüntüleme. Kayıtlar veritabanında güncellenemez ve silinemez.</Principle>
          </div>
        </div>
      </section>

      <section id="proje" className="lp-section lp-wrap lp-project">
        <div>
          <SectionHead kicker="Proje" title={`${APP_NAME} çalışan bir prototip`} />
          <p>TÜBİTAK proje çalışması kapsamında hazırlandı. Uçtan uca çalışır: iki okul, 32 öğrenci ve 24 ürünlük örnek veriyle kasa, veli, öğrenci, okul yönetimi ve bağışçı ekranları denenebilir. Kurulum gerekmez: tek HTML dosyasıdır, tarayıcıda açılır. Kuralları 20 otomatik test doğrular.</p>
          <h3>Sıradaki adımlar</h3>
          <ul className="lp-list">
            <li>Barkod ve paket etiketi fotoğrafından yapay zekâ ile içerik taslağı (kantinci onaylamadan kesinleşmez)</li>
            <li>Gerçek e-posta, SMS ve arama sağlayıcısı; zamanlanmış gün sonu raporu</li>
            <li>Vergi takibi için aylık satış raporu, e-Okul listesinden toplu öğrenci aktarımı</li>
            <li>Rehber öğretmen onayı, son kullanma tarihi takibi, çevrimdışı kasa</li>
          </ul>
        </div>
        <div className="lp-demo card">
          <h3>Demoyu deneyin</h3>
          <p className="small muted">Şifre <code>demo1234</code> · öğrenci PIN <code>1234</code></p>
          <dl>
            <dt>Kantinci</dt><dd><code>kantin.cinar</code> · Kasa'da <b>1001</b> (hayati alerji, burslu) ve <b>1014</b> (nakit)</dd>
            <dt>Veli</dt><dd><code>ayse@ornek.com</code> · iki okulda iki çocuk</dd>
            <dt>Okul yönetimi</dt><dd><code>okul.cinar</code> · Öğrenciler'de burs verme</dd>
            <dt>Bağışçı</dt><dd><code>bagis@ornek.com</code> · kriterle program</dd>
            <dt>Öğrenci</dt><dd>Okul kodu <code>CINAR</code> · numara <b>1001</b></dd>
          </dl>
          <Link className="btn primary block" to="/giris">Demoyu aç <ArrowRight size={18} /></Link>
          {canResetDemo() && <ResetDemo compact />}
        </div>
      </section>
    </main>

    <footer className="lp-foot">
      <div className="lp-wrap lp-foot-in">
        <Brand small />
        <p className="small muted">Simgeler: Hugeicons (MIT) · Avatarlar: DiceBear “Notionists”, Zoish (CC0) · Yazı tipleri: Bricolage Grotesque, DM Sans (OFL)</p>
      </div>
    </footer>
  </div>;
}

/** Sayfa içi bölüme kaydırır. Adresin # kısmı sayfa yönlendirmesine ayrıldığı için bağlantı yerine kaydırma. */
function Jump({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return <a href={`#${to}`} className={className} onClick={e => { e.preventDefault(); document.getElementById(to)?.scrollIntoView({ behavior: 'smooth' }); }}>{children}</a>;
}
function SectionHead({ kicker, title, dark }: { kicker: string; title: string; dark?: boolean }) {
  return <div className={`lp-head ${dark ? 'dark' : ''}`}><p className="lp-eyebrow">{kicker}</p><h2>{title}</h2></div>;
}
function Step({ n, icon, title, children }: { n: number; icon: ReactNode; title: string; children: ReactNode }) {
  return <li className="lp-step"><span className="lp-step-top"><span className="lp-num">0{n}</span><span className="lp-ic">{icon}</span></span><h3>{title}</h3><p>{children}</p></li>;
}
function Feature({ img, alt = '', kicker, title, children, flip, phone }: { img?: string; alt?: string; kicker: string; title: string; children: ReactNode; flip?: boolean; phone?: boolean }) {
  return <div className={`lp-feature ${flip ? 'flip' : ''} ${img ? '' : 'text'}`}>
    <div className="lp-feature-copy"><p className="lp-eyebrow">{kicker}</p><h3>{title}</h3><ul className="lp-list">{children}</ul></div>
    {img && <figure className={`frame ${phone ? 'phone solo' : 'shot'}`}><img src={img} alt={alt} /></figure>}
  </div>;
}
function Role({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <div className="lp-role"><span className="lp-ic">{icon}</span><h3>{title}</h3><p>{children}</p></div>;
}
function Principle({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <div className="lp-principle"><span className="lp-ic">{icon}</span><div><h3>{title}</h3><p>{children}</p></div></div>;
}
