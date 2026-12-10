import { useEffect, useRef, type ReactNode } from 'react';
import type { MigrationSnapshot, ProjectAnalysis } from '@lmv/migration-core';
import type { SchemaSnapshotChoice } from '../schema-snapshots';
import type { StructureQuery, SourceNavigation } from '../operation-sources';
import { OperationSources } from './OperationSources';
import { TableDetails } from './TableDetails';

/** R14.4: the 資料表 tab — the selected table at this point, its change here and its history. */
export function WorkspaceDetails({ choice, selection, request, analysis, step, onSource, sourceQuery, sourceRequest, currentIndex, onSources, children }: {
  choice: SchemaSnapshotChoice; selection?: StructureQuery; request: number; analysis: ProjectAnalysis;
  onSources?: (query: StructureQuery) => void; sourceQuery?: StructureQuery; sourceRequest?: number; currentIndex?: number; step: MigrationSnapshot | null; onSource: SourceNavigation; onRelated?: (query: StructureQuery) => void; children?: ReactNode;
}) {
  const sourceHeading = useRef<HTMLElement>(null);
  useEffect(() => { if (sourceRequest) { sourceHeading.current?.focus({ preventScroll: true }); sourceHeading.current?.scrollIntoView({ block: 'nearest' }); } }, [sourceRequest]);
  const sides = choice.comparison ? [
    { label: '套用前', schema: choice.comparison.schemaBefore },
    { label: '套用後', schema: choice.comparison.schemaAfter },
  ] : [{ label: '', schema: choice.schema }];
  const changes = selection && step?.diff ? step.diff.changes.filter(change => change.table === selection.table) : [];
  return <section className="workspace-details" aria-label="資料表">
    {selection ? <h3 className="details-title">{selection.table}{selection.column === undefined ? '' : <span className="muted">.{selection.column}</span>}</h3>
      : <p className="muted">在圖中點一張表，或用圖上方的搜尋，這裡會顯示它的欄位、索引、外鍵與歷史。</p>}
    {selection && step && step.diff !== null && <p className="muted">{changes.length ? `這一份改了這張表 ${changes.length} 處，見「變更」分頁。` : '這一份沒有改這張表。'}</p>}
    {selection && <section className="structure-details" tabIndex={-1} aria-label="結構">
      {sides.map(side => <section key={side.label} aria-label={side.label ? `${side.label}的資料表` : '資料表'}>
        {side.label && <h4>{side.label}</h4>}
        {side.schema === null ? <p className="unavailable">這個時點的結構未知。</p> :
          <TableDetails schema={side.schema} selected={selection.table} selectedColumn={selection.column} selectionRequest={request} openOnSelection />}
      </section>)}
    </section>}
    {selection && children}
    {selection && <details className="workspace-sources" key={sourceRequest} open={sourceRequest ? true : undefined}>
      <summary ref={sourceHeading}>提到 {(sourceQuery ?? selection).table}{(sourceQuery ?? selection).column === undefined ? '' : '.' + (sourceQuery ?? selection).column} 的 PHP</summary>
      {onSources && selection.column !== undefined && !sourceQuery && <button type="button" className="link" onClick={() => onSources({ table: selection.table })}>改看整張表</button>}
      <OperationSources result={analysis} query={sourceQuery ?? selection} onSource={onSource} currentIndex={currentIndex} />
    </details>}
  </section>;
}
