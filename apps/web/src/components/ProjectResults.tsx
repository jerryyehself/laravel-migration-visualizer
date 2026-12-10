import { useState, useRef, useEffect, useMemo, type KeyboardEvent } from 'react';
import type { MigrationFile, ProjectAnalysis, ProjectDiagnostic, SchemaState } from '@lmv/migration-core';
import { GraphLegend, GraphSearch, GraphZoom } from './ReadingGraphTools';
import { analysisLayout, fitTables } from '../reading-view';
import { focusGraphTable } from '../graph-focus';
import { schemaGraph } from '../schema-graph';
import { objectAvailability } from '../migration-reading';
import { RelatedChanges } from './RelatedChanges';
import { workspaceReading, type ReadingLocation, type ReadingSide } from '../workspace-reading';
import { WorkspaceDetails } from './WorkspaceDetails';
import { restoreSourceFocus } from '../source-return';
import { MigrationReading } from './MigrationReading';
import { OperationSourcePanel } from './OperationSources';
import type { OperationSource, SourceNavigation, StructureQuery } from '../operation-sources';
import { diagnosticTarget } from '../diagnostic-location';
import { filterMigrationResults, type ResultStatusFilter } from '../filter-results';
import { ProjectExports } from './ProjectExports';
import { SchemaSnapshots } from './SchemaSnapshots';
import { ReviewList } from './ReviewList';
import { statusLabel as statusLabels } from '../status-labels';
import { analysisTables, filteredNeighbours, tableFilterIndexes } from '../table-filter';
import { readableName, stepDate, stepDelta, stepTables } from '../timeline';
import { explainDiagnostic } from '../diagnostic-text';

const phaseLabels: Record<ProjectDiagnostic['phase'], string> = {
  ordering: '檔名排序', analysis: 'PHP 分析', replay: '套用結構', dependency: '檔名排序',
};

/** Plain list of diagnostics (used in 匯出與完整資料); the 待確認 tab uses ReviewList. */
export function Diagnostics({ items, onLocate, canLocate }: { items: readonly ProjectDiagnostic[]; onLocate?: (item: ProjectDiagnostic) => void; canLocate?: (item: ProjectDiagnostic) => boolean }) {
  if (items.length === 0) return <p className="muted">沒有需要確認的地方。</p>;
  return <ul className="diagnostics">{items.map((item, index) => <li className="diagnostic" key={index}>
    <strong>{item.level === 'inferred' ? '推定' : '無法分析'} · {phaseLabels[item.phase]}{item.table === undefined ? '' : ` · ${item.table}`}</strong>
    <span>{explainDiagnostic(item)}。</span>
    <span className="muted">{item.source.file}:{item.source.line} · <code>{item.code}</code> {item.message}</span>
    {onLocate && canLocate?.(item) && <button type="button" className="link" onClick={() => onLocate(item)}>到這一份</button>}
  </li>)}</ul>;
}

