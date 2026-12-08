// "What needs attention": up to three plain-language cards, each opening the list behind it.
import { Sparkles } from 'lucide-react';

export default function Insights({ title = 'What needs attention', items }) {
  const shown = items.filter(Boolean).slice(0, 3);
  if (!shown.length) return null;
  return (<>
    <div className="eyebrow"><Sparkles />{title}</div>
    <div className="insights">{shown.map((i) => (
      <div key={i.title} className="insight" onClick={i.onClick} role="button" tabIndex={0}>
        <span className={`chip-ico ${i.tone || ''}`}><i.icon /></span>
        <div><div className="t">{i.title}</div><div className="s">{i.sub}</div></div>
      </div>))}</div>
  </>);
}
