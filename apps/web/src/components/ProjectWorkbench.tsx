import { useEffect, useRef, useState, type DragEvent } from 'react';
import { diagnosticExcerpt, diagnosticTarget, sourceLineSelection } from '../diagnostic-location';
import { analyzeProject, parseSchemaDump, type MigrationFile, type ProjectAnalysis, type ProjectDiagnostic } from '@lmv/migration-core';
import { readMigrationFiles, readMigrationFolder, readSchemaDump } from '../import-files';
import { prepareAnalysis, type DumpSummary } from '../schema-dump-input';
import { ProjectResults } from './ProjectResults';
import { createDrafts, isDraftModified, updateDraft, restoreDraft, removeDraft } from '../migration-drafts';
import { sampleDirectory, sampleFile } from '../sample-sources';

// Every list is deliberately unordered: only core decides execution order.
function sampleFiles(failing = false): MigrationFile[] {
  return [
    sampleFile('project', '2026_01_03_000000_revise_users.php'),
    sampleFile('project', '2026_01_01_000000_create_users.php'),
    sampleFile('project', failing ? '2026_01_02_000000_unsupported.php' : '2026_01_02_000000_update_users.php'),
  ];
}

const laravelFiles = (): MigrationFile[] => [
  sampleFile('laravel-12', '0001_01_01_000002_create_jobs_table.php'),
  sampleFile('laravel-12', '0001_01_01_000000_create_users_table.php'),
  sampleFile('laravel-12', '0001_01_01_000001_create_cache_table.php'),
];

const indexFiles = (): MigrationFile[] => [
  sampleFile('indexes', '2026_02_03_000000_primary_accounts.php'),
  sampleFile('indexes', '2026_02_01_000000_create_accounts.php'),
  sampleFile('indexes', '2026_02_02_000000_update_accounts.php'),
];

function foreignFiles(failing = false): MigrationFile[] {
  return [
    sampleFile('foreign-keys', '2026_03_04_000000_remove_key.php'),
    sampleFile('foreign-keys', '2026_03_01_000000_create_users.php'),
    sampleFile('foreign-keys', failing ? '2026_03_03_000000_invalid_drop.php' : '2026_03_03_000000_revise_keys.php'),
    sampleFile('foreign-keys', '2026_03_02_000000_create_posts.php'),
  ];
}

function lifecycleFiles(failing = false): MigrationFile[] {
  return [
    sampleFile('table-lifecycle', '2026_04_04_000000_drop_members.php'),
    sampleFile('table-lifecycle', '2026_04_01_000000_create_tables.php'),
    sampleFile('table-lifecycle', failing ? '2026_04_03_000000_invalid_drop.php' : '2026_04_03_000000_drop_articles.php'),
    sampleFile('table-lifecycle', '2026_04_02_000000_rename_tables.php'),
  ];
}

function helperFiles(failing = false): MigrationFile[] {
  return [
    sampleFile('column-helpers', '2026_05_03_000000_rename_status.php'),
    sampleFile('column-helpers', '2026_05_01_000000_create_profiles.php'),
    sampleFile('column-helpers', failing ? '2026_05_02_000000_invalid_drop.php' : '2026_05_02_000000_remove_helpers.php'),
  ];
}


const examples = [
    {id:"0",label:"載入 Laravel 12 官方範例",files:laravelFiles},
    {id:"1",label:"載入成功範例",files:()=>(sampleFiles())},
    {id:"2",label:"載入訂單系統範例（12 檔）",files:()=>sampleDirectory('commerce')},
    {id:"3",label:"載入推定範例",files:()=>(sampleFiles(true))},
    {id:"4",label:"載入索引範例",files:indexFiles},
    {id:"5",label:"載入外鍵範例",files:()=>(foreignFiles())},
    {id:"6",label:"載入外鍵推定範例",files:()=>(foreignFiles(true))},
    {id:"7",label:"載入資料表生命週期範例",files:()=>(lifecycleFiles())},
    {id:"8",label:"載入刪表推定範例",files:()=>(lifecycleFiles(true))},
    {id:"9",label:"載入欄位 helper 範例",files:()=>(helperFiles())},
    {id:"10",label:"載入 helper 推定範例",files:()=>(helperFiles(true))},
];

