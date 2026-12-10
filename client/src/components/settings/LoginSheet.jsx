// Admin: issue fresh temporary passwords to many people at once and download them as one PDF sign-in sheet.
// Passwords are stored only as hashes, so existing ones can't be shown — this issues new ones. Everyone on the
// sheet must choose their own password at first sign-in, and the sheet is not kept anywhere.
import { useState } from 'react';
import toast from 'react-hot-toast';
import { FileDown } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { roleName } from '../../lib/formatters';
import { Modal } from '../ui/Overlay';

const CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const temp = () => {
  const r = crypto.getRandomValues(new Uint32Array(8));
  return `Ucw${[...r].map((n) => CHARS[n % CHARS.length]).join('')}${(r[0] % 90) + 10}`;
};
// A real PDF file, built in the browser (the library loads only when needed). Nothing is sent to the server.
async function downloadSheet(list) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const day = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(20, 33, 46);
  doc.text('Sangam · sign-in details', 40, 52);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(90, 107, 125);
  doc.text(`Open ${window.location.origin}  ·  issued ${day}  ·  everyone sets their own password at first sign-in.`, 40, 72);
  autoTable(doc, {
    startY: 90, margin: { left: 40, right: 40 },
    head: [['Name', 'Role', 'Username', 'Temporary password']],
    body: list.map((u) => [u.full_name, roleName(u.role), u.username, u.pw]),
    styles: { fontSize: 10, cellPadding: 7, textColor: [20, 33, 46], lineColor: [232, 238, 244], lineWidth: 0.5 },
    headStyles: { fillColor: [47, 123, 180], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 248, 252] },
    columnStyles: { 0: { fontStyle: 'bold' }, 3: { font: 'courier', fontSize: 11.5 } },
  });
  doc.setFontSize(9); doc.setTextColor(138, 153, 168);
  doc.text('Confidential. Give each person only their own line, then delete this file.', 40, doc.lastAutoTable.finalY + 24);
  doc.save(`Sangam sign-in sheet ${new Date().toISOString().slice(0, 10)}.pdf`);
}

export default function LoginSheet({ people, onClose, onDone }) {
  const { user: me } = useAuth();
  // Never your own login: resetting it would sign you out halfway through.
  const active = people.filter((u) => u.is_active && u.id !== me.id);
  const TEAMS = { all: ['All teams', () => true], rm: ['RMs', (u) => ['rm', 'senior_rm'].includes(u.role)],
    ops: ['Operations', (u) => u.role.startsWith('ops_')], lead: ['Leaders', (u) => ['admin', 'head', 'management', 'branch_manager'].includes(u.role)] };
  const [team, setTeam] = useState('all');
  const inTeam = active.filter(TEAMS[team][1]);
  const notYet = inTeam.filter((u) => u.must_change_password || u.auto_created || !u.last_login_at);
  const [who, setWho] = useState('new');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const list = who === 'new' ? notYet : inTeam;

  const issue = async () => {
    if (who === 'all' && !window.confirm(`Reset passwords for ${list.length} people? Anyone signed in will be signed out and must use the new temporary password.`)) return;
    setBusy(true);
    const out = []; let failed = 0;
    for (const u of list) {
      const pw = temp();
      try { await api.post(`/api/org/users/${u.id}/reset-password`, { tempPassword: pw }); out.push({ ...u, pw }); } catch { failed += 1; }
    }
    setBusy(false); setDone(out); onDone();
    if (failed) toast.error(`${failed} could not be reset — try them one by one`);
  };

  return (
    <Modal title="Sign-in sheet" onClose={onClose}
      footer={done
        ? <button className="btn btn-gold" onClick={() => downloadSheet(done).catch((e) => toast.error(e.message))}><FileDown />Download PDF</button>
        : <><button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-gold" disabled={busy || !list.length} onClick={issue}>{busy ? 'Issuing…' : `Issue ${list.length} password${list.length === 1 ? '' : 's'}`}</button></>}>
      {done ? (
        <p>New temporary passwords are set for <b>{done.length}</b> {done.length === 1 ? 'person' : 'people'}. Press <b>Download PDF</b> to save the sheet.
          The passwords are not stored anywhere, so download it before closing this window.</p>
      ) : (<>
        <p className="small muted" style={{ marginTop: 0 }}>Sangam keeps passwords scrambled, so it can’t show the ones people use today. This issues new temporary passwords and prints them on one sheet; each person sets their own at first sign-in.</p>
        <div className="tabs sub" style={{ margin: '12px 0 4px' }}>
          {Object.entries(TEAMS).map(([k, [l, f]]) => <button key={k} type="button" className={`tab${team === k ? ' active' : ''}`} onClick={() => setTeam(k)}>{l} ({active.filter(f).length})</button>)}
        </div>
        <label className="chk" style={{ display: 'flex', margin: '10px 0' }}><input type="radio" checked={who === 'new'} onChange={() => setWho('new')} />
          &nbsp;Only people who haven’t signed in yet ({notYet.length})</label>
        <label className="chk" style={{ display: 'flex' }}><input type="radio" checked={who === 'all'} onChange={() => setWho('all')} />
          &nbsp;Everyone in this team ({inTeam.length}) — signs them out and resets their passwords</label>
      </>)}
    </Modal>
  );
}
