import { attributes, displayValue } from '../change-summary';
import { useEffect, useRef } from 'react';
import type { SchemaState, ProjectAnalysis } from '@lmv/migration-core';
import { OperationSources } from './OperationSources';
import type { SourceNavigation } from '../operation-sources';

export function TableDetails({ schema, selected, selectedColumn, selectionRequest, analysis, onSource, openOnSelection }: { openOnSelection?: boolean; schema: SchemaState; selected?: string; selectedColumn?: string; selectionRequest?: number; analysis?: ProjectAnalysis; onSource?: SourceNavigation }) {
  const table = selected !== undefined && Object.hasOwn(schema.tables, selected) ? schema.tables[selected] : null;
  const activeColumn = table && selectedColumn !== undefined && Object.hasOwn(table.columns, selectedColumn) ? selectedColumn : undefined;
  const columnRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (activeColumn !== undefined) {
      columnRef.current?.scrollIntoView({ block: 'nearest' });
      columnRef.current?.focus({ preventScroll: true });
    }
  }, [schema, selected, activeColumn, selectionRequest]);
  return <section tabIndex={-1} className="table-inspector" aria-label="資料表內容">
    {selected === undefined ? <p className="muted">在圖中點一張表，這裡會顯示它的欄位、索引與外鍵。</p> : !table ?
      <p className="unavailable">這個時點沒有資料表 {selected}。</p> :
      <details key={JSON.stringify([selected, activeColumn, selectionRequest])} open={activeColumn !== undefined || openOnSelection ? true : undefined}><summary>{selected} 的欄位、索引與外鍵</summary>
        {selectedColumn !== undefined && activeColumn === undefined && <p className="unavailable">這個時點沒有欄位 {selectedColumn}。</p>}
        <h5>欄位 · {Object.keys(table.columns).length}</h5>
        {Object.keys(table.columns).length === 0 && <p className="muted">沒有欄位。</p>}
        {Object.values(table.columns).map(column => <article key={column.name} className="column-detail" data-selected={column.name === activeColumn} ref={column.name === activeColumn ? columnRef : undefined} tabIndex={column.name === activeColumn ? -1 : undefined}>
          <h6>{column.name} <span className="muted">{column.type}</span></h6>
          <dl>{attributes(undefined, column, 'column').filter(row => row.key !== 'name' && row.key !== 'type').map(row =>
            <div key={row.key}><dt>{row.label}</dt><dd><code>{displayValue(row.after!, row.key)}</code></dd></div>)}
            {!Object.hasOwn(column, 'default') && <div><dt>預設值</dt><dd className="muted">未指定</dd></div>}</dl>
        </article>)}
        <h5>索引 · {Object.keys(table.indexes).length}</h5>
        {Object.keys(table.indexes).length === 0 && <p className="muted">沒有索引。</p>}
        <ul>{Object.values(table.indexes).map(index => <li key={index.name}><strong>{index.name}</strong> · {index.type}：{index.columns.join(' → ')}</li>)}</ul>
        <h5>外鍵 · {Object.keys(table.foreignKeys).length}</h5>
        {Object.keys(table.foreignKeys).length === 0 && <p className="muted">沒有外鍵。</p>}
        <ul>{Object.values(table.foreignKeys).map(key => <li key={key.name}><strong>{key.name}</strong>
          <p>{key.columns.join(' → ')} 參照 {key.referencedTable}（{key.referencedColumns.join(' → ')}）</p>
          <p>刪除時：{key.onDelete ?? '未指定'} · 更新時：{key.onUpdate ?? '未指定'}</p>
        </li>)}</ul>
      </details>}
    {table && analysis && onSource && <details><summary>提到 {table.name} 的 PHP</summary><OperationSources result={analysis} query={{ table: table.name, ...(selectedColumn === undefined ? {} : { column: selectedColumn }) }} onSource={onSource} /></details>}
  </section>;
}