function SchemaView({ title, schema, unavailable }: { title: string; schema: SchemaState | null; unavailable: string }) {
  return <article><h3>{title}</h3>{schema === null ? <p className="unavailable">{unavailable}</p> : <>
    {Object.entries(schema.tables).length === 0 && <p className="muted">沒有資料表。</p>}
    {Object.entries(schema.tables).map(([name, table]) => <div key={name} className="table-wrap">
      <table><caption>{name}</caption><thead><tr><th>欄位</th><th>型別</th><th>屬性</th></tr></thead>
        <tbody>{Object.entries(table.columns).map(([columnName, column]) => <tr key={columnName}>
          <td>{columnName}</td><td>{column.type}</td>
          <td><code>{JSON.stringify(Object.fromEntries(Object.entries(column).filter(([key]) => key !== 'type' && key !== 'name')))}</code></td>
        </tr>)}</tbody></table>
      {Object.keys(table.indexes).length > 0 && <table className="index-table"><caption>{name} 的索引</caption>
        <thead><tr><th>名稱</th><th>種類</th><th>欄位（依順序）</th></tr></thead>
        <tbody>{Object.values(table.indexes).map(index => <tr key={index.name}>
          <td>{index.name}</td><td>{index.type}</td><td>{index.columns.join(' → ')}</td>
        </tr>)}</tbody>
      </table>}
      {Object.keys(table.foreignKeys).length > 0 && <table className="index-table"><caption>{name} 的外鍵</caption>
        <thead><tr><th>名稱</th><th>本表欄位</th><th>參照</th><th>刪除時</th><th>更新時</th></tr></thead>
        <tbody>{Object.values(table.foreignKeys).map(key => <tr key={key.name}>
          <td>{key.name}</td><td>{key.columns.join(' → ')}</td>
          <td>{key.referencedTable}（{key.referencedColumns.join(' → ')}）</td>
          <td>{key.onDelete ?? '未指定'}</td><td>{key.onUpdate ?? '未指定'}</td>
        </tr>)}</tbody>
      </table>}
    </div>)}
  </>}</article>;
}

type Tab = 'changes' | 'review' | 'table' | 'php';
const sideLabels = { before: '套用前', after: '套用後', diff: '前後比較' } as const;

