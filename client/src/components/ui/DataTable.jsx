// Table used across Sangam (.tbl / .tbl-hd / .tbl-inner): sorting, a quick search, "show more" for long lists,
// and an Excel button.
// cols: [{ key, label, render(row), align: 'r', sort: true | fn(row), nowrap: true, exportValue(row), noExport, primary }]
// Excel takes every labelled column (raw row[key] unless exportValue is given) plus any extra exportCols.
//
// On phones each row is a compact card: the title (first labelled column), its headline figure on the right
// (the column marked primary, else the first right-aligned one), two more figures on one line underneath,
// and the rest behind a tap on the arrow — so a long list stays short to scroll.
import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Download, Search } from 'lucide-react';
import { exportExcel } from '../../lib/api';

const plain = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return /^-?\d+(\.\d+)?$/.test(v) && v.length < 16 && !/^0\d/.test(v) ? Number(v) : v;
  if (Array.isArray(v)) return v.join(', ');
  return null;
};
const SUMMARY = 2;      // figures shown under the title on phones
const PAGE = 60;        // rows shown before "Show more"
const SEARCH_FROM = 12; // a quick search appears on lists longer than this

// Text of a row for the quick search: every plain value it carries.
const haystack = (r) => Object.values(r).filter((v) => typeof v === 'string' || typeof v === 'number').join(' ').toLowerCase();

