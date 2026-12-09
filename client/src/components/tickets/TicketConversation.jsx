// Messages on a ticket. Tag colleagues to pull them in: they're notified and keep getting updates.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { AtSign } from 'lucide-react';
import { api } from '../../lib/api';
import { fdt } from '../../lib/formatters';
import PeoplePicker from '../domain/PeoplePicker';

export default function TicketConversation({ t, comments, people, canInternal, onPosted }) {
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [tagging, setTagging] = useState(false);
  const [tagged, setTagged] = useState([]);
  const post = async () => {
    if (!body.trim()) return;
    try {
      await api.post(`/api/tickets/${t.id}/comments`, { body: body.trim(), isInternal: internal, mentionIds: tagged.length ? tagged : undefined });
      setBody(''); setTagged([]); setTagging(false); onPosted();
    } catch (e) { toast.error(e.message); }
  };
  return (
    <div className="panel">
      <div className="panel-t">Conversation</div>
      <div style={{ marginTop: 8 }}>{comments.length === 0 && <div className="small muted">No messages yet.</div>}
        {comments.map((c) => (
          <div key={c.id} className={`comment${c.is_internal ? ' internal' : ''}`}>
            <div className="small muted">{c.author} · {fdt(c.created_at)}{c.is_internal ? ' · ops only' : ''}</div>
            <div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div>
          </div>))}</div>
      <textarea placeholder="Write a message…" value={body} onChange={(e) => setBody(e.target.value)} />
      {tagging && !internal && <div style={{ marginTop: 6 }}><PeoplePicker people={people} value={tagged} onChange={setTagged} blank="Tag a colleague…" /></div>}
      <div className="btn-row" style={{ marginTop: 6 }}>
        {!internal && <button className={`btn btn-xs ${tagging ? 'btn-gold' : 'btn-ghost'}`} onClick={() => setTagging((x) => !x)}><AtSign />Tag someone{tagged.length ? ` (${tagged.length})` : ''}</button>}
        {canInternal && <label className="chk"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal (ops only)</label>}
        <span className="grow" />
        <button className="btn btn-gold btn-sm" onClick={post}>Send</button>
      </div>
    </div>
  );
}
