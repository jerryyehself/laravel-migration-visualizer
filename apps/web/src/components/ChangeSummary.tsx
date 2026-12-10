import type { MigrationSnapshot, ProjectAnalysis, TableState, ForeignKey, SchemaIndex as Index, Column } from '@lmv/migration-core';
import { summarizeChanges, displayValue, definition, type Attribute, type SummaryChange } from '../change-summary';
import { objectAvailability } from '../migration-reading';
import type { SourceNavigation, StructureQuery } from '../operation-sources';

const categoryLabels = { table: '表', column: '欄位', index: '索引', foreignKey: '外鍵' };
const verb = (kind: string) => kind.endsWith('Added') ? 'added' : kind.endsWith('Removed') ? 'removed' : 'changed';
const verbLabels = { added: '新增', removed: '移除', changed: '變更' } as const;
const signs = { added: '＋', removed: '−', changed: '～' } as const;

/** Attribute rows written as 套用前 → 套用後; a one-sided row shows just the value. */
export function Values({ rows }: { rows: Attribute[] }) {
  if (rows.length === 0) return null;
  return <dl className="summary-attributes">{rows.map(row => <div key={row.key}><dt>{row.label}</dt><dd>
    {row.before && row.after ? <><span className="before-value">{displayValue(row.before, row.key)}</span> → <span className="after-value">{displayValue(row.after, row.key)}</span></>
      : displayValue((row.after ?? row.before)!, row.key)}
  </dd></div>)}</dl>;
}

/** One line describing the changed object, e.g. `email · string(255)` or `users_email_unique（unique：email）`. */
function describe(change: SummaryChange): string {
  const value = (change.after ?? change.before) as object | undefined;
  if (!value) return change.name;
  if (change.category === 'column') return `${change.name} · ${definition(value as Column)}`;
  if (change.category === 'index') { const index = value as Index; return `${change.name}（${index.type}：${index.columns.join('、')}）`; }
  if (change.category === 'foreignKey') { const key = value as ForeignKey; return `${key.columns.join('、')} → ${key.referencedTable}.${key.referencedColumns.join('、')}${key.onDelete ? `（刪除時 ${key.onDelete}）` : ''}`; }
  const table = value as TableState; return `${change.name}（${Object.keys(table.columns).length} 欄）`;
}

function TableContents({ table }: { table: TableState }) {
  return <ul className="table-contents">
    {Object.values(table.columns).map(column => <li key={column.name}><code>{column.name}</code> · {definition(column)}{column.nullable ? ' · 可為 NULL' : ''}</li>)}
    {Object.values(table.indexes).map(index => <li key={`i:${index.name}`}>索引 <code>{index.name}</code> · {index.type}：{index.columns.join('、')}</li>)}
    {Object.values(table.foreignKeys).map(key => <li key={`f:${key.name}`}>外鍵 {key.columns.join('、')} → {key.referencedTable}.{key.referencedColumns.join('、')}</li>)}
  </ul>;
}

/** R14.4: the 變更 tab — what this migration changed, written as a list people can read. */
export function ChangeSummary({ step, onObject, onSources }: { step: MigrationSnapshot; analysis?: ProjectAnalysis; onSource?: SourceNavigation; onSources?: (query: StructureQuery) => void; onObject: (side: 'before' | 'after', query: StructureQuery) => void }) {
  const groups = summarizeChanges(step.diff);
  const show = (change: SummaryChange) => {
    const query = { table: change.table, ...(change.category === 'column' ? { column: change.name } : {}) };
    const side = verb(change.kind) === 'removed' ? 'before' : 'after';
    const state = objectAvailability(side === 'before' ? step.schemaBefore : step.schemaAfter, query);
    return <span className="change-actions">
      <button type="button" className="link" disabled={state !== 'available'} onClick={() => onObject(side, query)}>在圖中看</button>
      {onSources && <button type="button" className="link" onClick={() => onSources(query)}>相關 PHP</button>}
    </span>;
  };
  if (groups === null) return <p className="unavailable">這一份沒有可比較的套用前／套用後結構，無法列出變更。</p>;
  if (groups.length === 0) return <p className="muted">這一份沒有改變資料表結構。</p>;
  return <section className="structural-summary" aria-label="結構變更">
    {groups.map(group => {
      const whole = group.changes.find(change => change.category === 'table');
      return <section key={group.table} className="change-group" aria-label={`資料表 ${group.table}`}>
        <h4><span className={`change-tag ${whole ? verb(whole.kind) : 'changed'}`}>{whole ? `${verbLabels[verb(whole.kind)]}表` : '修改表'}</span> {group.table}</h4>
        <ul className="change-items">{group.changes.map((change, index) => {
          const kind = verb(change.kind);
          return <li key={index} className={`summary-change ${kind}`}>
            <p><span className="change-sign" aria-hidden="true">{signs[kind]}</span>{verbLabels[kind]}{categoryLabels[change.category]} {describe(change)} {show(change)}</p>
            {change.category === 'table' ? <TableContents table={(change.after ?? change.before) as TableState} /> : kind === 'changed' && <Values rows={change.attributes.filter(row => row.key !== 'name')} />}
          </li>;
        })}</ul>
      </section>;
    })}
  </section>;
}
