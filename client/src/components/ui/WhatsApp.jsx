// Opens a WhatsApp draft the RM can edit before sending.
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Modal } from './Overlay';
import { waLink } from '../../lib/messages';

export default function WhatsApp({ mobile, text, small = true, label = 'WhatsApp' }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState(text);
  return (<>
    <button className={`btn btn-wa ${small ? 'btn-xs' : 'btn-sm'}`} onClick={(e) => { e.stopPropagation(); setMsg(text); setOpen(true); }}><MessageCircle />{label}</button>
    {open && (
      <Modal title="WhatsApp message" onClose={() => setOpen(false)}
        footer={<><button className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
          <a className="btn btn-wa" href={waLink(mobile, msg)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}><MessageCircle />Open in WhatsApp</a></>}>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={Math.min(16, Math.max(6, (msg || '').split('\n').length + 3))} style={{ width: '100%' }} />
        <div className="small muted" style={{ marginTop: 6 }}>{mobile ? `To ${mobile}` : 'No mobile saved — you’ll pick the contact in WhatsApp.'} Edit freely before sending.</div>
      </Modal>
    )}
  </>);
}
