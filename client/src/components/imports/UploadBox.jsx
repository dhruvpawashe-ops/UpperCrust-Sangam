// Drop box for one NJ report.
import { useRef } from 'react';
import { UploadCloud } from 'lucide-react';

export default function UploadBox({ report, busy, onFile }) {
  const input = useRef(null);
  const pick = (f) => { if (f) onFile(f); if (input.current) input.current.value = ''; };
  return (
    <div className="panel upl-box" onClick={() => !busy && input.current?.click()} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) pick(e.dataTransfer.files[0]); }}>
      <div className="empty-ico" style={{ margin: '0 auto' }}><UploadCloud /></div>
      <div style={{ fontWeight: 600, marginTop: 4 }}>{busy ? 'Reading the report…' : `Drop the ${report.label} here, or click to choose`}</div>
      <div className="small muted">File name looks like {report.file}. Nothing changes until you check it and press Commit.</div>
      <input ref={input} type="file" accept=".xls,.xlsx" hidden onChange={(e) => pick(e.target.files[0])} />
    </div>
  );
}
