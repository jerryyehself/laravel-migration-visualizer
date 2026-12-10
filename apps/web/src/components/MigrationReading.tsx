import type { MigrationSnapshot, ProjectAnalysis } from '@lmv/migration-core';
import { migrationReading, operationLabel } from '../migration-reading';
import type { SourceNavigation, StructureQuery } from '../operation-sources';
import { ChangeSummary } from './ChangeSummary';

const statusSentence: Record<MigrationSnapshot['status'], string> = {
  applied: '這一份已完整套用。',
  inferred: '這一份有部分寫法無法分析而略過，其他部分已套用；略過的內容見「待確認」。',
  failed: '這一份無法分析，結構沿用前一份；原因見「待確認」。',
  blocked: '因為檔名無法排序，這一份沒有套用。',
};

/** R14.4: the 變更 tab for one migration. Diagnostics live in the 待確認 tab. */
export function MigrationReading({ step, index, onSource, onObject, analysis, onSources }: { onSources?: (query: StructureQuery) => void; step: MigrationSnapshot; analysis?: ProjectAnalysis; index: number; onSource: SourceNavigation; onObject: (side: 'before' | 'after', query: StructureQuery) => void }) {
  const reading = migrationReading(step, index);
  const ignored = step.analysis.ignored ?? [];
  return <section className="migration-reading" aria-label="這一份的變更">
    <p className={`step-status ${step.status}`}>{statusSentence[step.status]}</p>
    <ChangeSummary step={step} analysis={analysis} onSource={onSource} onObject={onObject} onSources={onSources} />
    {ignored.length > 0 && <p className="muted">DB::table 的資料讀寫不影響結構，已略過：{ignored.map(item => `第 ${item.source.line} 行`).join('、')}。</p>}
    {reading.operations.length > 0 && <details className="operation-list"><summary>PHP 中的 Schema 操作 · {reading.operations.length}</summary>
      <ol>{reading.operations.map(hit => <li key={hit.operationIndex}>
        <code>{operationLabel(hit.operation)}</code>{hit.note && <span className="operation-note"> · {hit.note}</span>}{' '}
        <button type="button" className="link" disabled={hit.source === null} onClick={event => onSource(hit, event.currentTarget)}>{hit.source && hit.source.line > 0 ? `第 ${hit.source.line} 行` : '位置未知'}</button>
      </li>)}</ol>
    </details>}
  </section>;
}
