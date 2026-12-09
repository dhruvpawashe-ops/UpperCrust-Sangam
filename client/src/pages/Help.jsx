// Help: start the guided tour, or search the FAQs. Answers are filtered to the person's role.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Compass, Search } from 'lucide-react';
import AppShell from '../components/layout/AppShell';
import { Empty } from '../components/ui/bits';
import { useTour } from '../components/tour/TourProvider';
import { useAuth } from '../lib/auth';
import { FAQ, audienceOf, seesFaq } from '../lib/faq';

function Hit({ text, q }) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

export default function Help() {
  const nav = useNavigate();
  const { user, can } = useAuth();
  const { start } = useTour();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const aud = audienceOf(user, can);
  const mine = useMemo(() => FAQ.filter((s) => seesFaq(aud, s.who)), [aud]);
  const words = q.trim().toLowerCase();
  const shown = mine.filter((s) => !cat || s.cat === cat)
    .map((s) => ({ ...s, items: s.items.filter(([qq, a]) => !words || `${qq} ${a}`.toLowerCase().includes(words)) }))
    .filter((s) => s.items.length);

  return (
    <AppShell title="Help and FAQs" subtitle="Answers to the common questions — and a tour of every feature">
      <div className="help-hero">
        <button className="help-tour" onClick={start}>
          <span className="ic"><Compass size={26} /></span>
          <span><span className="t">Take the guided tour</span><div className="s">About two minutes, across the real screens. Take it again any time.</div></span>
        </button>
        <div className="help-search">
          <div className="in"><Search /><input data-tour="faq-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search, e.g. bounce, password, move client" /></div>
          <div className="small muted">{mine.reduce((a, s) => a + s.items.length, 0)} answers for your role</div>
        </div>
      </div>
      <div className="help-cats">
        <span className={`tag click${!cat ? ' want' : ''}`} onClick={() => setCat('')}>All</span>
        {mine.map((s) => <span key={s.cat} className={`tag click${cat === s.cat ? ' want' : ''}`} onClick={() => setCat(cat === s.cat ? '' : s.cat)}>{s.cat}</span>)}
      </div>
      {!shown.length ? <Empty icon={Search} title="No answer matches that">Try another word, or ask your admin — then we’ll add it here.</Empty>
        : shown.map((s) => (
          <section className="faq-sec" key={s.cat}>
            <h3>{s.cat}</h3>
            {s.items.map(([qq, a, link]) => (
              <details className="faq" key={qq} open={!!words}>
                <summary><span><Hit text={qq} q={words} /></span><ChevronDown size={17} /></summary>
                <div className="a"><Hit text={a} q={words} />
                  {link && <div><button className="link" onClick={() => nav(link[1])}>{link[0]} →</button></div>}</div>
              </details>))}
          </section>))}
    </AppShell>
  );
}