export function ProjectWorkbench() {
  const [manageOpen, setManageOpen] = useState(false);
  const [inputOrigin, setInputOrigin] = useState('示範');
  const [drafts, setDrafts] = useState(() => createDrafts(sampleFiles()));
  const files = drafts.map(draft => draft.current);
  const modifiedCount = drafts.filter(isDraftModified).length;
  const [selectedInput, setSelectedInput] = useState(0);
  const [selectedResult, setSelectedResult] = useState(0);
  const [analysisGeneration,setAnalysisGeneration]=useState(0);
  const [result, setResult] = useState<ProjectAnalysis | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [folderImport, setFolderImport] = useState<{ importedCount: number; ignoredFiles: string[] } | null>(null);
  // R12.5: database/schema/*-schema.sql, used as the initial schema when present.
  const [schemaDump, setSchemaDump] = useState<MigrationFile | null>(null);
  const [useDump, setUseDump] = useState(true);
  const [dumpSummary, setDumpSummary] = useState<DumpSummary | null>(null);
  const [folderSupported] = useState(() => typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input'));
  const resultsPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!result) return;
    resultsPanel.current?.focus({preventScroll:true});
  }, [result]);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [editRequest, setEditRequest] = useState<{ file: MigrationFile; line: number | null } | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);
  const activeFile = files[selectedInput];
  useEffect(() => {
    if (!editRequest || activeFile !== editRequest.file || !editor.current) return;
    const range = sourceLineSelection(editor.current.value, editRequest.line);
    editor.current.focus({ preventScroll: true });
    editor.current.setSelectionRange(range.start, range.end);
    editor.current.scrollIntoView({ block: 'center', behavior: 'auto' });
    setEditRequest(null);
  }, [editRequest, activeFile]);
  function editDiagnostic(item: ProjectDiagnostic) {
    if (!result) return;
    const target = diagnosticTarget(files, result, item);
    if (!target) return;
    const line = diagnosticExcerpt(target.file.source, item).line;
    setManageOpen(true);
    setSelectedInput(files.indexOf(target.file));
    setEditRequest({ file: target.file, line });
    setEditNotice(line === null ? '已開啟對應的檔案。' : `已選取第 ${line} 行；改完請重新分析。`);
  }

  function replaceFiles(next: MigrationFile[], origin = '示範', dump: MigrationFile | null = null) {
    setInputOrigin(origin); setSchemaDump(dump); setDumpSummary(null);
    setDrafts(createDrafts(next)); setSelectedInput(0); setResult(null); setError(null); setFolderImport(null); setEditRequest(null); setEditNotice(null);
  }
  function updateFile(patch: Partial<MigrationFile>) {
    setDrafts(current => updateDraft(current, selectedInput, patch));
    setResult(null); setError(null); setFolderImport(null); setEditRequest(null); setEditNotice(null);
  }
  function restoreSelected() {
    setDrafts(current => restoreDraft(current, selectedInput));
    setResult(null); setError(null); setFolderImport(null); setEditRequest(null); setEditNotice(null);
  }
  function removeSelected() {
    const next = removeDraft(drafts, selectedInput);
    setDrafts(next); setSelectedInput(Math.max(0, Math.min(selectedInput, next.length - 1)));
    setResult(null); setError(null); setFolderImport(null); setEditRequest(null); setEditNotice(null);
  }
  async function importFiles(chosen: File[], folder = false) {
    setReading(true); setError(null); setResult(null); setFolderImport(null); setEditRequest(null); setEditNotice(null);
    try {
      if (folder) {
        const imported = await readMigrationFolder(chosen);
        replaceFiles(imported.files, '匯入', imported.schemaDump); setFolderImport({ importedCount: imported.files.length, ignoredFiles: imported.ignoredFiles });
      } else {
        const sql = chosen.filter(file => file.name.toLowerCase().endsWith('.sql'));
        if (sql.length > 1) throw new Error('一次只能匯入一份 schema dump（.sql）。');
        const php = chosen.filter(file => !file.name.toLowerCase().endsWith('.sql'));
        replaceFiles(await readMigrationFiles(php), '匯入', sql[0] ? await readSchemaDump(sql[0]) : null);
      }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : '匯入失敗。'); }
    finally { setReading(false); }
  }
  function analyze() {
    setAnalysisGeneration(value=>value+1);
    setError(null); setResult(null); setSelectedResult(0); setEditRequest(null); setEditNotice(null);
    try {
      const prepared = prepareAnalysis(files, schemaDump, useDump, parseSchemaDump);
      setDumpSummary(prepared.dump);
      setResult(analyzeProject(prepared.files, prepared.options)); setManageOpen(false);
    }
    catch (cause) { setError(`分析發生非預期錯誤：${cause instanceof Error ? cause.message : String(cause)}`); }
  }

  // Dropped .php files are imported exactly like files chosen with the button (folders are not read).
  const [dragging, setDragging] = useState(false);
  function drop(event: DragEvent<HTMLFieldSetElement>) {
    event.preventDefault(); setDragging(false);
    const chosen = Array.from(event.dataTransfer.files).filter(file => /\.(php|sql)$/i.test(file.name));
    if (chosen.length > 0) void importFiles(chosen);
    else setError('拖放的檔案中沒有 .php。');
  }
  const status = `${inputOrigin === '示範' ? '範例' : '已匯入'} · ${files.length} 份${modifiedCount ? ` · ${modifiedCount} 份已修改` : ''}`;
  return <>
    <fieldset disabled={reading} className={`input-panel${dragging ? ' dragging' : ''}${result ? ' compact' : ''}`}
      onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={drop}>
      <legend className="visually-hidden">匯入 migrations</legend>
      <div className="input-row">
        <label htmlFor="migration-files" className="button-like secondary" title="取代目前清單；可附上一份 schema dump（.sql）">匯入檔案</label>
        <input id="migration-files" className="visually-hidden" type="file" multiple accept=".php,.sql" onChange={event => {
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (chosen.length > 0) void importFiles(chosen);
        }} />
        <label htmlFor="migration-folder" className={`button-like secondary${folderSupported ? '' : ' disabled'}`} title={folderSupported ? '取代目前清單；包含子資料夾中的 .php' : '此瀏覽器不支援資料夾選取，請改用匯入檔案'}>匯入資料夾</label>
        <input id="migration-folder" className="visually-hidden" type="file" multiple {...{ webkitdirectory: '' }} disabled={!folderSupported} onChange={event => {
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (chosen.length > 0) void importFiles(chosen, true);
        }} />
        <div className="sample-menu">
          <label htmlFor="project-example" className="visually-hidden">載入範例（取代目前清單）</label>
          <select id="project-example" defaultValue="" onChange={event => {
            const sample = examples.find(item=>item.id===event.target.value);
            if (sample) replaceFiles(sample.files());
            event.target.value='';
          }}>
            <option value="" disabled>範例…</option>
            {examples.map(item=><option key={item.id} value={item.id}>{item.label.replace(/^載入/, '')}</option>)}
          </select>
        </div>
        <span className="input-status" role="status">{status}{result ? '' : ' · 尚未分析'}</span>
        {schemaDump && <label className="schema-dump-toggle"><input type="checkbox" checked={useDump} onChange={event => { setUseDump(event.target.checked); setResult(null); setDumpSummary(null); }}/>
          以 {schemaDump.filename.split('/').at(-1)} 作為初始結構</label>}
        <button type="button" className={result ? 'secondary' : undefined} disabled={files.length === 0} onClick={analyze}>{result ? '重新分析' : '分析專案'}</button>
        <button type="button" className="secondary" aria-expanded={manageOpen} aria-controls="input-management" onClick={() => setManageOpen(open => !open)}>{manageOpen ? '收起檔案' : '編輯檔案'}</button>
      </div>
      {!result && <p className="muted drop-hint">選擇 Laravel 專案的 database/migrations 資料夾，或把 .php 檔（可附一份 schema dump .sql）拖放到這裡。</p>}
      {folderImport && <div role="status" className="input-note">
        已匯入 {folderImport.importedCount} 份 PHP{folderImport.ignoredFiles.length > 0 && <>，略過 {folderImport.ignoredFiles.length} 份非 PHP 檔案 <details className="inline-details"><summary>查看</summary>
          <ul>{folderImport.ignoredFiles.map((name,index) => <li key={index}>{name}</li>)}</ul>
        </details></>}。
      </div>}
      {dumpSummary && <div role="status" className="schema-dump-status input-note">
        {dumpSummary.used
          ? <span>初始結構來自 {dumpSummary.filename}：{dumpSummary.tables} 張表；{dumpSummary.skippedFiles.length} 份 migration 已包含在其中而略過（與 Laravel 相同）{dumpSummary.uncertainTables.length > 0 ? `；${dumpSummary.uncertainTables.length} 張表有無法解析的定義，標為推定` : ''}。</span>
          : <span>沒有使用 {dumpSummary.filename}：{dumpSummary.diagnostics[0]?.code === 'SCHEMA_DUMP_DIALECT' ? '目前只支援 MySQL／MariaDB 與 PostgreSQL 的 dump' : 'dump 中沒有資料表'}。</span>}
        {dumpSummary.diagnostics.length > 0 && <details className="inline-details"><summary>dump 中略過的定義 · {dumpSummary.diagnostics.length}</summary>
          <ul>{dumpSummary.diagnostics.map((item, index) => <li key={index}>第 {item.source.line} 行{item.table ? ` · ${item.table}` : ''} · {item.message}</li>)}</ul></details>}
        {dumpSummary.skippedFiles.length > 0 && <details className="inline-details"><summary>已包含在 dump 中的 migration · {dumpSummary.skippedFiles.length}</summary>
          <ul>{dumpSummary.skippedFiles.map(name => <li key={name}>{name}</li>)}</ul></details>}
      </div>}
      <div id="input-management" className="input-management" hidden={!manageOpen}>
      <div className="project-layout">
        <nav className="migration-list" aria-label="輸入的檔案">
          <p className="muted">{files.length} 份{modifiedCount ? ` · ${modifiedCount} 份已修改（只改這個頁面中的副本）` : ''}</p>
          {files.map((file, index) => <button className="migration-item" type="button" key={index}
            aria-pressed={selectedInput === index} onClick={() => { setSelectedInput(index); setEditNotice(null); }}>{file.filename || '（未命名）'}{isDraftModified(drafts[index]) && <span className="badge modified">已修改</span>}</button>)}
          {files.length === 0 && <p className="muted">請匯入檔案或載入範例。</p>}
        </nav>
        {activeFile && <div>
          <label htmlFor="migration-filename">檔名</label>
          <input id="migration-filename" type="text" spellCheck={false} value={activeFile.filename} onChange={event => updateFile({ filename: event.target.value })} />
          <label htmlFor="project-source">PHP 原始碼</label>
          {editNotice && <p role="status">{editNotice}</p>}
          <textarea ref={editor} id="project-source" spellCheck={false} value={activeFile.source} onChange={event => updateFile({ source: event.target.value })} />
          <p className="muted">修改只存在這個頁面，不會寫回你的檔案；改完請重新分析。</p>
          <div className="toolbar">
            <button type="button" className="secondary" disabled={!isDraftModified(drafts[selectedInput])} onClick={restoreSelected}>還原此檔</button>
            <button type="button" className="secondary" onClick={removeSelected}>移除此檔</button>
          </div>
        </div>}
      </div>
      </div>
    </fieldset>
    {reading && <p role="status">讀取檔案中…</p>}
    {error && <p role="alert" className="diagnostic">{error} 原始檔案不會被修改。</p>}
    {result && <section ref={resultsPanel} tabIndex={-1} aria-label="專案閱讀結果"><ProjectResults key={analysisGeneration} result={result} files={files} selected={selectedResult} onSelect={setSelectedResult} onEdit={editDiagnostic} /></section>}
  </>;
}
