// "How Sangam works" — a short, role-specific walkthrough. Opens once on first sign-in and from the ? button.
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { Modal } from '../ui/Overlay';

const RM = [
  ['/today', 'Start on Today', 'Your book, what changed in the latest NJ report, and the five things to do first.'],
  ['/todo', 'Work your To-do', 'Sangam suggests calls from the NJ data (no SIP, SIP stopped, top-up due, ELSS not done, money redeemed). Log the call, then mark it Won or Lost.'],
  ['/reviews', 'Meet every client each quarter', 'Pick a client from “Still to meet”, record the meeting and tick which products they hold.'],
  ['/requests', 'Raise and answer tickets', 'Send paperwork to operations or ask any colleague for help. Tickets sent to you show a count in the menu.'],
  ['/growth', 'Watch your growth', 'Your whole book, sales, SIP starts and effort on one page — plus the leaderboard, targets and contests.'],
];
const HEAD = [
  ['/command', 'Start on the Command centre', 'Firm AUM, review coverage, service desk health and live activity. Click any bar to drill into that RM.'],
  ['/team', 'Compare the team', 'Every RM side by side, monthly targets and the full activity log.'],
  ['/reviews', 'Check quarterly reviews', 'Who has met which clients, and verify meetings with a call.'],
  ['/contests', 'Run contests', 'Launch a SIP, lumpsum or new-account contest; RMs see the leaderboard live.'],
  ['/data', 'Upload the NJ report weekly', 'One upload refreshes every book, finds changes and creates the next calls for each RM.'],
];
const OPS = [
  ['/today', 'Start on your queue', 'Requests assigned to you and anything close to its SLA.'],
  ['/requests', 'Work your tickets', 'Move each ticket along: Start work → Waiting → Resolve. The SLA clock pauses while waiting on the client.'],
  ['/data', 'Upload the NJ report', 'Weekly. Check that every line matches, then Commit.'],
];

export default function Guide({ onClose }) {
  const { user, isOps } = useAuth();
  const nav = useNavigate();
  const steps = isOps() ? OPS : ['admin', 'head', 'management'].includes(user.role) ? HEAD : RM;
  return (
    <Modal title="How Sangam works" onClose={onClose} footer={<button className="btn btn-gold" onClick={onClose}>Got it</button>}>
      <p className="lede">Sangam brings your clients, your team and operations into one place. Your week, in {steps.length} steps:</p>
      <ol className="steps">{steps.map(([href, t, s]) => (
        <li key={href} onClick={() => { onClose(); nav(href); }}><div><div className="t">{t}</div><div className="s">{s}</div></div><span className="go">→</span></li>))}</ol>
      <p className="small muted" style={{ marginTop: 12 }}>Tip: press Ctrl+K anywhere to jump to a page or a client.</p>
    </Modal>
  );
}
