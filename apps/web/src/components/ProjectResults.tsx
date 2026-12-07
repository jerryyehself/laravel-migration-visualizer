import { ReadingGraphTools } from './ReadingGraphTools';
import { analysisLayout,resetVisibleView } from '../reading-view';
import { focusGraphTable } from '../graph-focus';
import { schemaGraph } from '../schema-graph';
import { objectAvailability } from '../migration-reading';
import { RelatedChanges } from './RelatedChanges';
import { primaryDiagnostic } from '../primary-diagnostic';
import { workspaceReading, type ReadingLocation, type ReadingSide } from '../workspace-reading';
import { WorkspaceDetails } from './WorkspaceDetails';
import { restoreSourceFocus } from '../source-return';
import { MigrationReading } from './MigrationReading';
import { OperationSourcePanel } from './OperationSources';
import type { OperationSource, SourceNavigation, StructureQuery } from '../operation-sources';
import { useState, useRef, useEffect, useMemo } from 'react';
import { diagnosticTarget } from '../diagnostic-location';
import { DiagnosticSource } from './DiagnosticSource';
import { filterMigrationResults, type ResultStatusFilter } from '../filter-results';
import { ProjectExports } from './ProjectExports';
import { SchemaSnapshots } from './SchemaSnapshots';
import type { MigrationFile, ProjectAnalysis, ProjectDiagnostic, SchemaState } from '@lmv/migration-core';
import type { WorkspaceLayout } from '../workspace-layout';
import { statusLabel as statusLabels } from '../status-labels';
import { analysisTables, filteredNeighbours, tableFilterIndexes } from '../table-filter';

/** The description part of a migration name, without the conventional timestamp prefix. */
const stepLabel = (filename: string) => {
  const name = filename.replace(/\\/g, '/').split('/').at(-1)!.replace(/\.php$/, '');
  return name.replace(/^\d{4}_\d{2}_\d{2}_\d+_/, '') || name;
};

const phaseLabels: Record<ProjectDiagnostic['phase'], string> = {
  ordering: '檔名排序', analysis: 'PHP 分析', replay: 'Schema 套用', dependency: '檔名無法排序',
};

export function Diagnostics({ items, onLocate, canLocate }: { items: readonly ProjectDiagnostic[]; onLocate?: (item: ProjectDiagnostic) => void; canLocate?: (item: ProjectDiagnostic) => boolean }) {
  if (items.length === 0) return <p className="muted">沒有診斷。</p>;
  return <ul className="diagnostics">{items.map((item, index) => <li className="diagnostic" key={index}>
    <strong>{item.level === 'inferred' ? '推定' : '無法分析'} · {phaseLabels[item.phase]} · {item.code}{item.table === undefined ? '' : ` · ${item.table}`}</strong>
    <span>{item.source.file}:{item.source.line}（column {item.source.column}）</span>
    <span>{item.message}</span>
    {onLocate && <button type="button" className="secondary" disabled={!canLocate?.(item)} onClick={() => onLocate(item)}>定位原始碼 · {item.source.file}:{item.source.line}</button>}
    {onLocate && !canLocate?.(item) && <span>無法唯一對應輸入檔案，請先修正重複檔名或重新匯入。</span>}
  </li>)}</ul>;
}

