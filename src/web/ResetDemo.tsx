import { useState } from 'react';
import { resetDemo } from './api.ts';
import { Undo2 } from './icons.tsx';
import { Modal } from './ui.tsx';

/** Tek HTML sürümünde: tarayıcıda saklanan demo verisini silip örnek verileri baştan kurar. */
export function ResetDemo({ compact }: { compact?: boolean }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  return <>
    <div className={compact ? '' : 'card flat'} style={{ marginTop: compact ? 10 : 16 }}>
      {!compact && <p className="small muted" style={{ marginTop: 0 }}>Bu sürümde veriler yalnızca bu tarayıcıda saklanır. Denemeleri silip örnek verilere dönebilirsiniz.</p>}
      <button className="btn ghost block" onClick={() => setAsk(true)}><Undo2 size={16} /> Demo verisini sıfırla</button>
    </div>
    {ask && <Modal title="Demo verisi sıfırlansın mı?" onClose={() => setAsk(false)}>
      <p>Bu tarayıcıda yaptığınız satışlar, burslar, eklenen öğrenci ve ürünler silinir; örnek veriler baştan kurulur. Açık oturumlar kapanır.</p>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn ghost" onClick={() => setAsk(false)}>Vazgeç</button>
        <button className="btn danger" disabled={busy} onClick={() => { setBusy(true); void resetDemo(); }}>{busy ? 'Sıfırlanıyor…' : 'Sıfırla'}</button>
      </div>
    </Modal>}
  </>;
}
