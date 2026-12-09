// Files on a ticket: forms, cheques, statements, screenshots. Up to 10, 5 MB each.
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileText, Paperclip, Trash2 } from 'lucide-react';
import { api, download } from '../../lib/api';
import { fdt } from '../../lib/formatters';

const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv';

export default function TicketFiles({ t, files, userId, isManager, onChange }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const add = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 5 * 1048576) return toast.error('Files can be up to 5 MB');
    const fd = new FormData(); fd.append('file', f);
    setBusy(true);
    try { await api.post(`/api/tickets/${t.id}/files`, fd); toast.success('File added'); onChange(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const remove = async (a) => {
    try { await api.del(`/api/tickets/${t.id}/files/${a.id}`); onChange(); } catch (err) { toast.error(err.message); }
  };
  return (
    <div className="panel">
      <div className="panel-t" style={{ display: 'flex', alignItems: 'center' }}>Files
        {files.length < 10 && <button className="btn btn-xs btn-ghost" style={{ marginLeft: 'auto' }} disabled={busy} onClick={() => input.current.click()}><Paperclip />{busy ? 'Uploading…' : 'Attach'}</button>}
        <input ref={input} type="file" accept={ACCEPT} hidden onChange={add} />
      </div>
      {files.length === 0 ? <div className="small muted" style={{ marginTop: 8 }}>No files yet. Attach forms, cheques or screenshots — up to 5 MB each.</div> : (
        <ul className="files">{files.map((a) => (
          <li key={a.id}>
            <FileText />
            <button className="link grow" onClick={() => download(`/api/tickets/${t.id}/files/${a.id}`, null, a.file_name).catch((e) => toast.error(e.message))}>{a.file_name}</button>
            <span className="small muted">{size(a.size_bytes)} · {a.uploader} · {fdt(a.created_at)}</span>
            {(a.uploaded_by === userId || isManager) && <button className="btn btn-xs btn-ghost" aria-label={`Remove ${a.file_name}`} onClick={() => remove(a)}><Trash2 /></button>}
          </li>))}</ul>)}
    </div>
  );
}
