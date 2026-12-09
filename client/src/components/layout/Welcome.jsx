// First sign-in: a short welcome offering the guided tour or the FAQs.
import { useNavigate } from 'react-router-dom';
import { Compass, LifeBuoy } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { useTour } from '../tour/TourProvider';
import { Modal } from '../ui/Overlay';

export default function Welcome({ onClose }) {
  const { user } = useAuth();
  const { start } = useTour();
  const nav = useNavigate();
  return (
    <Modal title={`Welcome to Sangam, ${user.fullName.split(' ')[0]}`} onClose={onClose}
      footer={<button className="btn btn-ghost" onClick={onClose}>Maybe later</button>}>
      <p className="lede">Two ways to get going. Both stay under Help (the ? at the bottom of the menu).</p>
      <div className="g2" style={{ marginTop: 12 }}>
        <button className="help-tour" style={{ padding: 16 }} onClick={() => { onClose(); start(); }}>
          <span className="ic" style={{ width: 42, height: 42 }}><Compass size={22} /></span>
          <span><span className="t" style={{ fontSize: 15 }}>Take the tour</span><div className="s">About two minutes</div></span>
        </button>
        <button className="help-tour" style={{ padding: 16, background: 'var(--sur)' }} onClick={() => { onClose(); nav('/help'); }}>
          <span className="ic" style={{ width: 42, height: 42 }}><LifeBuoy size={22} /></span>
          <span><span className="t" style={{ fontSize: 15 }}>Read the FAQs</span><div className="s">Quick answers</div></span>
        </button>
      </div>
    </Modal>
  );
}
