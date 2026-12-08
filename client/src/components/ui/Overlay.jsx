// Modal (centred) and Drawer (slides from the right). Both close on Escape and backdrop click.
import { useEffect } from 'react';

function useEscape(onClose) {
  useEffect(() => {
    const f = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, [onClose]);
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEscape(onClose);
  return (
    <div className="ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`mdl${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mdl-hd"><span>{title}</span><button className="mdl-x" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="mdl-bd">{children}</div>
        {footer && <div className="mdl-ft">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ title, sub, onClose, children, actions }) {
  useEscape(onClose);
  return (
    <div className="ov drawer-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-hd">
          <div style={{ minWidth: 0, flex: 1 }}><div className="drawer-t">{title}</div>{sub && <div className="drawer-sub">{sub}</div>}</div>
          {actions}
          <button className="mdl-x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="drawer-bd">{children}</div>
      </aside>
    </div>
  );
}
