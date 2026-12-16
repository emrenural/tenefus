import { CHANNEL_LABELS, NOTIFY_EVENTS, type Notification } from '../../../shared/types.ts';
import { get } from '../../api.ts';
import { Empty, ErrorBox, Loading, dateTime, useLoad } from '../../ui.tsx';

type Row = Notification & { parent: string; email: string };
const eventLabel = (id: string) => NOTIFY_EVENTS.find(e => e.id === id)?.label ?? id;

/** Sistem yöneticisi: velilere hangi kanaldan ne gideceği. Demoda e-posta/SMS/arama gerçekten gönderilmez. */
export function Outbox() {
  const list = useLoad(() => get<Row[]>('/outbox'), []);
  return <>
    <div className="notice small"><b>Demo:</b> Bildirimler gerçekten gönderilmez. Gerçek kurulumda e-posta (SMTP/ESP), SMS ve otomatik arama sağlayıcısına buradan aktarılır. Veliler aynı bildirimleri uygulama içinde görür.</div>
    <ErrorBox error={list.error} onRetry={list.refresh} />
    {!list.data ? <Loading /> : !list.data.length ? <Empty>Giden bildirim yok.</Empty> :
      <div className="table-wrap"><table>
        <thead><tr><th>Zaman</th><th>Alıcı</th><th>Olay</th><th>Kanal</th><th>İçerik</th></tr></thead>
        <tbody>{list.data.map(n => <tr key={n.id}>
          <td className="tnum small">{dateTime(n.at)}</td>
          <td><b>{n.parent}</b><div className="small muted">{n.email} · {n.studentName}</div></td>
          <td><span className={`badge ${n.event.startsWith('alerji') ? 'allergy' : n.event === 'burs' ? 'ok' : ''}`}>{eventLabel(n.event)}</span></td>
          <td className="small">{n.channels.map(c => CHANNEL_LABELS[c]).join(', ')}</td>
          <td><b className="small">{n.title}</b><div className="small muted">{n.body}</div></td>
        </tr>)}</tbody>
      </table></div>}
  </>;
}
