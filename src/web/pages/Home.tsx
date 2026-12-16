import { Boxes, Calculator, HeartHandshake, ShieldCheck, Smartphone, UsersRound, ScrollText, EyeOff, Mail, HandHeart } from 'lucide-react';
import type { Session } from '../../shared/types.ts';
import { homeFor } from '../App.tsx';
import { Link } from '../router.tsx';
import { Brand, DemoPill } from '../ui.tsx';

export function Home({ session }: { session: Session | null }) {
  return <>
    <header className="top">
      <Link to="/"><Brand /></Link>
      <nav>
        <DemoPill>Yerel demo</DemoPill>
        {session ? <Link className="btn primary sm" to={homeFor(session)}>Panelime git</Link> : <Link className="btn soft sm" to="/giris">Giriş yap</Link>}
      </nav>
    </header>
    <main className="page">
      <section className="hero">
        <div>
          <h1>Kantinde güvenli alışveriş, velide içi rahat.</h1>
          <p className="lead">Kantinci öğrenci numarasını girer, alerji riski olan ürün kasada anında durdurulur. Veli gün içinde ne alındığını görür.</p>
          <div className="row" style={{ marginTop: 16 }}>
            <Link className="btn primary lg" to="/giris?rol=veli">Veli girişi</Link>
            <Link className="btn ghost lg" to="/giris?rol=personel">Personel</Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden>
          {[['🥪', 14, 12], ['🍎', 62, 8], ['🥛', 72, 52], ['🥯', 8, 58], ['🍌', 38, 70], ['💧', 40, 30]].map(([e, x, y]) =>
            <span key={e as string} className="float" style={{ left: `${x}%`, top: `${y}%` }}>{e}</span>)}
        </div>
      </section>

      <section className="doors" aria-label="Giriş seçenekleri">
        <Link to="/giris?rol=veli" className="door">
          <span className="ic bg-blue"><UsersRound /></span><h2>Veli</h2>
          <p>Dönem başı formu, alerjiler, harçlık yükleme ve günlük harcama.</p>
        </Link>
        <Link to="/giris?rol=ogrenci" className="door">
          <span className="ic bg-mint"><Smartphone /></span><h2>Öğrenci</h2>
          <p>Bakiyeni yalnızca kendi cihazından, PIN'inle gör.</p>
        </Link>
        <Link to="/giris?rol=personel" className="door">
          <span className="ic bg-lilac"><Calculator /></span><h2>Personel</h2>
          <p>Kantin kasası, stok, öğrenciler ve işlem kaydı.</p>
        </Link>
        <Link to="/giris?rol=bagisci" className="door">
          <span className="ic bg-peach"><HandHeart /></span><h2>Bağışçı</h2>
          <p>Belirli öğrenci gruplarına, kimliklerini görmeden kantin desteği ver.</p>
        </Link>
      </section>

      <h2>Neler var?</h2>
      <div className="features">
        <div className="feature"><ShieldCheck color="#c21d3a" /><b>Kasada alerji kontrolü</b><span className="muted small">Hayati alerjide satış hiç yapılmaz. Ciddi alerjide kantinci gerekçe yazmadan satamaz.</span></div>
        <div className="feature"><EyeOff color="#2f6db5" /><b>Gizli bakiye</b><span className="muted small">Kasa ekranında bakiye görünmez; akran baskısının önüne geçer.</span></div>
        <div className="feature"><ScrollText color="#4b3b99" /><b>Her şey kayıtlı</b><span className="muted small">Satış, iade, fiyat değişikliği, bakiye görüntüleme. Kayıtlar değiştirilemez.</span></div>
        <div className="feature"><Mail color="#17694a" /><b>Gün sonu raporu</b><span className="muted small">Veli seçer: gün sonu özeti, düşük bakiye, alerji uyarısı; e-posta, SMS ya da arama.</span></div>
        <div className="feature"><HeartHandshake color="#8a4a12" /><b>Kriterle destek programı</b><span className="muted small">Uzun süredir harçlık alamayan, az alışveriş yapabilen, kız/erkek, engelli ya da yaş grubuna burs. Kimlik açık edilmez.</span></div>
        <div className="feature"><Boxes color="#6b5300" /><b>Stok ve nakit</b><span className="muted small">Her satış stoktan düşer, tükenen ürün satılmaz. Harçlığı olmayan öğrenci nakit öder, alerji kontrolü yine yapılır.</span></div>
      </div>
    </main>
    <footer className="foot">Demo · gerçek ödeme alınmaz · tüm öğrenci ve ürün verileri örnektir</footer>
  </>;
}
