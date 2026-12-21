// Write a message, attach a file, tag a colleague, or (ops) keep a note internal.
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { AtSign, Paperclip, SendHorizontal, X } from 'lucide-react';
import { api } from '../../../lib/api';
import PeoplePicker from '../../domain/PeoplePicker';
import { ACCEPT, size, tooBig } from './files';

const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export default function Composer({ ticketId, people, canInternal, onSent }) {
  const [body, setBody] = useState('');
  const [file, setFile] = useState(null);
  const [internal, setInternal] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [tagged, setTagged] = useState([]);
  const [busy, setBusy] = useState(false);
  const pick = useRef(null);
  const box = useRef(null);
  const grow = (el) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 180)}px`; };
  const choose = (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    if (tooBig(f)) return toast.error('Files can be up to 5 MB');
    setFile(f); box.current?.focus();
  };
  const send = async () => {
    if (busy || (!body.trim() && !file)) return;
    setBusy(true);
    try {
      if (file) {
        const fd = new FormData();
        fd.append('file', file); fd.append('body', body.trim()); fd.append('isInternal', String(internal));
        if (tagged.length) fd.append('mentionIds', JSON.stringify(tagged));
        await api.post(`/api/tickets/${ticketId}/comments`, fd);
      } else {
        await api.post(`/api/tickets/${ticketId}/comments`, { body: body.trim(), isInternal: internal, mentionIds: tagged.length ? tagged : undefined });
      }
      setBody(''); setFile(null); setTagged([]); setTagging(false);
      if (box.current) box.current.style.height = 'auto';
      onSent();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={`ch-comp${internal ? ' internal' : ''}`}>
      {file && (
        <div className="ch-pend"><Paperclip /><span>{file.name}</span><small>{size(file.size)}</small>
          <button type="button" aria-label="Remove the file" onClick={() => setFile(null)}><X /></button></div>)}
      {tagging && !internal && <div className="ch-tag"><PeoplePicker people={people} value={tagged} onChange={setTagged} blank="Tag a colleague…" /></div>}
      <div className="ch-row">
        <button type="button" className="ch-ico" aria-label="Attach a file" title="Attach a photo, PDF, Word or Excel file (up to 5 MB)" onClick={() => pick.current.click()}><Paperclip /></button>
        <input ref={pick} type="file" accept={ACCEPT} hidden onChange={choose} />
        <textarea ref={box} rows={1} value={body} maxLength={5000} aria-label="Message"
          placeholder={internal ? 'Note for operations only…' : 'Write a message…'}
          onChange={(e) => { setBody(e.target.value); grow(e.target); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !touch) { e.preventDefault(); send(); } }} />
        <button type="button" className="ch-send" disabled={busy || (!body.trim() && !file)} aria-label="Send" onClick={send}><SendHorizontal /></button>
      </div>
      <div className="ch-opts">
        {!internal && <button type="button" className={`ch-opt${tagging ? ' on' : ''}`} onClick={() => setTagging((x) => !x)}><AtSign />Tag someone{tagged.length ? ` (${tagged.length})` : ''}</button>}
        {canInternal && <label className="ch-opt"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Internal note (ops only)</label>}
        {!touch && <span className="ch-hint">Enter to send · Shift+Enter for a new line</span>}
      </div>
    </div>
  );
}
