// One questionnaire answer control per question kind (configured in Settings).
export default function QuestionInput({ q, value, onChange }) {
  const name = `q_${q.code}`;
  switch (q.kind) {
    case 'textarea': return <textarea value={value || ''} onChange={(e) => onChange(e.target.value)} maxLength={3000} />;
    case 'text': return <input type="text" value={value || ''} onChange={(e) => onChange(e.target.value)} maxLength={300} />;
    case 'amount': return <input type="number" min="0" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} placeholder="₹" />;
    case 'date': return <input type="date" value={value || ''} onChange={(e) => onChange(e.target.value)} />;
    case 'rating': return (
      <div className="rating">{[1, 2, 3, 4, 5].map((n) => (
        <label key={n}><input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} /><span>{n}</span></label>))}</div>);
    case 'yesno': return (
      <div className="yn">{[[true, 'Yes'], [false, 'No']].map(([v, t]) => (
        <label key={t}><input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} /><span>{t}</span></label>))}</div>);
    case 'select': return (
      <div className="chips">{q.options.map((o) => (
        <label key={o} className="chip"><input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} /><span>{o}</span></label>))}</div>);
    case 'multiselect': {
      const cur = value || [];
      const toggle = (o) => onChange(cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]);
      return <div className="chips">{q.options.map((o) => (
        <label key={o} className="chip"><input type="checkbox" checked={cur.includes(o)} onChange={() => toggle(o)} /><span>{o}</span></label>))}</div>;
    }
    default: return null;
  }
}