function SchemaView({ title, schema, unavailable }: { title: string; schema: SchemaState | null; unavailable: string }) {
  return <article><h3>{title}</h3>{schema === null ? <p className="unavailable">{unavailable}</p> : <>
    {Object.entries(schema.tables).length === 0 && <p className="muted">已知的空白 schema（沒有資料表）。</p>}
    {Object.entries(schema.tables).map(([name, table]) => <div key={name} className="table-wrap">
      <table><caption>{name}</caption><thead><tr><th>欄位</th><th>型別</th><th>屬性</th></tr></thead>
        <tbody>{Object.entries(table.columns).map(([columnName, column]) => <tr key={columnName}>
          <td>{columnName}</td><td>{column.type}</td>
          <td><code>{JSON.stringify(Object.fromEntries(Object.entries(column).filter(([key]) => key !== 'type' && key !== 'name')))}</code></td>
        </tr>)}</tbody></table>
      <table className="index-table"><caption>{name} 的索引</caption>
        <thead><tr><th>名稱</th><th>種類</th><th>欄位（依順序）</th></tr></thead>
        <tbody>{Object.values(table.indexes).map(index => <tr key={index.name}>
          <td>{index.name}</td><td>{index.type}</td><td>{index.columns.join(' → ')}</td>
        </tr>)}</tbody>
      </table>
      {Object.keys(table.indexes).length === 0 && <p className="muted">沒有索引。</p>}
      <table className="index-table"><caption>{name} 的外鍵</caption>
        <thead><tr><th>名稱</th><th>本表欄位</th><th>引用目標</th><th>ON DELETE</th><th>ON UPDATE</th></tr></thead>
        <tbody>{Object.values(table.foreignKeys).map(key => <tr key={key.name}>
          <td>{key.name}</td><td>{key.columns.join(' → ')}</td>
          <td>{key.referencedTable}（{key.referencedColumns.join(' → ')}）</td>
          <td>{key.onDelete ?? '未指定'}</td><td>{key.onUpdate ?? '未指定'}</td>
        </tr>)}</tbody>
      </table>
      {Object.keys(table.foreignKeys).length === 0 && <p className="muted">沒有外鍵。</p>}
    </div>)}
    <details><summary>SchemaState JSON</summary><pre>{JSON.stringify(schema, null, 2)}</pre></details>
  </>}</article>;
}

