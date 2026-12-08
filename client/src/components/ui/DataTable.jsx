// Saarthi-style table (.tbl / .tbl-hd / .tbl-inner) with client-side sorting.
// cols: [{ key, label, render(row), align: 'r', sort: true | fn(row), nowrap: true }]
import { useMemo, useState } from 'react';

export default function DataTable({ title, sub, actions, cols, rows, onRowClick, rowClass, empty = 'Nothing to show yet.',
  footer, initialSort, maxHeight, flush }) {
  const [sort, setSort] = useState(initialSort || null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = cols.find((c) => c.key === sort.key);
    if (!col) return rows;
    const get = typeof col.sort === 'function' ? col.sort : (r) => r[col.key];
    return [...rows].sort((a, b) => {
      const x = get(a); const y = get(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x > y ? 1 : -1) * (sort.dir === 'asc' ? 1 : -1);
    });
  }, [rows, sort, cols]);

  const toggle = (c) => {
    if (!c.sort) return;
    setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key: c.key, dir: 'desc' }));
  };

  // On phones each row becomes a card: the first labelled column is its title, unlabelled cells before it
  // (priority dots, badges) sit in the corner, and every other cell is a label · value line.
  const titleIdx = Math.max(0, cols.findIndex((c) => typeof c.label === 'string' && c.label));
  const cellClass = (c, k) => [c.align === 'r' ? 'num-cell' : '', k === titleIdx ? 'td-title' : '', k < titleIdx ? 'td-lead' : '',
    k > titleIdx && !c.label ? 'td-act' : '', c.nowrap ? 'nw' : ''].filter(Boolean).join(' ');

  return (
    <div className="tbl" style={flush ? { marginBottom: 0 } : undefined}>
      {(title || actions) && (
        <div className="tbl-hd">
          <div><span className="tbl-ht">{title}</span>{sub && <span className="small muted" style={{ marginLeft: 8 }}>{sub}</span>}</div>
          {actions && <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</div>}
        </div>
      )}
      {rows.length === 0 ? <div className="tbl-empty">{empty}</div> : (
        <div className="tbl-inner" style={maxHeight ? { maxHeight } : undefined}>
          <table>
            <thead><tr>{cols.map((c) => (
              <th key={c.key || c.label} onClick={() => toggle(c)}
                style={{ textAlign: c.align === 'r' ? 'right' : 'left', cursor: c.sort ? 'pointer' : 'default', width: c.width }}>
                {c.label}{c.sort && (sort?.key === c.key ? (sort.dir === 'desc' ? ' ↓' : ' ↑') : <span style={{ opacity: 0.35 }}> ⇅</span>)}
              </th>))}</tr></thead>
            <tbody>{sorted.map((r, i) => (
              <tr key={r.id || i} className={`${onRowClick ? 'tr-c' : ''} ${rowClass ? rowClass(r) : ''}`}
                onClick={onRowClick ? () => onRowClick(r) : undefined}>
                {cols.map((c, k) => (
                  <td key={c.key || c.label} data-label={typeof c.label === 'string' ? c.label : ''} className={cellClass(c, k)} style={{ textAlign: c.align === 'r' ? 'right' : 'left' }}>
                    <div className="td-v">{c.render ? c.render(r) : r[c.key]}</div>
                  </td>))}
              </tr>))}</tbody>
          </table>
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
