// One tour step: a soft spotlight around the target and a card beside it (docked to the bottom on phones).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

const PAD = 8;
const visible = (el) => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && getComputedStyle(el).visibility !== 'hidden';
};
const find = (sels = []) => {
  for (const s of sels) { const el = [...document.querySelectorAll(s)].find(visible); if (el) return el; }
  return null;
};

export default function TourOverlay({ step, n, total, onNext, onBack, onClose }) {
  const [box, setBox] = useState(null);
  const [ready, setReady] = useState(false);
  const card = useRef(null);
  const [pos, setPos] = useState({});
  const last = n === total - 1;

  // Wait for the page (and the target) to appear, then measure it.
  useEffect(() => {
    setReady(false); setBox(null);
    let el = null; let tries = 0; let t;
    const look = () => {
      el = step.target ? find(step.target) : null;
      if (el || !step.target || tries > 25) {
        if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        setTimeout(() => { setBox(el ? el.getBoundingClientRect() : null); setReady(true); }, el ? 320 : 0);
        return;
      }
      tries += 1; t = setTimeout(look, 120);
    };
    t = setTimeout(look, step.path ? 250 : 30);
    const re = () => { if (el && visible(el)) setBox(el.getBoundingClientRect()); };
    window.addEventListener('resize', re); window.addEventListener('scroll', re, true);
    return () => { clearTimeout(t); window.removeEventListener('resize', re); window.removeEventListener('scroll', re, true); };
  }, [step]);

  // Place the card below the target, or above it if there is no room. Phones: docked to the bottom.
  useLayoutEffect(() => {
    if (!ready || !card.current) return;
    const W = window.innerWidth; const H = window.innerHeight;
    if (W < 640 || !box) { setPos({}); return; }
    const c = card.current.getBoundingClientRect();
    const below = box.bottom + PAD + 12;
    const top = below + c.height < H - 12 ? below : Math.max(12, box.top - PAD - 12 - c.height);
    const left = Math.min(Math.max(12, box.left + box.width / 2 - c.width / 2), W - c.width - 12);
    setPos({ top, left });
  }, [ready, box]);

  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') onNext();
      else if (e.key === 'ArrowLeft' && n > 0) onBack();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onNext, onBack, onClose, n]);

  const docked = !box || window.innerWidth < 640;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label={`Guided tour, step ${n + 1} of ${total}`}>
      {box ? <div className="tour-spot" style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }} />
        : <div className="tour-scrim" />}
      <div ref={card} className={`tour-card${docked ? (box ? ' dock' : ' centre') : ''}${ready ? ' on' : ''}`} style={docked ? undefined : pos} key={n}>
        <button className="tour-x" onClick={onClose} aria-label="Close the tour"><X size={16} /></button>
        <div className="tour-n">{n + 1} of {total}</div>
        <div className="tour-t">{step.title}</div>
        <p className="tour-b">{step.body}</p>
        <div className="tour-bar"><i style={{ width: `${((n + 1) / total) * 100}%` }} /></div>
        <div className="tour-acts">
          {n > 0 ? <button className="btn btn-ghost btn-sm" onClick={onBack}><ArrowLeft size={15} />Back</button> : <button className="btn btn-ghost btn-sm" onClick={onClose}>Skip tour</button>}
          <button className="btn btn-gold btn-sm" onClick={last ? onClose : onNext} autoFocus>{last ? 'Finish' : n === 0 ? 'Start' : 'Next'}{!last && <ArrowRight size={15} />}</button>
        </div>
      </div>
    </div>
  );
}