export default function DataTable({ title, sub, actions, cols, rows, onRowClick, rowClass, empty = 'Nothing to show yet.',
  footer, initialSort, maxHeight, flush, exportName, exportCols = [], noExport, noSearch }) {
  const [sort, setSort] = useState(initialSort || null);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState(() => new Set());

  const found = useMemo(() => {
    const w = q.trim().toLowerCase();
    return w ? rows.filter((r) => haystack(r).includes(w)) : rows;
  }, [rows, q]);
  const sorted = useMemo(() => {
    if (!sort) return found;
    const col = cols.find((c) => c.key === sort.key);
    if (!col) return found;
    const get = typeof col.sort === 'function' ? col.sort : (r) => r[col.key];
    const val = (r) => { const v = get(r); return typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v; };
    return [...found].sort((a, b) => {
      const x = val(a); const y = val(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x > y ? 1 : -1) * (sort.dir === 'asc' ? 1 : -1);
    });
  }, [found, sort, cols]);
  const shown = sorted.slice(0, limit);

  const toggle = (c) => {
    if (!c.sort) return;
    setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key: c.key, dir: 'desc' }));
  };
  const flip = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  // Which cell plays which part in the phone card.
  const labelled = (c) => typeof c.label === 'string' && c.label;
  const titleIdx = Math.max(0, cols.findIndex(labelled));
  const primIdx = (() => {
    const p = cols.findIndex((c, k) => k > titleIdx && c.primary);
    return p >= 0 ? p : cols.findIndex((c, k) => k > titleIdx && labelled(c) && c.align === 'r');
  })();
  const sumIdx = cols.map((c, k) => k).filter((k) => k > titleIdx && k !== primIdx && labelled(cols[k])).slice(0, SUMMARY);
  const hasMore = cols.some((c, k) => k > titleIdx && k !== primIdx && labelled(c) && !sumIdx.includes(k));
  const cellClass = (c, k) => [c.align === 'r' ? 'num-cell' : '', k === titleIdx ? 'td-title' : '', k < titleIdx ? 'td-lead' : '',
    k === primIdx ? 'td-prim' : '', sumIdx.includes(k) ? 'td-sum' : '',
    k > titleIdx && k !== primIdx && !sumIdx.includes(k) ? (labelled(c) ? 'td-more' : 'td-act') : '',
    c.nowrap ? 'nw' : ''].filter(Boolean).join(' ');

  const name = exportName || (typeof title === 'string' ? title : null);
  const canExport = !noExport && name && rows.length > 0;
  const [saving, setSaving] = useState(false);
  const toExcel = async () => {
    const use = cols.filter((c) => labelled(c) && !c.noExport);
    const columns = [...use.map((c) => c.label), ...exportCols.map((c) => c.label)];
    const data = sorted.map((r) => [...use.map((c) => plain(c.exportValue ? c.exportValue(r) : r[c.key])), ...exportCols.map((c) => plain(c.value(r)))]);
    setSaving(true);
    try { await exportExcel(name, columns, data); } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  };
  // Lists paged by the server (they pass a Pager as footer) have their own search; the count would only be one page.
  const searchable = !noSearch && !footer && rows.length > SEARCH_FROM;
  const SortIcon = ({ c }) => {
    if (!c.sort) return null;
    if (sort?.key !== c.key) return <ArrowUpDown className="th-s" />;
    return sort.dir === 'desc' ? <ArrowDown className="th-s on" /> : <ArrowUp className="th-s on" />;
  };

  return (
    <div className="tbl" style={flush ? { marginBottom: 0 } : undefined}>
      {(title || actions || canExport || searchable) && (
        <div className="tbl-hd">
          <div className="tbl-hl"><span className="tbl-ht">{title}</span>
            {sub ? <span className="small muted">{sub}</span> : rows.length > 0 && !footer && <span className="tbl-n">{q ? `${found.length} of ${rows.length}` : rows.length}</span>}</div>
          <div className="tbl-tools">
            {searchable && <label className="tbl-q"><Search /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search this list" aria-label="Search this list" /></label>}
            {actions}
            {canExport && <button className="btn btn-ghost btn-xs" onClick={toExcel} disabled={saving} title="Download this table as an Excel file"><Download />{saving ? 'Preparing…' : 'Excel'}</button>}
          </div>
        </div>
      )}
      {rows.length === 0 ? <div className="tbl-empty">{empty}</div> : found.length === 0 ? <div className="tbl-empty">Nothing matches “{q}”.</div> : (
        <div className="tbl-inner" style={maxHeight ? { maxHeight } : undefined}>
          <table>
            <thead><tr>{cols.map((c) => (
              <th key={c.key || c.label} onClick={() => toggle(c)} className={c.sort ? 'th-sort' : ''} aria-sort={sort?.key === c.key ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}
                style={{ textAlign: c.align === 'r' ? 'right' : 'left', width: c.width }}>
                <span className="th-in">{c.label}<SortIcon c={c} /></span>
              </th>))}
              {onRowClick && <th className="th-go" aria-label="Open" />}
            </tr></thead>
            <tbody>{shown.map((r, i) => {
              const id = r.id || i;
              const isOpen = open.has(id);
              return (
                <tr key={id} className={[onRowClick ? 'tr-c' : '', isOpen ? 'tr-open' : '', rowClass ? rowClass(r) : ''].filter(Boolean).join(' ')}
                  onClick={onRowClick ? () => onRowClick(r) : undefined}>
                  {cols.map((c, k) => (
                    <td key={c.key || c.label} data-label={labelled(c) ? c.label : ''} className={cellClass(c, k)} style={{ textAlign: c.align === 'r' ? 'right' : 'left' }}>
                      <div className="td-v">{c.render ? c.render(r) : r[c.key]}</div>
                    </td>))}
                  {hasMore && <td className="td-exp"><button type="button" className="exp-btn" aria-expanded={isOpen} aria-label={isOpen ? 'Show less' : 'Show more'}
                    onClick={(e) => { e.stopPropagation(); flip(id); }}><ChevronDown /></button></td>}
                  {onRowClick && <td className="td-go" aria-hidden="true"><ChevronRight /></td>}
                </tr>);
            })}</tbody>
          </table>
          {sorted.length > limit && (
            <button type="button" className="tbl-more" onClick={() => setLimit((l) => l + PAGE)}>
              Show {Math.min(PAGE, sorted.length - limit)} more <span className="muted">· {sorted.length - limit} left</span></button>)}
        </div>
      )}
      {footer}
    </div>
  );
}

export function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pager">
      <span>{total.toLocaleString('en-IN')} total · page {page} of {pages}</span>
      <button className="btn btn-ghost btn-xs" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Prev</button>
      <button className="btn btn-ghost btn-xs" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button>
    </div>
  );
}
