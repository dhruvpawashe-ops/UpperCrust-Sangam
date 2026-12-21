// A file inside a chat message: photos show as a picture, everything else as a tile. Tap to download.
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { blobUrl, download } from '../../../lib/api';
import { size } from './files';

export default function FileBubble({ ticketId, m }) {
  const path = `/api/tickets/${ticketId}/files/${m.file_id}`;
  const image = /^image\/(png|jpe?g|webp)$/.test(m.file_mime || '');
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!image) return undefined;
    let url; let live = true;
    blobUrl(path).then((u) => { url = u; if (live) setSrc(u); else URL.revokeObjectURL(u); }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [path, image]);
  const get = () => download(path, null, m.file_name).catch((e) => toast.error(e.message));
  if (image && src) return <button type="button" className="ch-img" onClick={get} title={`Download ${m.file_name}`}><img src={src} alt={m.file_name} /></button>;
  const Icon = /sheet|excel|csv/.test(m.file_mime || '') ? FileSpreadsheet : FileText;
  return (
    <button type="button" className="ch-file" onClick={get} title="Download">
      <Icon /><span className="ch-file-n">{m.file_name}</span><span className="ch-file-s">{size(m.file_size)}</span>
    </button>
  );
}
