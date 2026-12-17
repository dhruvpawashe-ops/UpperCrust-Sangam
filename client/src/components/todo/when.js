// Due dates for the to-do, in India time. Tasks are due at 6 pm on the chosen day.
const IST = 5.5 * 3600e3;
const ymd = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
const addDays = (s, n) => ymd(new Date(Date.parse(`${s}T12:00:00+05:30`) + n * 86400e3));
export const today = () => ymd(new Date());
export const at6pm = (day) => new Date(`${day}T18:00:00+05:30`).toISOString();

// Today, tomorrow, and the end of the working week (Saturday if today is Friday or later).
export function choices() {
  const t = today();
  const dow = new Date(`${t}T12:00:00+05:30`).getUTCDay();
  const friday = addDays(t, dow <= 4 ? 5 - dow : dow === 5 ? 1 : 6);
  return [['today', 'Today', t], ['tomorrow', 'Tomorrow', addDays(t, 1)], ['week', dow <= 4 ? 'By Friday' : 'Next week', friday]];
}

export function bucket(t) {
  if (t.overdue) return 'overdue';
  const d = ymd(new Date(t.due_at)); const n = today();
  if (d === n) return 'today';
  if (d === addDays(n, 1)) return 'tomorrow';
  if (d <= addDays(n, 7)) return 'week';
  return 'later';
}
export const BUCKETS = [['overdue', 'Overdue'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'Next 7 days'], ['later', 'Later']];

const DAY = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
export const dayLabel = (iso) => {
  const d = ymd(new Date(iso)); const n = today();
  if (d === n) return 'today';
  if (d === addDays(n, 1)) return 'tomorrow';
  if (d === addDays(n, -1)) return 'yesterday';
  return DAY.format(new Date(iso));
};
export const dateOnly = (iso) => ymd(new Date(iso));
