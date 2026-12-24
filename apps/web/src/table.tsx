import type { ReactNode } from 'react';

export type Column<T> = { head: string; cell: (row: T) => ReactNode; end?: boolean; main?: boolean };
/** A real table on wide screens. Below 720px each row becomes a labelled card. */
export const Table = <T,>({ rows, columns, keyOf, caption, empty, onOpen, selected }: { rows: T[]; columns: Column<T>[]; keyOf: (row: T) => string; caption: string; empty: ReactNode; onOpen?: (row: T) => void; selected?: string }) =>
  rows.length ? (
    <div className="tbl-wrap"><table className="tbl"><caption className="sr">{caption}</caption>
      <thead><tr>{columns.map((c) => <th key={c.head} scope="col" className={c.end ? 'end' : ''}>{c.head}</th>)}</tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={keyOf(r)} className={`${onOpen ? 'open' : ''}${selected === keyOf(r) ? ' on' : ''}`} onClick={onOpen ? () => onOpen(r) : undefined}>
          {columns.map((c, i) => <td key={c.head} data-label={c.head} className={`${c.end ? 'end' : ''}${i === 0 ? ' main' : ''}`}>{i === 0 && onOpen ? <button type="button" className="row-open" onClick={(e) => { e.stopPropagation(); onOpen(r); }}>{c.cell(r)}</button> : c.cell(r)}</td>)}
        </tr>
      ))}</tbody></table></div>
  ) : <>{empty}</>;
