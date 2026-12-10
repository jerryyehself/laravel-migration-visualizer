import { useEffect, useRef } from 'react';
import type { MigrationFile, ProjectAnalysis } from '@lmv/migration-core';
import { operationSources, type OperationSource, type StructureQuery, type SourceNavigation } from '../operation-sources';
import { sourceExcerpt } from '../diagnostic-location';
import { statusDetail as statusLabels } from '../status-labels';
import { operationLabel } from '../migration-reading';
import { readableName } from '../timeline';
export function OperationSources({ result, query, onSource, currentIndex }: { result: ProjectAnalysis; query: StructureQuery; onSource: SourceNavigation; currentIndex?:number }) {
  const hits = operationSources(result,query);
  return <section className="operation-source-list" aria-label={`操作來源 ${query.table}${query.column === undefined ? '' : '.'+query.column}`}>
    {hits.length === 0 ? <p className="muted">沒有 PHP 直接提到這個名稱。</p> : <ul>{hits.map(hit => <li key={`${hit.migrationIndex}:${hit.operationIndex}`} className={currentIndex !== undefined && hit.migrationIndex > currentIndex ? 'later' : undefined}>
      <span>第 {hit.migrationIndex+1} 份 · {readableName(hit.filename)} · {operationLabel(hit.operation)}{hit.status !== 'applied' ? ` · ${statusLabels[hit.status]}` : ''}{hit.note && ` · ${hit.note}`}{currentIndex !== undefined && hit.migrationIndex > currentIndex ? ' · 在目前這一份之後' : ''}</span>{' '}
      <button type="button" className="link" disabled={hit.source === null} aria-label={`查看 PHP：第 ${hit.migrationIndex+1} 份 ${hit.source && hit.source.line > 0 ? `第 ${hit.source.line} 行` : '位置未知'}`} onClick={event => onSource(hit,event.currentTarget)}>
        {hit.source && hit.source.line > 0 ? `第 ${hit.source.line} 行` : '位置未知'}
      </button>
    </li>)}</ul>}
  </section>;
}
export function OperationSourcePanel({ hit, files, onBack }: { hit: OperationSource; files: readonly MigrationFile[]; onBack: () => void }) {
  const panel = useRef<HTMLElement>(null);
  const matches = files.filter(file => file.filename === hit.source?.file);
  const file = matches.length === 1 ? matches[0] : null;
  const excerpt = file ? sourceExcerpt(file.source,hit.source?.line ?? null) : null;
  useEffect(() => { panel.current?.focus({preventScroll:true}); panel.current?.scrollIntoView({block:'start'}); },[hit]);
  return <section className="diagnostic-source" ref={panel} tabIndex={-1} aria-label="結構操作原始碼">
    <h3>{readableName(hit.filename)} <span className="muted">第 {hit.migrationIndex+1} 份</span></h3>
    <p><code>{operationLabel(hit.operation)}</code>{hit.status !== 'applied' ? ` · ${statusLabels[hit.status]}` : ''}</p>
    <button type="button" className="secondary" onClick={onBack}>返回</button>
    {!file || !excerpt ? <p className="unavailable">找不到唯一對應的輸入檔（可能有同名檔案），無法顯示原始碼。</p> : <>
      <p>{excerpt.line === null ? '沒有行號，以下顯示檔案開頭。' : `第 ${excerpt.line} 行`}</p>
      <pre className="code-excerpt" aria-label="結構操作 PHP 片段">{excerpt.lines.map(line => <span className={line.number === excerpt.line ? 'source-line highlighted' : 'source-line'} key={line.number}>
        <span className="line-number">{line.number}</span>{line.number === excerpt.line ? '→ ' : '  '}{line.text}{'\n'}
      </span>)}</pre>
    </>}
  </section>;
}
