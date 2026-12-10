import type { MigrationFile, ProjectAnalysis, ProjectDiagnostic } from '@lmv/migration-core';
import { diagnosticExcerpt, diagnosticTarget } from '../diagnostic-location';
import { explainDiagnostic } from '../diagnostic-text';
import { readableName } from '../timeline';

/**
 * R14.4: the 待確認 tab. Each item says in plain words what was skipped or guessed, shows the PHP
 * lines around it and keeps the original code in small print. A person decides whether to trust it.
 */
export function ReviewList({ items, files, result, onEdit, onStep, currentIndex, active }: {
  items: readonly ProjectDiagnostic[]; files?: readonly MigrationFile[]; result?: ProjectAnalysis;
  onEdit?: (item: ProjectDiagnostic) => void; onStep?: (item: ProjectDiagnostic) => void; currentIndex?: number | null; active?: ProjectDiagnostic | null;
}) {
  if (items.length === 0) return <p className="muted">這裡沒有需要確認的地方。</p>;
  return <ol className="review-list">{items.map((item, index) => {
    const target = files && result ? diagnosticTarget(files, result, item) : null;
    const excerpt = target ? diagnosticExcerpt(target.file.source, item) : null;
    const isActive = active !== undefined && active !== null && active.code === item.code && active.source.file === item.source.file && active.source.line === item.source.line;
    const elsewhere = target?.resultIndex !== undefined && target.resultIndex !== null && target.resultIndex !== currentIndex;
    return <li key={index} className={`review-item ${item.level === 'inferred' ? 'inferred' : 'fatal'}`} data-active={isActive || undefined}>
      <p className="review-text"><span className={`badge ${item.level === 'inferred' ? 'inferred' : 'failed'}`}>{item.level === 'inferred' ? '推定' : '無法分析'}</span>{' '}
        {explainDiagnostic(item)}{item.table ? `（表 ${item.table}）` : ''}。</p>
      <p className="review-where">{elsewhere ? `第 ${target!.resultIndex! + 1} 份 ${readableName(item.source.file)} · ` : ''}{excerpt?.line ? `第 ${excerpt.line} 行` : item.source.file}</p>
      {excerpt && excerpt.line !== null && <pre className="code-excerpt" aria-label={`第 ${excerpt.line} 行附近的 PHP`}>{excerpt.lines.map(line =>
        <span className={line.number === excerpt.line ? 'source-line highlighted' : 'source-line'} key={line.number}><span className="line-number">{line.number}</span>{line.text}{'\n'}</span>)}</pre>}
      <p className="review-raw">原始訊息：<code>{item.code}{item.reason ? ` · ${item.reason}` : ''}</code> {item.message}</p>
      <div className="review-actions">
        {onStep && elsewhere && <button type="button" className="link" onClick={() => onStep(item)}>到這一份</button>}
        {onEdit && target && <button type="button" className="link" onClick={() => onEdit(item)}>在輸入區修改此檔</button>}
      </div>
    </li>;
  })}</ol>;
}
