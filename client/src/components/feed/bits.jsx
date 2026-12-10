// Small shared pieces of the team feed.
const TONES = ['#2f7bb4', '#b97a1f', '#1d9e75', '#7f5ab0', '#c0504d', '#3a8a8a'];

export const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const tone = (n) => TONES[[...String(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];

export function Avatar({ name, size = 36 }) {
  return <span className="fd-av" style={{ width: size, height: size, fontSize: size * 0.38, background: tone(name) }} title={name}>{initials(name)}</span>;
}

export function Faces({ people, max = 5 }) {
  if (!people.length) return null;
  return (
    <span className="fd-faces" title={people.map((p) => p.name).join(', ')}>
      {people.slice(0, max).map((p) => <Avatar key={p.id} name={p.name} size={24} />)}
      {people.length > max && <span className="fd-more">+{people.length - max}</span>}
    </span>
  );
}

export const when = (d) => new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const dayBox = (d) => {
  const t = new Date(d);
  return { day: t.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric' }), mon: t.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short' }),
    time: t.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) };
};
export const isToday = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) === new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