// Props are data and callbacks from the parent; this component never replays migrations.
export function ProjectResults({ result, files, onSelect, onEdit, workspaceLayout = 'files' }: {
  result: ProjectAnalysis; files: readonly MigrationFile[]; selected: number; onSelect: (index: number) => void; onEdit: (item: ProjectDiagnostic) => void;
  workspaceLayout?: WorkspaceLayout;
}) {
  // Canvas-first keeps details in a drawer; file-centric always shows them beside the canvas.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsVisible = workspaceLayout === 'files' || detailsOpen;
  const advancedHeading=useRef<HTMLElement>(null);
  function showAdvanced(){const heading=advancedHeading.current;heading?.closest("details")?.setAttribute("open","");heading?.focus({preventScroll:true});heading?.scrollIntoView({block:"start"});}
  const [location,setLocation] = useState<ReadingLocation>({kind:'final'});
  const [selectedObject,setSelectedObject] = useState<StructureQuery>();
  const [sourceQuery,setSourceQuery] = useState<StructureQuery>();
  const [sourceRequest,setSourceRequest] = useState(0);
  const [relatedQuery,setRelatedQuery] = useState<StructureQuery>();
  const layout=useMemo(()=>analysisLayout(result),[result]);
  const [view,setView]=useState(()=>resetVisibleView(layout,[result.complete?result.finalSchema:null]));
  const [tableSearch,setTableSearch]=useState('');
  const [columnSearch,setColumnSearch]=useState('');
  const [searchSide,setSearchSide]=useState<'before'|'after'>('after');
  const [objectRequest,setObjectRequest] = useState(0);
  const [focusTarget,setFocusTarget] = useState<{query:StructureQuery;request:number}>();
  const focusRequest = useRef(0);
  const [operationSource, setOperationSource] = useState<OperationSource | null>(null);
  const sourceOrigin = useRef<HTMLElement | null>(null);
  const [sourceReturnNotice,setSourceReturnNotice] = useState<string | null>(null);
  const returnNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (sourceReturnNotice) returnNotice.current?.focus(); }, [sourceReturnNotice]);
  const clearSource = () => { setOperationSource(null); sourceOrigin.current = null; setSourceReturnNotice(null); };
  const openSource: SourceNavigation = (hit,origin) => {
    sourceOrigin.current = origin; setLocated(null); setSourceReturnNotice(null); setOperationSource(hit);
  };
  function returnSource() {
    const origin = sourceOrigin.current; clearSource();
    if (!restoreSourceFocus(origin)) setSourceReturnNotice('原結構選取已失效，請重新選擇快照與物件。');
  }
  const [located, setLocated] = useState<ProjectDiagnostic | null>(null);
  const target = located ? diagnosticTarget(files, result, located) : null;
  const canLocate = (item: ProjectDiagnostic) => diagnosticTarget(files, result, item) !== null;
  function locate(item: ProjectDiagnostic) {
    clearSource();
    const next = diagnosticTarget(files, result, item);
    if (!next) return;
    setQuery(''); setStatus('all');
    if (next.resultIndex !== null) selectMigration(next.resultIndex);
    setLocated({ ...item });
  }
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ResultStatusFilter>('all');
  // Table-centred filter (R10.2): hides migrations that do not name the table; the failed one stays.
  const [tableFilter, setTableFilter] = useState('');
  const tables = useMemo(() => analysisTables(result), [result]);
  const filterIndexes = tableFilter ? tableFilterIndexes(result, tableFilter) : null;
  const visible = filterMigrationResults(result.migrations, query, status).filter(item => !filterIndexes || filterIndexes.includes(item.index));
  const firstProblem = primaryDiagnostic(result);
  const reading = workspaceReading(result,location);
  const activeIndex = reading.index;
  const step = reading.step;
  // With a table filter, previous/next move within the filtered migrations; otherwise core order.
  const neighbours = filterIndexes ? filteredNeighbours(filterIndexes, activeIndex) : { previous: reading.previous, next: reading.next };
  function chooseTable(name: string) {
    setTableFilter(name);
    if (!name) return;
    clearSource(); setSourceQuery(undefined); setSelectedObject({ table: name }); setObjectRequest(current => current + 1);
    const indexes = tableFilterIndexes(result, name);
    if (indexes.length && (activeIndex === null || !indexes.includes(activeIndex))) selectMigration(indexes[0]);
  }
  const searchSchema=reading.choice.comparison ? (searchSide==='before'?reading.choice.comparison.schemaBefore:reading.choice.comparison.schemaAfter) : reading.choice.schema;
  const searchLabel=reading.choice.comparison ? (searchSide==='before'?'Before · 套用前':'After · 套用後') : location.kind==='migration' ? (location.side==='before'?'Before · 套用前':'After · 套用後') : location.kind==='initial'?'初始':'最終';
  function locateGraph(query:StructureQuery,schema:SchemaState|null=searchSchema) {
    if(objectAvailability(schema,query)!=='available')return;
    clearSource(); setSourceQuery(undefined); setSelectedObject(query);setObjectRequest(current=>current+1);
    const node=schemaGraph(schema!).nodes.find(node=>node.name===query.table)!;
    setView(current=>focusGraphTable(current,node,current.positions.get(node.name)??layout.positions.get(node.name)??node));
  }
  useEffect(()=>{if(focusTarget)locateGraph(focusTarget.query,reading.choice.schema);},[focusTarget]);
  function resetView() {
    clearSource();setView(current=>resetVisibleView(layout,reading.choice.comparison?[reading.choice.comparison.schemaBefore,reading.choice.comparison.schemaAfter]:[reading.choice.schema],current));
  }
  function selectMigration(index:number) {
    if (index < 0 || index >= result.migrations.length) return;
    clearSource(); setLocated(null); setFocusTarget(undefined);
    setLocation({kind:'migration',index,side:location.kind === 'migration' ? location.side : 'after'}); onSelect(index);
  }
  function selectSide(side:ReadingSide) {
    if (activeIndex === null) return;
    clearSource(); setFocusTarget(undefined);
    setLocation({kind:'migration',index:activeIndex,side});
  }
  function selectObject(query:StructureQuery|undefined) {
    clearSource(); setSourceQuery(undefined); setSelectedObject(query); setObjectRequest(current=>current+1);
  }
  function queryRelated(query:StructureQuery) {
    clearSource(); setSourceQuery(undefined); setRelatedQuery(query); setSelectedObject(query); setObjectRequest(current=>current+1);
  }
  function relatedStep(index:number,side:ReadingSide,query:StructureQuery) {
    clearSource(); setSourceQuery(undefined); setLocated(null); setFocusTarget(undefined); setRelatedQuery(query); setSelectedObject(query); setObjectRequest(current=>current+1);
    setLocation({kind:'migration',index,side}); onSelect(index);
  }
  function showSources(query:StructureQuery) {
    clearSource(); setLocated(null); setSourceQuery(query); setSourceRequest(n=>n+1);
  }
  function selectBoundary(kind:'initial'|'final') {
    clearSource(); setLocated(null); setFocusTarget(undefined);
    setLocation({kind});
  }
  return <section className="project-results">
    <div role="status" className={`summary-card ${result.complete ? 'success' : 'warning'}`}>
      <h2>{result.complete ? '全部已套用' : result.finalSchema === null ? '檔名無法排序' : '含推定部分'}</h2>
      <p>{result.appliedCount} 份已套用{result.inferredCount ? ` · ${result.inferredCount} 份推定` : ''}{result.failedCount ? ` · ${result.failedCount} 份無法分析` : ''} · 共 {result.migrations.length} 份</p>
      {!result.complete && result.finalSchema !== null && <p>推定與無法分析的部分已標出（ERD 虛線外框為推定的表），是否可信請自行判斷。</p>}
    </div>

    {sourceReturnNotice && <p ref={returnNotice} tabIndex={-1} role="status" className="unavailable">{sourceReturnNotice}</p>}
    {result.diagnostics.length > 0 && <section aria-label="首要問題">
      <h3>首要問題</h3><Diagnostics items={firstProblem ? [firstProblem] : []} onLocate={locate} canLocate={canLocate} />
    </section>}
    {located && target && <DiagnosticSource file={target.file} diagnostic={located} onEdit={onEdit} />}
    <section className={`reading-workspace layout-${workspaceLayout}`} aria-label="Migration 閱讀工作區">
      <header className="workspace-controls">
        <h2>{step ? `目前：第 ${activeIndex!+1}／${result.migrations.length} 份 · ${step.filename}` : reading.choice.label}</h2>
        {step && <p role="status">{statusLabels[step.status]} · {location.kind === 'migration' ? ({before:'套用前',after:'套用後',diff:'前後比較'} as const)[location.side] : ''}</p>}
        <div className="toolbar">
          <button type="button" className="secondary" onClick={showAdvanced}>進階分析</button>
          <button type="button" className="secondary" onClick={()=>selectBoundary('initial')} aria-pressed={location.kind==='initial'}>初始結構</button>
          <button type="button" className="secondary" onClick={()=>selectBoundary('final')} aria-pressed={location.kind==='final'}>最終結構</button>
          <button type="button" disabled={neighbours.previous===null} onClick={()=>selectMigration(neighbours.previous!)}>前一份 migration</button>
          <button type="button" disabled={neighbours.next===null} onClick={()=>selectMigration(neighbours.next!)}>下一份 migration</button>
          {(['before','after','diff'] as const).map(side=><button key={side} type="button" className="secondary" disabled={!step} aria-pressed={location.kind==='migration' && location.side===side} onClick={()=>selectSide(side)}>{({before:'套用前',after:'套用後',diff:'前後比較'} as const)[side]}</button>)}
          {workspaceLayout === 'canvas' && <button type="button" className="secondary details-toggle" aria-expanded={detailsOpen} aria-controls="workspace-details-region" onClick={()=>setDetailsOpen(open=>!open)}>明細</button>}
        </div>
        {step && !visible.some(item=>item.index===activeIndex) && <p role="status">目前閱讀步驟不在篩選清單，時點保持不變；前後份仍依完整 core 順序。</p>}
        {!step && <p className="muted">選一份 migration 進入逐份閱讀；初始與最終結構保留獨立入口。</p>}
      </header>
      <div className="workspace-grid">
      <div className="migration-pane">
        <div className="table-filter">
          <label htmlFor="table-filter" className="visually-hidden">以資料表篩選</label>
          <select id="table-filter" value={tableFilter} onChange={event => chooseTable(event.target.value)}>
            <option value="">全部 migration</option>
            {tables.map(name => <option key={name} value={name}>只看 {name}</option>)}
          </select>
          {filterIndexes && <span className="muted" role="status">隱藏 {result.migrations.length - filterIndexes.length} 份</span>}
        </div>
        <fieldset className="result-filters">
          <legend>篩選分析結果</legend>
          <div className="toolbar">
            <div><label htmlFor="result-query">搜尋 migration 檔名</label>
              <input id="result-query" type="text" value={query} onChange={event => setQuery(event.target.value)} placeholder="例如 create_users 或資料夾路徑" />
            </div>
            <div><label htmlFor="result-status">Migration 狀態</label>
              <select id="result-status" value={status} onChange={event => setStatus(event.target.value as ResultStatusFilter)}>
                <option value="all">全部狀態</option><option value="applied">已套用</option><option value="inferred">推定</option>
                <option value="failed">無法分析</option><option value="blocked">已阻擋</option>
              </select>
            </div>
            <button type="button" className="secondary" disabled={query === '' && status === 'all'} onClick={() => { setQuery(''); setStatus('all'); }}>清除篩選</button>
          </div>
          <p className="muted" role="status">顯示 {visible.length} / {result.migrations.length} 份；篩選只影響逐檔檢視，專案摘要、診斷與 JSON 匯出仍包含完整結果。</p>
        </fieldset>
      <nav className="migration-list" aria-label="依 core 排序的分析結果">
        {visible.map(({migration, index}) => <button type="button" className={`migration-item step-${migration.status}`} key={index}
          aria-pressed={activeIndex === index} onClick={() => selectMigration(index)} title={migration.filename}>
          <span className="step-head"><span className={`status-dot ${migration.status}`} aria-hidden="true" /><span className="step-num">{index + 1}</span><span className="step-label">{stepLabel(migration.filename)}</span><span className={`badge ${migration.status}`}>{statusLabels[migration.status]}</span></span>
          <span className="step-file">{migration.filename}</span>
        </button>)}
        {visible.length === 0 && <p className="muted">沒有符合條件的 migration。</p>}
      </nav>
      </div>
      <div className="workspace-center">
        <SchemaSnapshots layout={layout} view={view} onViewChange={setView} hideControls showSelector={false} hideDetails selection={selectedObject} onSelectObject={selectObject} selectedId={reading.choice.id} focusTarget={focusTarget} result={result} onSource={openSource} onSelectionChange={clearSource} />
          <ReadingGraphTools schema={searchSchema} side={searchLabel} comparison={reading.choice.comparison!==undefined} searchSide={searchSide} onSearchSide={setSearchSide} tableQuery={tableSearch} onTableQuery={setTableSearch} columnQuery={columnSearch} onColumnQuery={setColumnSearch} selection={selectedObject} layout={layout} view={view} onViewChange={setView} onLocate={locateGraph} onReset={resetView} visible={reading.choice.schema!==null}/>

      </div>
      <div id="workspace-details-region" className="details-region" hidden={!detailsVisible}>
      {workspaceLayout === 'canvas' && <button type="button" className="secondary drawer-close" onClick={()=>setDetailsOpen(false)}>關閉明細</button>}
      {/* R10.3: the change summary leads the details region, beside the ERD (R8 put it above the ERD). */}
      {step && <MigrationReading onSources={showSources} analysis={result} step={step} index={activeIndex!} diagnostics={<Diagnostics items={step.diagnostics} onLocate={locate} canLocate={canLocate} />} onSource={openSource} onObject={(side,query)=>{ clearSource(); setSourceQuery(undefined); setLocated(null); setSelectedObject(query); setObjectRequest(current=>current+1); setLocation({kind:'migration',index:activeIndex!,side}); setFocusTarget({query,request:++focusRequest.current}); }} />}
      {step && <div className="step-detail">
        {step.status === 'inferred' && <p className="unavailable">這份有被忽略或略過的部分，原因與行號見診斷；其餘已照樣套用。</p>}
        {step.status === 'failed' && <p className="unavailable">這份無法分析，結構沿用前一份。</p>}
        {step.status === 'blocked' && <p className="unavailable">檔名無法排序，沒有套用。</p>}
      </div>}
      <WorkspaceDetails onSources={showSources} sourceQuery={sourceQuery} sourceRequest={sourceRequest} currentIndex={activeIndex === null ? (location.kind==='initial'?-1:result.migrations.length-1) : activeIndex-(location.kind==='migration' && location.side==='before'?1:0)} choice={reading.choice} selection={selectedObject} request={objectRequest} analysis={result} step={step} onSource={openSource} onRelated={queryRelated}>
        <RelatedChanges result={result} query={relatedQuery} onQuery={queryRelated} onStep={relatedStep} onSource={openSource}/>
        {operationSource && <OperationSourcePanel hit={operationSource} files={files} onBack={returnSource} />}
      </WorkspaceDetails>
      </div>
      </div>
    </section>
    <details className="advanced-analysis"><summary ref={advancedHeading}>進階分析：JSON、表格與完整診斷</summary>
      <p>以下讀取完整 DTO；搜尋與圖形位置不更動序列化。表格是明確時點的替代表示。</p>
    <details className="all-diagnostics"><summary>完整專案診斷 · {result.diagnostics.length}</summary>
      <Diagnostics items={result.diagnostics} onLocate={locate} canLocate={canLocate} />
    </details>
      {step && <section aria-label="目前步驟進階資料"><h3>第 {activeIndex!+1} 份 · {step.filename} · 套用前／後完整資料</h3>
        <details><summary>完整快照、diff 與 operations</summary><div className="results">
          <SchemaView title={`第 ${activeIndex!+1} 份 · ${step.filename} · Schema Before（套用前）`} schema={step.schemaBefore} unavailable="檔名無法排序，沒有套用前快照。" />
          <SchemaView title={`第 ${activeIndex!+1} 份 · ${step.filename} · Schema After（套用後）`} schema={step.schemaAfter} unavailable="無法分析，結構沿用套用前。" />
        </div>
        <article><h3>SchemaDiff</h3>
          {step.diff === null ? <p className="unavailable">此檔沒有可比較的前後快照。</p> : <>
            <p>{step.diff.changes.length} 個結構變化；表／欄位 rename 顯示為移除與新增。</p>
            {step.diff.changes.length === 0 ? <p className="muted">沒有結構變化。</p> : <ul className="change-list">
              {step.diff.changes.map((change, index) => <li key={index}><code>{change.kind}</code> · {change.table}{'column' in change ? `.${change.column}` : 'index' in change ? ` / ${change.index}` : 'foreignKey' in change ? ` / ${change.foreignKey}` : ''}</li>)}
            </ul>}
            <details><summary>SchemaDiff JSON</summary><pre>{JSON.stringify(step.diff, null, 2)}</pre></details>
          </>}
        </article>
        <details><summary>AtomicOperation JSON</summary><pre>{JSON.stringify(step.analysis.operations, null, 2)}</pre></details></details>
      </section>}
      {!step && <SchemaView title={`${reading.choice.label} · 目前閱讀時點表格`} schema={reading.choice.schema} unavailable="此閱讀時點沒有快照。"/>}
      <details><summary>分析工具：JSON 匯出</summary><ProjectExports result={result}/></details>
      <details><summary>{result.complete ? '專案最終 Schema' : '專案最終 Schema · 含推定部分'}</summary>
        <SchemaView title={result.complete ? '專案最終 Schema' : '專案最終 Schema（含推定部分）'} schema={result.finalSchema} unavailable="檔名無法排序，沒有最終 schema。"/>
      </details>
      <details><summary>完整 ProjectAnalysis JSON</summary><pre>{JSON.stringify(result,null,2)}</pre></details>
    </details>
  </section>;
}