// Props are data and callbacks from the parent; this component never replays migrations.
export function ProjectResults({ result, files, onSelect, onEdit }: {
  result: ProjectAnalysis; files: readonly MigrationFile[]; selected: number; onSelect: (index: number) => void; onEdit: (item: ProjectDiagnostic) => void;
}) {
  const [dataOpen, setDataOpen] = useState(false);
  const dataButton = useRef<HTMLButtonElement>(null);
  const dataHeading = useRef<HTMLHeadingElement>(null);
  const closeData = () => { setDataOpen(false); dataButton.current?.focus({ preventScroll: true }); };
  useEffect(() => { if (dataOpen) dataHeading.current?.focus({ preventScroll: true }); }, [dataOpen]);
  const [tab, setTab] = useState<Tab>('changes');
  const [location, setLocation] = useState<ReadingLocation>({ kind: 'final' });
  const [scope, setScope] = useState<'relevant' | 'all'>('relevant');
  const [selectedObject, setSelectedObject] = useState<StructureQuery>();
  const [sourceQuery, setSourceQuery] = useState<StructureQuery>();
  const [sourceRequest, setSourceRequest] = useState(0);
  const [relatedQuery, setRelatedQuery] = useState<StructureQuery>();
  const layout = useMemo(() => analysisLayout(result), [result]);
  const [graphSearch, setGraphSearch] = useState('');
  const [searchSide, setSearchSide] = useState<'before' | 'after'>('after');
  const [objectRequest, setObjectRequest] = useState(0);
  const [focusTarget, setFocusTarget] = useState<{ query: StructureQuery; request: number }>();
  const focusRequest = useRef(0);
  const [operationSource, setOperationSource] = useState<OperationSource | null>(null);
  const sourceOrigin = useRef<HTMLElement | null>(null);
  const [sourceReturnNotice, setSourceReturnNotice] = useState<string | null>(null);
  const returnNotice = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (sourceReturnNotice) returnNotice.current?.focus(); }, [sourceReturnNotice]);
  const clearSource = () => { setOperationSource(null); sourceOrigin.current = null; setSourceReturnNotice(null); };
  // Opening PHP switches to the PHP tab; 返回 switches back and refocuses the button that opened it.
  // Every tab panel stays mounted (only hidden), so that button still exists when we come back.
  const sourceTab = useRef<Tab>('changes');
  const [pendingReturn, setPendingReturn] = useState<{ origin: HTMLElement | null } | null>(null);
  const openSource: SourceNavigation = (hit, origin) => {
    sourceOrigin.current = origin; sourceTab.current = tab === 'php' ? sourceTab.current : tab;
    setLocated(null); setSourceReturnNotice(null); setOperationSource(hit); setTab('php');
  };
  function returnSource() {
    const origin = sourceOrigin.current; clearSource(); setTab(sourceTab.current); setPendingReturn({ origin });
  }
  useEffect(() => {
    if (!pendingReturn) return;
    if (!restoreSourceFocus(pendingReturn.origin)) setSourceReturnNotice('原本選取的位置已不在畫面上，請重新選擇。');
    setPendingReturn(null);
  }, [pendingReturn]);
  const [located, setLocated] = useState<ProjectDiagnostic | null>(null);
  const canLocate = (item: ProjectDiagnostic) => diagnosticTarget(files, result, item)?.resultIndex != null;
  function locate(item: ProjectDiagnostic) {
    clearSource();
    const next = diagnosticTarget(files, result, item);
    if (!next) return;
    setQuery(''); setStatus('all'); setTableFilter('');
    if (next.resultIndex !== null) selectMigration(next.resultIndex);
    setLocated({ ...item }); setTab('review'); setDataOpen(false);
  }
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ResultStatusFilter>('all');
  // Table-centred filter (R10.2): hides migrations that do not name the table.
  const [tableFilter, setTableFilter] = useState('');
  const tables = useMemo(() => analysisTables(result), [result]);
  const filterIndexes = tableFilter ? tableFilterIndexes(result, tableFilter) : null;
  const visible = filterMigrationResults(result.migrations, query, status).filter(item => !filterIndexes || filterIndexes.includes(item.index));
  const filtering = query !== '' || status !== 'all' || tableFilter !== '';
  const reading = workspaceReading(result, location);
  const activeIndex = reading.index;
  const step = reading.step;
  const side = location.kind === 'migration' ? location.side : 'after';
  // Previous/next follow the visible (filtered) list; boundaries lead into and out of the list.
  const order = visible.map(item => item.index);
  const neighbours = location.kind === 'initial' ? { previous: null, next: order[0] ?? null }
    : location.kind === 'final' ? { previous: order.at(-1) ?? null, next: null }
    : filtering ? filteredNeighbours(order, activeIndex!) : { previous: reading.previous, next: reading.next };
  function chooseTable(name: string) {
    setTableFilter(name);
    if (!name) return;
    clearSource(); setSourceQuery(undefined); setSelectedObject({ table: name }); setRelatedQuery({ table: name }); setObjectRequest(current => current + 1);
    const indexes = tableFilterIndexes(result, name);
    if (indexes.length && (activeIndex === null || !indexes.includes(activeIndex))) selectMigration(indexes[0]);
  }
  const shownSchemas = reading.choice.comparison ? [reading.choice.comparison.schemaBefore, reading.choice.comparison.schemaAfter] : [reading.choice.schema];
  const searchSchema = reading.choice.comparison ? (searchSide === 'before' ? reading.choice.comparison.schemaBefore : reading.choice.comparison.schemaAfter) : reading.choice.schema;
  const emphasis = scope === 'relevant' && step ? stepTables(step) : null;

  // The canvas viewBox is 1200 units wide and follows the canvas aspect ratio; frame tables in it.
  const stage = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1200, height: 660 });
  useEffect(() => {
    const element = stage.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => { const { width, height } = entry.contentRect; if (width > 0 && height > 0) setSize({ width, height }); });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const comparing = reading.choice.comparison !== undefined && reading.choice.schema !== null;
  // A narrow stage (< 600px, see the container query in style.css) stacks the two sides instead.
  const stacked = comparing && size.width < 600;
  const canvasWidth = comparing && !stacked ? Math.max(1, (size.width - 2) / 2) : size.width;
  const canvasHeight = stacked ? Math.max(1, (size.height - 2) / 2) : size.height;
  const viewHeight = Math.round(1200 * canvasHeight / canvasWidth);
  // Cap the zoom so a lone table is drawn at most about 1.1× its natural size on screen.
  const maxZoom = Math.max(1, 1.1 * 1200 / canvasWidth);
  const frame = (names: readonly string[], current?: Parameters<typeof fitTables>[4]) => fitTables(layout, shownSchemas, names, viewHeight, current, maxZoom);
  const [view, setView] = useState(() => fitTables(layout, [result.complete ? result.finalSchema : result.finalSchema], [], 660));
  // R14.3: moving to another migration (or switching view) frames what it changed; manual
  // positions of tables the reader dragged are kept.
  const frameKey = `${reading.choice.id}|${scope}|${viewHeight}`;
  useEffect(() => {
    setView(current => { const next = frame(emphasis ?? [], current); return { ...next, positions: current.positions }; });
  }, [frameKey]);
  function locateGraph(target: StructureQuery, schema: SchemaState | null = searchSchema) {
    if (objectAvailability(schema, target) !== 'available') return;
    clearSource(); setSourceQuery(undefined); setSelectedObject(target); setRelatedQuery(target); setObjectRequest(current => current + 1); setTab('table');
    const node = schemaGraph(schema!).nodes.find(node => node.name === target.table)!;
    setView(current => focusGraphTable(current, node, current.positions.get(node.name) ?? layout.positions.get(node.name) ?? node));
  }
  useEffect(() => { if (focusTarget) locateGraph(focusTarget.query, reading.choice.schema); }, [focusTarget]);
  function fitView() {
    clearSource(); setView(current => frame(emphasis ?? [], { ...current, positions: new Map() }));
  }
  function selectMigration(index: number) {
    if (index < 0 || index >= result.migrations.length) return;
    clearSource(); setLocated(null); setFocusTarget(undefined);
    setLocation({ kind: 'migration', index, side: location.kind === 'migration' ? location.side : 'after' }); onSelect(index);
  }
  function selectSide(next: ReadingSide) {
    if (activeIndex === null) return;
    clearSource(); setFocusTarget(undefined);
    setLocation({ kind: 'migration', index: activeIndex, side: next });
  }
  function selectObject(target: StructureQuery | undefined) {
    clearSource(); setSourceQuery(undefined); setSelectedObject(target); setObjectRequest(current => current + 1);
    if (target) { setRelatedQuery({ table: target.table }); setTab('table'); }
  }
  function queryRelated(target: StructureQuery) {
    clearSource(); setSourceQuery(undefined); setRelatedQuery(target); setSelectedObject(target); setObjectRequest(current => current + 1); setTab('table');
  }
  function relatedStep(index: number, nextSide: ReadingSide, target: StructureQuery) {
    clearSource(); setSourceQuery(undefined); setLocated(null); setFocusTarget(undefined); setRelatedQuery(target); setSelectedObject(target); setObjectRequest(current => current + 1);
    setLocation({ kind: 'migration', index, side: nextSide }); onSelect(index);
  }
  function showSources(target: StructureQuery) {
    clearSource(); setLocated(null); setSelectedObject(current => current?.table === target.table ? current : target); setSourceQuery(target); setSourceRequest(n => n + 1); setTab('table');
  }
  function selectBoundary(kind: 'initial' | 'final') {
    clearSource(); setLocated(null); setFocusTarget(undefined);
    setLocation({ kind });
  }
  function go(target: number | null, boundary: 'initial' | 'final') {
    if (target !== null) selectMigration(target);
    else if (location.kind === 'migration') selectBoundary(boundary);
  }
  const canPrevious = neighbours.previous !== null || location.kind === 'migration';
  const canNext = neighbours.next !== null || location.kind === 'migration';
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (event.altKey || event.ctrlKey || event.metaKey || target.closest('input, textarea, select, .erd-node, [role=tablist]')) return;
    if (event.key === 'ArrowLeft' && canPrevious) { event.preventDefault(); go(neighbours.previous, 'initial'); }
    if (event.key === 'ArrowRight' && canNext) { event.preventDefault(); go(neighbours.next, 'final'); }
  }
  // Keep the active timeline entry in view when moving with the keyboard or ◀ ▶.
  const timeline = useRef<HTMLElement>(null);
  useEffect(() => { timeline.current?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' }); }, [location]);

  // A newly selected table starts at the top of the 資料表 tab, not where the last one was scrolled.
  const tablePanel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (selectedObject?.column === undefined) tablePanel.current?.scrollTo?.(0, 0); }, [selectedObject?.table, objectRequest]);
  const reviewItems = step ? step.diagnostics : result.diagnostics;
  const stepFile = step ? files.filter(file => file.filename === step.filename) : [];
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'changes', label: '變更' },
    { id: 'review', label: '待確認', count: reviewItems.length },
    { id: 'table', label: '資料表' },
    { id: 'php', label: 'PHP' },
  ];
  const title = step ? readableName(step.filename) : location.kind === 'initial' ? '初始結構' : '最終結構';
  const subtitle = step ? `第 ${activeIndex! + 1}／${result.migrations.length} 份` : location.kind === 'initial' ? (Object.keys(result.initialSchema.tables).length ? '來自 schema dump' : '第一份 migration 之前') : `${result.migrations.length} 份 migration 之後`;
  const counts = [
    { status: 'applied' as const, count: result.appliedCount },
    { status: 'inferred' as const, count: result.inferredCount ?? 0 },
    { status: 'failed' as const, count: result.failedCount ?? 0 },
    { status: 'blocked' as const, count: result.migrations.filter(item => item.status === 'blocked').length },
  ].filter(item => item.count > 0);

  return <section className="project-results">
    <header className="project-bar">
      <p className="project-count"><strong>{result.migrations.length}</strong> 份 migration{result.finalSchema && <> · <strong>{Object.keys(result.finalSchema.tables).length}</strong> 張表</>}</p>
      <div className="status-chips" role="group" aria-label="依狀態篩選">
        {counts.map(item => <button type="button" key={item.status} className={`chip ${item.status}`} aria-pressed={status === item.status}
          onClick={() => setStatus(current => current === item.status ? 'all' : item.status)}>
          <span className={`status-dot ${item.status}`} aria-hidden="true" />{item.count} {statusLabels[item.status]}
        </button>)}
      </div>
      {!result.complete && result.finalSchema !== null && <p className="muted project-note">推定：可辨識的部分已套用、其他略過，圖中以點狀外框標示；是否可信請自行判斷。</p>}
      <div className="app-bar-spacer" />
      <button ref={dataButton} type="button" className="secondary" aria-expanded={dataOpen} aria-controls="full-data" onClick={() => setDataOpen(open => !open)}>匯出與完整資料</button>
    </header>
    {sourceReturnNotice && <p ref={returnNotice} tabIndex={-1} role="status" className="unavailable">{sourceReturnNotice}</p>}
    <div className="workbench" aria-label="Migration 閱讀工作區" role="region" onKeyDown={keys}>
      <aside className="timeline" aria-label="時間軸">
        <div className="timeline-filters">
          <label htmlFor="result-query" className="visually-hidden">搜尋 migration 檔名</label>
          <input id="result-query" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜尋 migration" />
          <div className="filter-row">
            <label htmlFor="table-filter" className="visually-hidden">只看動到某張表的 migration</label>
            <select id="table-filter" value={tableFilter} onChange={event => chooseTable(event.target.value)}>
              <option value="">所有表</option>
              {tables.map(name => <option key={name} value={name}>動到 {name}</option>)}
            </select>
            <label htmlFor="result-status" className="visually-hidden">Migration 狀態</label>
            <select id="result-status" value={status} onChange={event => setStatus(event.target.value as ResultStatusFilter)}>
              <option value="all">所有狀態</option><option value="applied">已套用</option><option value="inferred">推定</option>
              <option value="failed">無法分析</option><option value="blocked">已阻擋</option>
            </select>
          </div>
          {filtering && <p className="filter-status" role="status">顯示 {visible.length}／{result.migrations.length} 份 <button type="button" className="link" onClick={() => { setQuery(''); setStatus('all'); setTableFilter(''); }}>清除篩選</button></p>}
        </div>
        <nav className="migration-list" aria-label="migration 時間軸" ref={timeline}>
          <button type="button" className="timeline-boundary" aria-pressed={location.kind === 'initial'} aria-current={location.kind === 'initial' ? 'step' : undefined} onClick={() => selectBoundary('initial')}>初始結構</button>
          {visible.map(({ migration, index }) => { const delta = stepDelta(migration); const date = stepDate(migration.filename);
            return <button type="button" className={`migration-item step-${migration.status}`} key={index}
              aria-pressed={activeIndex === index} aria-current={activeIndex === index ? 'step' : undefined} onClick={() => selectMigration(index)} title={migration.filename}>
              <span className="step-head"><span className={`status-dot ${migration.status}`} aria-hidden="true" /><span className="step-num">{index + 1}</span><span className="step-label">{readableName(migration.filename)}</span></span>
              <span className="step-meta">{date && <span>{date}</span>}{delta && delta.added > 0 && <span className="delta added">+{delta.added}</span>}{delta && delta.changed > 0 && <span className="delta changed">~{delta.changed}</span>}{delta && delta.removed > 0 && <span className="delta removed">−{delta.removed}</span>}{migration.status !== 'applied' && <span className={`badge ${migration.status}`}>{statusLabels[migration.status]}</span>}</span>
            </button>; })}
          {visible.length === 0 && <p className="muted">沒有符合條件的 migration。</p>}
          <button type="button" className="timeline-boundary" aria-pressed={location.kind === 'final'} aria-current={location.kind === 'final' ? 'step' : undefined} onClick={() => selectBoundary('final')}>最終結構</button>
        </nav>
      </aside>
      <section className="stage" aria-label="結構圖">
        <header className="stage-bar">
          <div className="step-nav">
            <button type="button" className="icon-button" aria-label="前一份 migration" title="前一份（←）" disabled={!canPrevious} onClick={() => go(neighbours.previous, 'initial')}>◀</button>
            <div className="step-title"><h2 title={step?.filename}>{title}</h2><p>{subtitle}{step && step.status !== 'applied' && <span className={`badge ${step.status}`}>{statusLabels[step.status]}</span>}</p></div>
            <button type="button" className="icon-button" aria-label="下一份 migration" title="下一份（→）" disabled={!canNext} onClick={() => go(neighbours.next, 'final')}>▶</button>
          </div>
          <div className="segmented" role="group" aria-label="檢視">
            {(['before', 'after', 'diff'] as const).map(value => <button key={value} type="button" disabled={!step} aria-pressed={location.kind === 'migration' && side === value} onClick={() => selectSide(value)}>{sideLabels[value]}</button>)}
          </div>
          <div className="segmented" role="group" aria-label="顯示的表">
            <button type="button" disabled={!step} aria-pressed={scope === 'relevant' && step !== null} onClick={() => setScope('relevant')} title="突顯這一份動到的表，其他淡化">相關的表</button>
            <button type="button" aria-pressed={scope === 'all' || step === null} onClick={() => setScope('all')} title="這個時點的完整結構，變更的表仍會標色">全部表</button>
          </div>
          <GraphSearch schema={searchSchema} comparison={reading.choice.comparison !== undefined} searchSide={searchSide} onSearchSide={setSearchSide} query={graphSearch} onQuery={setGraphSearch} onLocate={target => locateGraph(target)} />
        </header>
        {location.kind === 'migration' && filtering && !visible.some(item => item.index === activeIndex) && <p className="stage-note" role="status">目前這一份不在篩選結果中。</p>}
        <div className="stage-canvas" ref={stage}>
          <SchemaSnapshots layout={layout} view={view} onViewChange={setView} hideControls showSelector={false} hideDetails emphasis={emphasis} selection={selectedObject} onSelectObject={selectObject} selectedId={reading.choice.id} focusTarget={focusTarget} result={result} onSource={openSource} onSelectionChange={clearSource} />
          <GraphLegend />
          <GraphZoom view={view} onViewChange={setView} onFit={fitView} visible={reading.choice.schema !== null} scale={canvasWidth / 1200} />
        </div>
      </section>
      <aside className="inspector" aria-label="這一份的內容">
        <div className="tabs" role="tablist" aria-label="內容分頁" onKeyDown={event => {
          const order = tabs.map(item => item.id); const at = order.indexOf(tab);
          const next = event.key === 'ArrowRight' ? order[(at + 1) % order.length] : event.key === 'ArrowLeft' ? order[(at + order.length - 1) % order.length] : event.key === 'Home' ? order[0] : event.key === 'End' ? order.at(-1) : undefined;
          if (next === undefined) return;
          event.preventDefault(); setTab(next); document.getElementById(`tab-${next}`)?.focus();
        }}>
          {tabs.map(item => <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} tabIndex={tab === item.id ? 0 : -1} aria-selected={tab === item.id} aria-controls={`panel-${item.id}`} onClick={() => setTab(item.id)}>
            {item.label}{item.count ? <span className="tab-count">{item.count}</span> : null}
          </button>)}
        </div>
        <div className="tab-panels">
        <div className="tab-panel" role="tabpanel" id="panel-changes" aria-labelledby="tab-changes" hidden={tab !== 'changes'}>
          {(step
            ? <MigrationReading onSources={showSources} analysis={result} step={step} index={activeIndex!} onSource={openSource} onObject={(objectSide, target) => { clearSource(); setSourceQuery(undefined); setLocated(null); setSelectedObject(target); setRelatedQuery({ table: target.table }); setObjectRequest(current => current + 1); setLocation({ kind: 'migration', index: activeIndex!, side: objectSide }); setFocusTarget({ query: target, request: ++focusRequest.current }); }} />
            : <BoundarySummary result={result} kind={location.kind === 'initial' ? 'initial' : 'final'} onTable={name => locateGraph({ table: name }, reading.choice.schema)} />)}
        </div>
        <div className="tab-panel" role="tabpanel" id="panel-review" aria-labelledby="tab-review" hidden={tab !== 'review'}>
          {<>
            {!step && reviewItems.length > 0 && <p className="muted">整個專案需要確認的地方，依 migration 順序。</p>}
            <ReviewList items={reviewItems} files={files} result={result} onEdit={onEdit} onStep={locate} currentIndex={activeIndex} active={located} />
          </>}
        </div>
        <div className="tab-panel" ref={tablePanel} role="tabpanel" id="panel-table" aria-labelledby="tab-table" hidden={tab !== 'table'}>
          {<WorkspaceDetails onSources={showSources} sourceQuery={sourceQuery} sourceRequest={sourceRequest} currentIndex={activeIndex === null ? (location.kind === 'initial' ? -1 : result.migrations.length - 1) : activeIndex - (location.kind === 'migration' && location.side === 'before' ? 1 : 0)} choice={reading.choice} selection={selectedObject} request={objectRequest} analysis={result} step={step} onSource={openSource} onRelated={queryRelated}>
            <RelatedChanges result={result} query={relatedQuery} onQuery={queryRelated} onStep={relatedStep} onSource={openSource} currentIndex={activeIndex} />
          </WorkspaceDetails>}
        </div>
        <div className="tab-panel" role="tabpanel" id="panel-php" aria-labelledby="tab-php" hidden={tab !== 'php'}>
          {(operationSource ? <OperationSourcePanel hit={operationSource} files={files} onBack={returnSource} />
            : step ? (stepFile.length === 1 ? <StepSource file={stepFile[0]} lines={step.diagnostics.map(item => item.source.line)} /> : <p className="unavailable">找不到唯一對應的輸入檔（可能有同名檔案），無法顯示原始碼。</p>)
            : <p className="muted">選一份 migration 後，這裡顯示它的 PHP 原始碼。</p>)}
        </div>
        </div>
      </aside>
    </div>
    <section id="full-data" className="full-data" aria-label="匯出與完整資料" hidden={!dataOpen} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeData(); } }}>
      <header><h2 ref={dataHeading} tabIndex={-1}>匯出與完整資料</h2><button type="button" className="secondary" onClick={closeData}>關閉</button></header>
      <ProjectExports result={result} />
      {result.diagnostics.length > 0 && <details className="all-diagnostics"><summary>全部需要確認的地方 · {result.diagnostics.length}</summary>
        <Diagnostics items={result.diagnostics} onLocate={locate} canLocate={canLocate} />
      </details>}
      {step && <details><summary>第 {activeIndex! + 1} 份的套用前／套用後表格</summary><div className="results">
        <SchemaView title="套用前" schema={step.schemaBefore} unavailable="檔名無法排序，沒有套用前的結構。" />
        <SchemaView title="套用後" schema={step.schemaAfter} unavailable="這一份無法分析，結構沿用套用前。" />
      </div></details>}
      <details><summary>{result.complete ? '最終結構表格' : '最終結構表格（含推定部分）'}</summary>
        <SchemaView title="最終結構" schema={result.finalSchema} unavailable="檔名無法排序，沒有最終結構。" />
      </details>
      <details><summary>分析結果 JSON</summary><pre>{dataOpen ? JSON.stringify(result, null, 2) : ''}</pre></details>
    </section>
  </section>;
}

