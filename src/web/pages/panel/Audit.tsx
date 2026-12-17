import { useState } from 'react';
import { Ban, Banknote, Boxes, Eye, HandHeart, KeyRound, Package, ReceiptText, ShieldExclamationPoint, Undo2, UserCog, UserPlus, Wallet, ClipboardList, Info, BellRing, type IconComponent as LucideIcon } from '../../icons.tsx';
import { tl, type AuditEntry } from '../../../shared/types.ts';
import { get } from '../../api.ts';
import { Empty, ErrorBox, Loading, dateTime, useLoad } from '../../ui.tsx';
import type { Ctx } from '../Panel.tsx';

const META: Record<string, [string, LucideIcon, string]> = {
  'satis.tamam': ['Satış', ReceiptText, 'bg-blue'],
  'satis.nakit': ['Nakit satış', Banknote, 'bg-butter'],
  'satis.iade': ['İade', Undo2, 'bg-peach'],
  'kisit.engellendi': ['Veli kısıtı nedeniyle satış durduruldu', Ban, 'bg-peach'],
  'kisit.limit': ['Günlük limit aşıldı', Ban, 'bg-peach'],
  'stok.giris': ['Mal girişi', Boxes, 'bg-mint'],
  'stok.fire': ['Fire', Boxes, 'bg-rose'],
  'stok.sayim': ['Stok sayımı', Boxes, 'bg-blue'],
  'destek.olustur': ['Destek programı oluşturuldu', HandHeart, 'bg-peach'],
  'destek.dagit': ['Destek dağıtıldı', HandHeart, 'bg-mint'],
  'destek.red': ['Destek programı reddedildi', HandHeart, 'bg-rose'],
  'veli.istek': ['Veli bağlantı isteği', UserPlus, 'bg-butter'],
  'veli.istek_onay': ['Veli isteği onaylandı', UserPlus, 'bg-mint'],
  'veli.istek_red': ['Veli isteği reddedildi', UserPlus, 'bg-rose'],
  'ogrenci.ekle': ['Öğrenci eklendi', UserPlus, 'bg-blue'],
  'ogrenci.guncelle': ['Öğrenci kaydı güncellendi', UserCog, 'bg-blue'],
  'gun_sonu.calistir': ['Gün sonu bildirimleri hazırlandı', BellRing, 'bg-lilac'],
  'alerji.engellendi': ['Alerji nedeniyle satış durduruldu', ShieldExclamationPoint, 'bg-rose'],
  'alerji.gerekceli_satis': ['Gerekçeli alerji satışı', ShieldExclamationPoint, 'bg-rose'],
  'bakiye.goruntule': ['Kasada bakiye görüntülendi', Eye, 'bg-lilac'],
  'burs.ac': ['Öğrenci burslu yapıldı', Wallet, 'bg-mint'],
  'burs.yukle': ['Burs yüklendi', Wallet, 'bg-mint'],
  'burs.kapat': ['Burs sonlandırıldı', Wallet, 'bg-lilac'],
  'urun.ekle': ['Ürün eklendi', Package, 'bg-butter'],
  'urun.guncelle': ['Ürün güncellendi', Package, 'bg-butter'],
  'urun.fiyat_degisti': ['Fiyat değişti', Package, 'bg-peach'],
  'veli.form_kaydet': ['Veli formu güncellendi', ClipboardList, 'bg-blue'],
  'veli.cocuk_bagla': ['Veli öğrenciye bağlandı', UserCog, 'bg-blue'],
  'oturum.giris': ['Giriş yapıldı', KeyRound, 'bg-blue'],
  'ogrenci.giris': ['Öğrenci kendi cihazından girdi', KeyRound, 'bg-mint'],
};
const GROUPS: Record<string, (a: string) => boolean> = {
  'Tümü': () => true, 'Alerji ve kısıt': a => a.startsWith('alerji.') || a.startsWith('kisit.'), 'Satış ve iade': a => a.startsWith('satis.'), 'Ürün ve stok': a => a.startsWith('urun.') || a.startsWith('stok.'),
  'Destek': a => a.startsWith('destek.'),
  'Bakiye': a => a.startsWith('bakiye.') || a.startsWith('burs.'), 'Veli': a => a.startsWith('veli.'), 'Oturum': a => a.endsWith('.giris'),
};
const fmt = (k: string, v: unknown): string => {
  if (['tutar', 'fiyat', 'toplam'].includes(k) && typeof v === 'number') return tl(v);
  if (k === 'fiyat' && v && typeof v === 'object') { const o = v as { once: number; sonra: number }; return `${tl(o.once)} → ${tl(o.sonra)}`; }
  if (Array.isArray(v)) return v.join(', ') || '—';
  if (v && typeof v === 'object') return JSON.stringify(v);
  return String(v);
};

/** Değiştirilemez işlem kaydı. Kayıtlar veritabanında yalnızca eklenebilir (güncelleme/silme engelli). */
export function Audit({ ctx }: { ctx: Ctx }) {
  const list = useLoad(() => get<AuditEntry[]>(`/audit?${ctx.q}`), [ctx.schoolId]);
  const [g, setG] = useState('Tümü');
  const rows = (list.data || []).filter(a => GROUPS[g](a.action));
  return <>
    {ctx.session.role === 'okul' && <p className="small muted" style={{ margin: 0 }}>Satış ve stok kayıtları kantincinin ticari bilgisidir; okul yönetimine gösterilmez.</p>}
    <div className="tabs">{Object.keys(GROUPS).filter(k => ctx.session.role !== 'okul' || k !== 'Satış ve iade').map(k => <button key={k} className={`chip ${g === k ? 'on' : ''}`} onClick={() => setG(k)}>{k}</button>)}</div>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !rows.length ? <Empty>Kayıt yok.</Empty> :
      <div className="card"><ul className="audit-list">{rows.map(a => {
        const [label, Icon, bg] = META[a.action] || [a.action, Info, 'bg-blue'];
        return <li key={a.id}>
          <span className={`ic ${bg}`}><Icon size={18} /></span>
          <div><b>{label}</b> <span className="small muted">· {a.actorName}</span>
            <div className="audit-detail">{Object.entries(a.detail).map(([k, v]) => `${k}: ${fmt(k, v)}`).join(' · ')}</div></div>
          <span className="small muted tnum" style={{ whiteSpace: 'nowrap' }}>{dateTime(a.at)}</span>
        </li>;
      })}</ul></div>}
  </>;
}
