import { useEffect, useState, useId, useRef } from 'react';
import type { ProjectAnalysis } from '@lmv/migration-core';
import { relatedChanges } from '../related-changes';
import { operationLabel } from '../migration-reading';
import { summarizeChanges } from '../change-summary';
import type { StructureQuery, SourceNavigation } from '../operation-sources';
import { statusLabel } from '../status-labels';
import { readableName } from '../timeline';

const finalState = { available: '最終結構中仍存在', 'object-absent': '最終結構中已不存在', 'snapshot-unknown': '最終結構未知' };
const verbs = (kind: string) => kind.endsWith('Added') ? '新增' : kind.endsWith('Removed') ? '移除' : '變更';
const categories = { table: '表', column: '欄位', index: '索引', foreignKey: '外鍵' };

type Operation = ProjectAnalysis['migrations'][number]['analysis']['operations'][number];
type Hit = { operation: Operation; operationIndex: number };
const renames = <T extends Hit>(hits: T[]) => hits.filter(hit => hit.operation.kind === 'renameColumn' || hit.operation.kind === 'renameTable');
function renameText(operation: Operation): string {
  if (operation.kind === 'renameColumn') return `欄位改名：${operation.table}.${operation.from} → ${operation.to}`;
  if (operation.kind === 'renameTable') return `表改名：${operation.table} → ${operation.to}`;
  return '';
}
/** The name on the other side of a rename, so the history can follow it on request. */
function otherName(operation: Operation, query: StructureQuery): { label: string; name: string; query: StructureQuery } | null {
  if (operation.kind === 'renameColumn') {
    const name = query.column === operation.to ? operation.from : operation.to;
    return { label: query.column === operation.to ? '舊名稱' : '新名稱', name, query: { table: operation.table, column: name } };
  }
  if (operation.kind === 'renameTable') {
    const name = query.table === operation.to ? operation.table : operation.to;
    return { label: query.table === operation.to ? '舊表名' : '新表名', name, query: { table: name, ...(query.column === undefined ? {} : { column: query.column }) } };
  }
  return null;
}

/**
 * R14.4: every migration that touches a table or column name, oldest first. Names are matched
 * exactly; a rename shows up as a step and offers to follow the new name.
 */
export function RelatedChanges({ result, query, onQuery, onStep, onSource, currentIndex }: { result: ProjectAnalysis; query?: StructureQuery; onQuery: (query: StructureQuery) => void; onStep: (index: number, side: 'before' | 'after' | 'diff', query: StructureQuery) => void; onSource: SourceNavigation; currentIndex?: number | null }) {
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  const [table, setTable] = useState(query?.table ?? '');
  const [column, setColumn] = useState(query?.column ?? '');
  useEffect(() => { setTable(query?.table ?? ''); setColumn(query?.column ?? ''); }, [query?.table, query?.column]);
  const reading = query ? relatedChanges(result, query) : null;
  return <section ref={panel} tabIndex={-1} className="related-changes" aria-label="歷史">
    <h4>{query ? `${query.table}${query.column === undefined ? '' : '.' + query.column} 的歷史` : '歷史'}</h4>
    {!reading ? <p className="muted">選一張表後，這裡列出每一份動到它的 migration。</p> : <>
      <p className="muted" role="status">{reading.steps.length} 份 migration 動到這個名稱 · {finalState[reading.final]}</p>
      {reading.state === 'ordering' ? <p className="unavailable">檔名無法排序，沒有可列出的歷史。</p> : reading.state === 'empty' ? <p className="muted">專案沒有 migration。</p> : null}
      {!reading.complete && reading.steps.length > 0 && <p className="muted">專案中有推定或無法分析的部分，這份歷史可能不完整。</p>}
      {reading.steps.length === 0 && reading.state === 'analyzed' && <p className="muted">{reading.complete ? '沒有 migration 提到這個名稱。' : '可辨識的部分都沒有提到這個名稱；專案中有推定或無法分析的部分，那些略過的寫法可能有，這份歷史可能不完整。'}</p>}
      <ol className="history-list">{reading.steps.map(row => <li key={row.index} data-migration-index={row.index} data-current={row.index === currentIndex || undefined}>
        <button type="button" className="history-step" onClick={() => onStep(row.index, row.comparable ? 'diff' : 'after', query!)}>
          <span className="step-num">{row.index + 1}</span> {readableName(row.filename)}{row.status !== 'applied' && <span className={`badge ${row.status}`}>{statusLabel[row.status]}</span>}
        </button>
        {renames(row.operations).length > 0 && <ul className="history-renames">{renames(row.operations).map(hit => <li key={hit.operationIndex}>{renameText(hit.operation)}</li>)}</ul>}
        {row.changes === null ? <p className="muted">這一份的結構變化未知。</p> : <ul>
          {row.changes.map(({ change }, index) => { const item = summarizeChanges({ changes: [change] })![0].changes[0];
            return <li key={index}>{verbs(change.kind)}{categories[item.category]} {item.category === 'table' ? change.table : `${change.table}.${item.name}`}</li>; })}
          {row.changes.length === 0 && row.operations.map(hit => <li key={hit.operationIndex}><code>{operationLabel(hit.operation)}</code>{hit.note && ` · ${hit.note}`}</li>)}
        </ul>}
        <div className="review-actions">
          {row.operations.slice(0, 3).map(hit => <button key={hit.operationIndex} type="button" className="link" disabled={hit.source === null} onClick={event => onSource(hit, event.currentTarget)}>PHP 第 {hit.source?.line ?? '?'} 行</button>)}
          {renames(row.operations).map(hit => { const other = otherName(hit.operation, query!);
            return other && <button key={`r${hit.operationIndex}`} type="button" className="link" onClick={() => onQuery(other.query)}>改看{other.label} {other.name}</button>; })}
        </div>
      </li>)}</ol>
    </>}
    <details className="history-query"><summary>查其他名稱（包含已刪除的表）</summary>
      <form onSubmit={event => { event.preventDefault(); if (table.length) onQuery({ table, ...(column.length ? { column } : {}) }); }}>
        <label htmlFor={`${id}-table`}>資料表名稱</label><input id={`${id}-table`} type="text" value={table} onChange={event => setTable(event.target.value)} required />
        <label htmlFor={`${id}-column`}>欄位名稱（可留空）</label><input id={`${id}-column`} type="text" value={column} onChange={event => setColumn(event.target.value)} />
        <button type="submit" className="secondary" disabled={!table.length}>查詢</button>
      </form>
    </details>
  </section>;
}