/** 變更 tab at the initial or final point: what the structure holds, and what is uncertain. */
function BoundarySummary({ result, kind, onTable }: { result: ProjectAnalysis; kind: 'initial' | 'final'; onTable: (name: string) => void }) {
  const schema = kind === 'initial' ? result.initialSchema : result.finalSchema;
  if (schema === null) return <p className="unavailable">檔名無法排序，沒有最終結構；請看「待確認」。</p>;
  const names = Object.keys(schema.tables).sort();
  const uncertain = new Set(kind === 'final' ? result.uncertainTables ?? [] : []);
  return <section className="boundary-summary" aria-label={kind === 'initial' ? '初始結構' : '最終結構'}>
    <p>{kind === 'initial' ? (names.length ? `執行 migration 前已有 ${names.length} 張表（來自 schema dump）。` : '執行第一份 migration 前，資料庫是空的。用 ◀ ▶ 或左側時間軸逐份閱讀。')
      : `所有 migration 套用後共有 ${names.length} 張表${uncertain.size ? `，其中 ${uncertain.size} 張含推定部分` : ''}。`}</p>
    {names.length > 0 && <ul className="table-chips">{names.map(name => <li key={name}><button type="button" className={`chip${uncertain.has(name) ? ' inferred' : ''}`} onClick={() => onTable(name)}>{name}</button></li>)}</ul>}
  </section>;
}

/** PHP tab: the whole migration file, lines with a diagnostic highlighted. */
function StepSource({ file, lines }: { file: MigrationFile; lines: readonly number[] }) {
  const marked = new Set(lines);
  return <section className="step-source" aria-label="PHP 原始碼">
    <h3 className="muted">{file.filename}</h3>
    <pre className="code-excerpt">{file.source.split(/\r\n|\n|\r/).map((text, index) => <span key={index} className={marked.has(index + 1) ? 'source-line highlighted' : 'source-line'}><span className="line-number">{index + 1}</span>{text}{'\n'}</span>)}</pre>
  </section>;
}
